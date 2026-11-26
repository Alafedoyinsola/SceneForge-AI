# SceneForge AI

SceneForge AI transforms a single object image into an interactive 3D model using TripoSR.

## Features

- Single-image upload
- AI-powered 3D reconstruction
- GLB 2.0 model generation
- Interactive 3D visualization
- Automatic model rotation
- Wireframe visualization
- Reconstruction telemetry
- GLB model download

## Technology Stack

### Frontend
- React
- TypeScript
- Vite
- Three.js
- React Three Fiber
- React Three Drei

### Backend
- Python
- FastAPI
- TripoSR
- PyTorch
- CUDA

## Project Structure

```text
SceneForge-AI/
├── backend/
│   ├── app.py
│   ├── config.py
│   ├── inference.py
│   ├── requirements.txt
│   ├── vast_setup.sh
│   └── .env.example
├── mock/
├── public/
├── src/
│   ├── components/
│   ├── services/
│   ├── App.tsx
│   └── main.tsx
├── package.json
├── vite.config.ts
└── README.md
```

## Requirements

- Node.js compatible with Vite 8
- npm
- Linux NVIDIA CUDA environment for real TripoSR inference
- Recommended GPU memory: 12 GB or more

## Frontend Installation

```bash
npm install
```

## Local Development

Start the frontend:

```bash
npm run dev
```

When no backend proxy target is configured, the Vite development server uses the mock reconstruction API for frontend development.

The mock API is not included as a production backend service.

## Connecting to the Real Backend

The TripoSR backend is designed to run on a Linux GPU instance.

For SSH-tunnel development, establish the SSH tunnel first, then run:

```powershell
$env:VITE_BACKEND_PROXY_TARGET = "http://127.0.0.1:8000"
npm run dev
```

When backend API-key authentication is enabled:

```powershell
$env:SCENEFORGE_API_KEY = "YOUR_SECRET_KEY"
```

Never place backend credentials in frontend `VITE_` environment variables.

See [backend/README.md](backend/README.md) for backend installation and deployment instructions.

## Quality Checks

Run lint:

```bash
npm run lint
```

Build the frontend:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Production Deployment

The frontend production build is generated in the `dist/` directory.

A production deployment requires a reachable TripoSR backend and a secure API proxy.

The production API must support:

- `GET /api/health`
- `POST /api/reconstruct`
- `GET /api/models/{model_id}.glb`

The Vite development proxy is not a production API proxy.

The production proxy must route requests to the GPU backend and inject authentication credentials server-side when required, including for GLB model downloads.

Configure HTTPS, backend authentication, CORS, and upload limits before public deployment.

## Validation

The frontend has successfully passed:

- Oxlint with zero warnings and errors
- TypeScript compilation
- Vite production build

Three test images successfully passed the initial reconstruction and 3D viewer tests.

An observed generation time was 16 seconds.

## License

Add the applicable project license before public distribution.