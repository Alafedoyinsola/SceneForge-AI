#!/usr/bin/env bash
set -euo pipefail

# SceneForge AI — Vast.ai Linux GPU Setup Script
# Run this script ONLY on a provisioned Vast.ai CUDA GPU instance.
# It validates Python 3.11 + NVIDIA CUDA, installs TripoSR + FastAPI deps,
# compiles torchmcubes with CUDA support, and pre-fetches TripoSR weights.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TRIPOSR_DIR="${SCENEFORGE_TRIPOSR_DIR:-/opt/TripoSR}"
VENV_DIR="${SCENEFORGE_VENV_DIR:-/opt/sceneforge-venv}"

echo "=== 1. Checking NVIDIA GPU and CUDA Toolkit ==="
if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo "ERROR: nvidia-smi not found. An NVIDIA GPU driver is required." >&2
  exit 1
fi
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader

if ! command -v nvcc >/dev/null 2>&1; then
  echo "ERROR: nvcc not found. Use a Vast.ai PyTorch/CUDA devel image with CUDA toolkit installed." >&2
  exit 1
fi
CUDA_RAW="$(nvcc --version | sed -n 's/.*release \([0-9]\+\.[0-9]\+\).*/\1/p' | head -n1)"
echo "Detected nvcc CUDA version: ${CUDA_RAW}"

echo "=== 2. Checking Python 3.11 ==="
if command -v python3.11 >/dev/null 2>&1; then
  PYTHON_BIN="python3.11"
elif command -v python3 >/dev/null 2>&1 && python3 -c "import sys; assert sys.version_info[:2] == (3, 11)" 2>/dev/null; then
  PYTHON_BIN="python3"
else
  echo "ERROR: Python 3.11 is required. Please use a Python 3.11 Vast.ai image or install python3.11." >&2
  exit 1
fi
echo "Using Python: $(${PYTHON_BIN} --version)"

echo "=== 3. Checking build tools (git, g++, ninja) ==="
for tool in git g++; do
  if ! command -v "${tool}" >/dev/null 2>&1; then
    echo "ERROR: Required build tool '${tool}' is missing." >&2
    exit 1
  fi
done

echo "=== 4. Creating virtual environment at ${VENV_DIR} ==="
"${PYTHON_BIN}" -m venv "${VENV_DIR}"
# shellcheck disable=SC1091
source "${VENV_DIR}/bin/activate"
python -m pip install --upgrade pip "setuptools>=49.6.0" wheel ninja

echo "=== 5. Installing PyTorch matching CUDA ${CUDA_RAW} ==="
CUDA_MAJOR="${CUDA_RAW%%.*}"
if [[ "${CUDA_MAJOR}" == "12" ]]; then
  TORCH_INDEX="https://download.pytorch.org/whl/cu121"
elif [[ "${CUDA_MAJOR}" == "11" ]]; then
  TORCH_INDEX="https://download.pytorch.org/whl/cu118"
else
  echo "ERROR: Unsupported CUDA major version '${CUDA_MAJOR}'. Expected 11 or 12." >&2
  exit 1
fi

python -m pip install torch==2.3.1 torchvision==0.18.1 --index-url "${TORCH_INDEX}"

python - <<'PY'
import torch
if not torch.cuda.is_available():
    raise SystemExit("ERROR: PyTorch cannot access CUDA.")
print(f"PyTorch {torch.__version__} CUDA ready on {torch.cuda.get_device_name(0)}")
PY

echo "=== 6. Installing TripoSR & FastAPI dependencies ==="
python -m pip install -r "${SCRIPT_DIR}/requirements.txt"

echo "=== 7. Building torchmcubes with CUDA support ==="
python -m pip install --no-build-isolation "git+https://github.com/tatsy/torchmcubes.git"

python - <<'PY'
import torchmcubes_module
if not hasattr(torchmcubes_module, "mcubes_cuda"):
    raise SystemExit("ERROR: torchmcubes compiled without CUDA support (mcubes_cuda missing).")
print("torchmcubes CUDA extension verified.")
PY

echo "=== 8. Cloning VAST-AI-Research/TripoSR into ${TRIPOSR_DIR} ==="
if [[ ! -d "${TRIPOSR_DIR}/.git" ]]; then
  git clone --depth 1 https://github.com/VAST-AI-Research/TripoSR.git "${TRIPOSR_DIR}"
fi

echo "=== 9. Downloading official stabilityai/TripoSR weights ==="
python - <<'PY'
from huggingface_hub import hf_hub_download
cfg = hf_hub_download(repo_id="stabilityai/TripoSR", filename="config.yaml")
ckpt = hf_hub_download(repo_id="stabilityai/TripoSR", filename="model.ckpt")
print(f"Downloaded config: {cfg}")
print(f"Downloaded weights: {ckpt}")
PY

echo "=== Setup complete ==="
echo "Start the server with:"
echo "  source ${VENV_DIR}/bin/activate"
echo "  cd ${SCRIPT_DIR} && uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1"
