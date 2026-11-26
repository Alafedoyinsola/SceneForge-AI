export interface BackendHealth {
  status: string;
  mode: 'mock' | 'vast';
  engine: string;
  gpu: string;
  timestamp: string;
}

export interface ReconstructionResult {
  id: string;
  glbUrl: string;
  inferenceTimeMs: number;
  vertices: number;
  faces: number;
  preset: string;
  format: 'glb';
  mode: 'mock' | 'vast';
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export async function checkBackendHealth(): Promise<BackendHealth> {
  const res = await fetch(`${API_BASE}/api/health`);
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json();
}

export async function reconstructImage(file: File): Promise<ReconstructionResult> {
  const formData = new FormData();
  formData.append('image', file);

  const res = await fetch(`${API_BASE}/api/reconstruct`, {
    method: 'POST',
    headers: {
      'x-file-name': file.name,
    },
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Reconstruction failed (${res.status})`);
  }

  return res.json();
}
