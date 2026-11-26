# SceneForge AI — FastAPI + TripoSR Inference Backend

This directory contains the production FastAPI inference backend for **SceneForge AI**, designed to run on a single Vast.ai CUDA GPU instance.

> **Note:** Do not install PyTorch/CUDA or run `vast_setup.sh` on the local Windows development machine. This backend is intended for a Linux NVIDIA GPU container.

## Files

- `app.py` — FastAPI server (`/api/health`, `/api/reconstruct`, `/api/models/{id}.glb`, plus `/health`, `/generate`, `/models/{id}.glb`), upload validation, API-key/localhost guard, and LRU model pruning.
- `inference.py` — Official `VAST-AI-Research/TripoSR` CUDA inference engine with startup-only model loading, single-GPU lock, and CUDA OOM handling.
- `config.py` — Environment-driven configuration (`Settings`).
- `requirements.txt` — FastAPI + TripoSR runtime dependencies (excluding `gradio` and `imageio[ffmpeg]`).
- `vast_setup.sh` — Bootstrap script for Python 3.11 + CUDA Vast.ai instances.
- `.env.example` — Template for environment variables.

## Vast.ai Deployment Workflow (Checkpoint 2C)

1. Rent **one** Linux PyTorch/CUDA devel instance (12 GB+ VRAM recommended, 25 GB disk).
2. Copy `backend/` to the instance, `cd` into it, create `.env`, and run setup:
   ```bash
   cd backend
   cp .env.example .env
   chmod +x vast_setup.sh
   ./vast_setup.sh
   ```
3. Start the FastAPI server from the `backend/` directory (single worker, bound to `127.0.0.1` for SSH-tunnel-only access, loading `.env`):
   ```bash
   cd backend
   source /opt/sceneforge-venv/bin/activate
   uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1 --env-file .env
   ```
4. Forward port `8000` from your local machine over SSH:
   ```powershell
   ssh -p <VAST_PORT> -L 8000:127.0.0.1:8000 root@<VAST_HOST>
   ```
5. On your local machine, start the Vite frontend pointed at the tunnel:
   ```powershell
   $env:VITE_BACKEND_PROXY_TARGET="http://127.0.0.1:8000"
   npm run dev
   ```

## Authentication Notes

- **SSH-tunnel operation:** Leave `SCENEFORGE_API_KEY` unset in `.env`. Because Uvicorn binds to `127.0.0.1` and `app.py` restricts unauthenticated access to localhost, only traffic arriving through your local SSH tunnel is permitted.
- **API-key authentication:** If you set `SCENEFORGE_API_KEY`, do **not** embed secrets in frontend `VITE_*` variables. Enabling `SCENEFORGE_API_KEY` requires GLB loader (`useGLTF`) and download requests to receive authentication through a secure server-side mechanism (such as a server-side proxy injecting the header).

## Cost & Cleanup Warnings

- **Stopping vs. destroying:** Stopping or pausing a rented Vast.ai instance only stops GPU compute billing—persistent disk/storage charges still accrue hourly.
- **Data transfer / egress:** Vast.ai hosts may charge per GB for network data transfer/egress (model weight downloads and `.glb` transfers).
- **Clean up immediately:** Destroy the instance and remove any unnecessary persistent volumes as soon as testing or showcase capture is finished.
