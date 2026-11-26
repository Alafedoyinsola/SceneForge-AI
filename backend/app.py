"""FastAPI inference server for SceneForge AI (TripoSR on Vast.ai CUDA)."""

from __future__ import annotations

import logging
import re
import secrets
import shutil
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image, UnidentifiedImageError

from config import settings
from inference import CudaOomError, TripoSREngine

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("sceneforge.api")

MODEL_ID_PATTERN = re.compile(r"^[0-9a-f]{8,32}$")
LOCALHOST_ADDRS = frozenset({"127.0.0.1", "::1", "localhost"})

engine = TripoSREngine(settings)


def _prune_old_models(output_dir: Path, max_keep: int) -> None:
    if not output_dir.exists():
        return
    glb_files = sorted(
        output_dir.glob("*.glb"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for stale in glb_files[max_keep:]:
        try:
            stale.unlink(missing_ok=True)
        except OSError:
            logger.warning("Failed to prune stale model file: %s", stale.name)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.output_dir.mkdir(parents=True, exist_ok=True)
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    engine.load()
    yield
    shutil.rmtree(settings.temp_dir, ignore_errors=True)


app = FastAPI(
    title="SceneForge AI Inference API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-API-Key", "Authorization", "x-file-name"],
)


def verify_access(request: Request) -> None:
    """Enforce API-key auth when configured, or localhost-only access over SSH tunnel."""
    if settings.api_key:
        x_api_key = request.headers.get("x-api-key", "").strip()
        auth_header = request.headers.get("authorization", "").strip()
        bearer = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        candidate = x_api_key or bearer
        if not candidate or not secrets.compare_digest(candidate, settings.api_key):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing API key.",
            )
        return

    if settings.require_localhost_when_no_key:
        client_host = request.client.host if request.client else ""
        if client_host not in LOCALHOST_ADDRS:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Remote access requires SCENEFORGE_API_KEY to be configured.",
            )


@app.get("/api/health")
@app.get("/health")
def health_check() -> dict[str, object]:
    if not engine.is_ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="TripoSR model is not initialized.",
        )
    free_mb, total_mb = engine.get_vram_stats_mb()
    return {
        "status": "ok",
        "mode": "vast",
        "engine": "TripoSR",
        "gpu": engine.gpu_name,
        "vramFreeMb": free_mb,
        "vramTotalMb": total_mb,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


async def _save_and_validate_upload(upload: UploadFile, dest_path: Path) -> None:
    content_type = (upload.content_type or "").lower().split(";")[0].strip()
    if content_type not in settings.allowed_mime_types:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported image type. Allowed: PNG, JPEG, WEBP.",
        )

    total_bytes = 0
    chunk_size = 256 * 1024
    with dest_path.open("wb") as out_file:
        while True:
            chunk = await upload.read(chunk_size)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > settings.max_upload_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"Upload exceeds {settings.max_upload_bytes // (1024 * 1024)} MB limit.",
                )
            out_file.write(chunk)

    if total_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    try:
        with Image.open(dest_path) as img:
            img.verify()
            fmt = (img.format or "").upper()
        if fmt not in settings.allowed_pil_formats:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Image content does not match PNG, JPEG, or WEBP.",
            )
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Corrupted or unreadable image file.",
        ) from exc


@app.post("/api/reconstruct", dependencies=[Depends(verify_access)])
@app.post("/generate", dependencies=[Depends(verify_access)])
async def reconstruct(image: UploadFile = File(...)) -> dict[str, object]:
    model_id = uuid.uuid4().hex[:12]
    temp_path = settings.temp_dir / f"{model_id}.upload"
    output_glb_path = settings.output_dir / f"{model_id}.glb"

    try:
        await _save_and_validate_upload(image, temp_path)
        result = await run_in_threadpool(
            engine.reconstruct_to_glb, temp_path, output_glb_path
        )
        _prune_old_models(settings.output_dir, settings.max_stored_models)

        return {
            "id": model_id,
            "glbUrl": f"/api/models/{model_id}.glb",
            "inferenceTimeMs": result.inference_time_ms,
            "vertices": result.vertices,
            "faces": result.faces,
            "preset": "TripoSR",
            "format": "glb",
            "mode": "vast",
        }
    except HTTPException:
        output_glb_path.unlink(missing_ok=True)
        raise
    except CudaOomError as exc:
        output_glb_path.unlink(missing_ok=True)
        logger.error("CUDA OOM on job %s", model_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GPU out of memory during reconstruction. Try a smaller or simpler image.",
        ) from exc
    except Exception:
        output_glb_path.unlink(missing_ok=True)
        logger.exception("Unexpected error during reconstruction job %s", model_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal reconstruction error.",
        )
    finally:
        await image.close()
        temp_path.unlink(missing_ok=True)


@app.get("/api/models/{model_id}.glb", dependencies=[Depends(verify_access)])
@app.get("/models/{model_id}.glb", dependencies=[Depends(verify_access)])
def get_model(model_id: str) -> FileResponse:
    if not MODEL_ID_PATTERN.fullmatch(model_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid model identifier.",
        )

    base_dir = settings.output_dir.resolve()
    target_path = (base_dir / f"{model_id}.glb").resolve()
    if target_path.parent != base_dir or not target_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Model not found.",
        )

    return FileResponse(
        path=target_path,
        media_type="model/gltf-binary",
        filename=f"sceneforge-{model_id}.glb",
    )
