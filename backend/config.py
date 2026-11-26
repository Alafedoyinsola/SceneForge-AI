"""Runtime configuration for the SceneForge AI TripoSR FastAPI backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    model_id: str = os.getenv("SCENEFORGE_MODEL_ID", "stabilityai/TripoSR")
    triposr_repo_dir: Path = Path(
        os.getenv("SCENEFORGE_TRIPOSR_DIR", "/opt/TripoSR")
    )
    device: str = os.getenv("SCENEFORGE_DEVICE", "cuda:0")
    chunk_size: int = int(os.getenv("SCENEFORGE_CHUNK_SIZE", "8192"))
    mc_resolution: int = int(os.getenv("SCENEFORGE_MC_RESOLUTION", "256"))
    foreground_ratio: float = float(os.getenv("SCENEFORGE_FOREGROUND_RATIO", "0.85"))
    remove_bg: bool = os.getenv("SCENEFORGE_REMOVE_BG", "true").lower() in {
        "1",
        "true",
        "yes",
    }

    max_upload_bytes: int = int(
        os.getenv("SCENEFORGE_MAX_UPLOAD_BYTES", str(10 * 1024 * 1024))
    )
    max_stored_models: int = int(os.getenv("SCENEFORGE_MAX_STORED_MODELS", "20"))

    output_dir: Path = Path(os.getenv("SCENEFORGE_OUTPUT_DIR", "./outputs"))
    temp_dir: Path = Path(os.getenv("SCENEFORGE_TEMP_DIR", "./tmp_uploads"))

    api_key: str = os.getenv("SCENEFORGE_API_KEY", "").strip()
    require_localhost_when_no_key: bool = (
        os.getenv("SCENEFORGE_REQUIRE_LOCALHOST_NO_KEY", "true").lower()
        in {"1", "true", "yes"}
    )

    allowed_mime_types: frozenset[str] = field(
        default_factory=lambda: frozenset(
            {"image/png", "image/jpeg", "image/webp"}
        )
    )
    allowed_pil_formats: frozenset[str] = field(
        default_factory=lambda: frozenset({"PNG", "JPEG", "WEBP"})
    )
    cors_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv(
            "SCENEFORGE_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    )


settings = Settings()
