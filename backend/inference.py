"""Official VAST-AI-Research/TripoSR inference engine for CUDA GPUs."""

from __future__ import annotations

import logging
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rembg
import torch
from PIL import Image

from config import Settings

logger = logging.getLogger("sceneforge.inference")


class CudaOomError(RuntimeError):
    """Raised when CUDA runs out of VRAM during reconstruction."""


@dataclass(frozen=True)
class InferenceOutput:
    glb_path: Path
    inference_time_ms: int
    vertices: int
    faces: int


class TripoSREngine:
    """Manages a single resident TripoSR model and rembg session on CUDA."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._gpu_lock = threading.Lock()
        self._model = None
        self._rembg_session = None
        self._remove_background = None
        self._resize_foreground = None
        self._gpu_name: str = ""

    @property
    def is_ready(self) -> bool:
        return self._model is not None

    @property
    def gpu_name(self) -> str:
        return self._gpu_name

    def load(self) -> None:
        """Verify CUDA and load TripoSR + rembg once at startup."""
        if not torch.cuda.is_available():
            raise RuntimeError(
                "CUDA GPU is required for TripoSR inference. CPU/mock fallback is disabled."
            )

        repo_dir = str(self._settings.triposr_repo_dir.resolve())
        if repo_dir not in sys.path:
            sys.path.insert(0, repo_dir)

        from tsr.system import TSR
        from tsr.utils import remove_background, resize_foreground

        self._remove_background = remove_background
        self._resize_foreground = resize_foreground

        device = self._settings.device
        logger.info("Loading TripoSR (%s) onto %s...", self._settings.model_id, device)
        model = TSR.from_pretrained(
            self._settings.model_id,
            config_name="config.yaml",
            weight_name="model.ckpt",
        )
        model.renderer.set_chunk_size(self._settings.chunk_size)
        model.to(device)
        model.eval()

        self._model = model
        self._gpu_name = torch.cuda.get_device_name(device)

        if self._settings.remove_bg:
            logger.info("Initializing rembg session...")
            self._rembg_session = rembg.new_session()

        logger.info("TripoSR engine ready on %s.", self._gpu_name)

    def get_vram_stats_mb(self) -> tuple[int, int]:
        """Return (free_mb, total_mb) for the configured CUDA device."""
        if not torch.cuda.is_available():
            return (0, 0)
        free_bytes, total_bytes = torch.cuda.mem_get_info(self._settings.device)
        return (int(free_bytes // (1024 * 1024)), int(total_bytes // (1024 * 1024)))

    def _preprocess_image(self, image_path: Path) -> Image.Image:
        with Image.open(image_path) as raw_img:
            if self._settings.remove_bg and self._rembg_session is not None:
                rgba = self._remove_background(raw_img, self._rembg_session)
                fg = self._resize_foreground(rgba, self._settings.foreground_ratio)
                arr = np.array(fg).astype(np.float32) / 255.0
                rgb = arr[:, :, :3] * arr[:, :, 3:4] + (1.0 - arr[:, :, 3:4]) * 0.5
                return Image.fromarray((rgb * 255.0).astype(np.uint8))
            return raw_img.convert("RGB")

    def reconstruct_to_glb(self, image_path: Path, output_glb_path: Path) -> InferenceOutput:
        """Run serialized single-image TripoSR inference and export binary GLB."""
        if self._model is None:
            raise RuntimeError("TripoSR model is not loaded.")

        with self._gpu_lock:
            torch.cuda.synchronize(self._settings.device)
            start = time.perf_counter()

            try:
                processed = self._preprocess_image(image_path)
                with torch.no_grad():
                    scene_codes = self._model([processed], device=self._settings.device)
                    meshes = self._model.extract_mesh(
                        scene_codes,
                        has_vertex_color=True,
                        resolution=self._settings.mc_resolution,
                    )

                mesh = meshes[0]
                output_glb_path.parent.mkdir(parents=True, exist_ok=True)
                mesh.export(str(output_glb_path))

                torch.cuda.synchronize(self._settings.device)
                elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))

                return InferenceOutput(
                    glb_path=output_glb_path,
                    inference_time_ms=elapsed_ms,
                    vertices=int(len(mesh.vertices)),
                    faces=int(len(mesh.faces)),
                )
            except torch.cuda.OutOfMemoryError as exc:
                torch.cuda.empty_cache()
                raise CudaOomError(
                    "GPU out of memory during TripoSR reconstruction."
                ) from exc
            finally:
                torch.cuda.empty_cache()
