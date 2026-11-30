# SceneForge AI

**Turn a single photo of an object into an interactive, downloadable 3D model.**

SceneForge AI pairs a React + Three.js viewer with a FastAPI backend that runs [TripoSR](https://github.com/VAST-AI-Research/TripoSR) on a CUDA GPU. Upload an image, and a GLB 2.0 mesh comes back for you to orbit, inspect in wireframe and download.

## Features

- Single-image upload with size and type validation
- TripoSR reconstruction to GLB 2.0, with optional background removal
- Interactive viewport: orbit controls, auto-rotation and wireframe toggle
- Reconstruction telemetry (inference time, vertex and face counts)
- One-click GLB download
- **Mock mode:** the full UI works without a GPU, using procedurally generated GLBs

## How it works

```text
 Browser (React + R3F)
        │  POST /api/reconstruct (image)
        ▼
 Vite dev server ──(no backend set)──► built-in mock API (procedural GLB)
        │
        └─(VITE_BACKEND_PROXY_TARGET set)──► proxy, adds x-api-key server-side
                                              │
                                              ▼
                                  FastAPI + TripoSR on a CUDA GPU
                                  GET /api/models/{id}.glb ◄── viewer loads mesh
```

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Three.js, React Three Fiber, Drei, Oxlint |
| Backend | Python 3.11, FastAPI, Uvicorn, TripoSR, PyTorch + CUDA, rembg, trimesh |
| Hosting | Designed for a single Vast.ai Linux GPU instance (12 GB+ VRAM recommended) |

## Quick start (frontend only, no GPU)

Requires Node.js 20.19+ or 22.12+ (the Vite 8 minimum).

```bash
git clone https://github.com/Alafedoyinsola/SceneForge-AI.git
cd SceneForge-AI
npm install
npm run dev          # http://localhost:5173, using the mock reconstruction API
```

With no backend configured, the Vite dev server answers `/api/*` itself with procedurally generated models. The mock exists only in the dev server and is not a production backend.

## Connecting the real TripoSR backend

The backend runs on a Linux NVIDIA GPU host. Full setup, including `vast_setup.sh`, is in [backend/README.md](backend/README.md). In short:

1. On the GPU host:
   ```bash
   cd backend && cp .env.example .env && ./vast_setup.sh
   source /opt/sceneforge-venv/bin/activate
   uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1 --env-file .env
   ```
2. On your machine, open an SSH tunnel: `ssh -p <VAST_PORT> -L 8000:127.0.0.1:8000 root@<VAST_HOST>`
3. Point the frontend at the tunnel:
   ```bash
   VITE_BACKEND_PROXY_TARGET=http://127.0.0.1:8000 npm run dev
   ```
   PowerShell: `$env:VITE_BACKEND_PROXY_TARGET = "http://127.0.0.1:8000"; npm run dev`

If the backend has `SCENEFORGE_API_KEY` set, also set `SCENEFORGE_API_KEY` in the shell that runs `npm run dev`. The Vite proxy adds it as an `x-api-key` header on the server side, so the key never reaches the browser. Never put backend credentials in `VITE_*` variables.

## Backend configuration

Set these in `backend/.env` (template: [`backend/.env.example`](backend/.env.example)).

| Variable | Default | Purpose |
|---|---|---|
| `SCENEFORGE_MODEL_ID` | `stabilityai/TripoSR` | Hugging Face model to load |
| `SCENEFORGE_TRIPOSR_DIR` | `/opt/TripoSR` | Path to the TripoSR source checkout |
| `SCENEFORGE_DEVICE` | `cuda:0` | Torch device |
| `SCENEFORGE_CHUNK_SIZE` | `8192` | Renderer chunk size (lower it to save VRAM) |
| `SCENEFORGE_MC_RESOLUTION` | `256` | Marching-cubes resolution for mesh extraction |
| `SCENEFORGE_FOREGROUND_RATIO` | `0.85` | Object size within the frame after preprocessing |
| `SCENEFORGE_REMOVE_BG` | `true` | Remove the background with rembg before inference |
| `SCENEFORGE_MAX_UPLOAD_BYTES` | `10485760` (10 MB) | Upload size limit |
| `SCENEFORGE_MAX_STORED_MODELS` | `20` | GLBs kept on disk before the oldest are pruned |
| `SCENEFORGE_OUTPUT_DIR` / `SCENEFORGE_TEMP_DIR` | `./outputs` / `./tmp_uploads` | Storage locations |
| `SCENEFORGE_API_KEY` | empty | Required `x-api-key` for remote clients. Leave empty for SSH-tunnel use |
| `SCENEFORGE_REQUIRE_LOCALHOST_NO_KEY` | `true` | With no API key, accept only localhost / tunnel clients |
| `SCENEFORGE_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed browser origins |

## API

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | none | Backend and GPU status |
| `POST` | `/api/reconstruct` | key or localhost | Upload an image; returns a model id, GLB URL and mesh stats |
| `GET` | `/api/models/{id}.glb` | key or localhost | Download a generated model |

The backend also serves the same routes without the `/api` prefix (`/health`, `/generate`, `/models/{id}.glb`).

## Project structure

```text
SceneForge-AI/
├── backend/            FastAPI app, TripoSR inference, config, Vast.ai setup script
├── mock/mockGlb.ts     Procedural GLB generator used by the dev-server mock API
├── src/
│   ├── components/     UploadPanel, Viewport3D
│   ├── services/       reconstructionApi.ts (frontend API client)
│   └── App.tsx
└── vite.config.ts      Mock API plugin and the authenticated dev proxy
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server (mock API unless `VITE_BACKEND_PROXY_TARGET` is set) |
| `npm run lint` | Oxlint |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build locally |

## Production deployment

`npm run build` produces a static frontend in `dist/`. The Vite dev proxy is **not** a production proxy. For a public deployment you need:

- A reachable TripoSR backend that implements the API above
- A server-side proxy that routes `/api/*` to the GPU backend and injects `x-api-key`, including on GLB downloads
- HTTPS, a strong `SCENEFORGE_API_KEY`, tight `SCENEFORGE_CORS_ORIGINS` and upload limits

Remember that a stopped Vast.ai instance still bills for storage. Destroy it when you are done (see [backend/README.md](backend/README.md#cost--cleanup-warnings)).

## Validation status

- Oxlint: zero warnings and errors
- TypeScript compilation and Vite production build: passing
- Three test images reconstructed and loaded in the viewer end to end; one observed generation took about 16 seconds on the GPU backend

There is no automated test suite yet.

## License

No license has been chosen yet, so all rights are reserved by default. Add a `LICENSE` file before inviting reuse or contributions.
