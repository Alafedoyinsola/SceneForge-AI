import { useEffect, useState } from 'react';
import { UploadPanel } from './components/UploadPanel';
import { Viewport3D } from './components/Viewport3D';
import {
  checkBackendHealth,
  reconstructImage,
  type BackendHealth,
  type ReconstructionResult,
} from './services/reconstructionApi';

export function App() {
  const [health, setHealth] = useState<BackendHealth | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReconstructionResult | null>(null);

  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);

  useEffect(() => {
    let active = true;
    checkBackendHealth()
      .then((data) => {
        if (active) {
          setHealth(data);
          setHealthError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setHealthError(err instanceof Error ? err.message : 'Backend unreachable');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectFile = (file: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setError(null);
  };

  const handleGenerate = async () => {
    if (!selectedFile) return;
    setIsGenerating(true);
    setError(null);

    try {
      const data = await reconstructImage(selectedFile);
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate 3D model');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <div className="brand-mark">SF</div>
          <div>
            <h1>SceneForge AI</h1>
            <p>Single-Image to 3D Reconstruction</p>
          </div>
        </div>

        <div className="status-group">
          <span className="phase-pill">AI-Powered 3D Reconstruction</span>
          <div className={`health-pill ${health ? 'online' : 'offline'}`}>
            <span className="dot" />
            {health
              ? `${health.engine} (${health.mode.toUpperCase()})`
              : healthError ?? 'Connecting...'}
          </div>
        </div>
      </header>

      <main className="workspace">
        <aside className="sidebar">
          <UploadPanel
            selectedFile={selectedFile}
            previewUrl={previewUrl}
            isGenerating={isGenerating}
            onSelectFile={handleSelectFile}
            onGenerate={handleGenerate}
          />

          {error && (
            <div className="error-banner" role="alert">
              <strong>Error:</strong> {error}
            </div>
          )}

          <section className="panel-section">
            <div className="section-header">
              <h2>2. Reconstruction Telemetry</h2>
              <span className="hint-tag">GLB 2.0</span>
            </div>

            {result ? (
              <div className="telemetry-grid">
                <div className="stat-box">
                  <span>Preset</span>
                  <strong>{result.preset}</strong>
                </div>
                <div className="stat-box">
                  <span>Inference</span>
                  <strong>{result.inferenceTimeMs} ms</strong>
                </div>
                <div className="stat-box">
                  <span>Vertices</span>
                  <strong>{result.vertices.toLocaleString()}</strong>
                </div>
                <div className="stat-box">
                  <span>Faces</span>
                  <strong>{result.faces.toLocaleString()}</strong>
                </div>
              </div>
            ) : (
              <p className="muted-copy">
                No asset generated yet. Upload an image or pick a quick sample to inspect mesh
                metrics.
              </p>
            )}

            {result && (
              <a
                className="secondary-btn"
                href={result.glbUrl}
                download={`sceneforge-${result.id}.glb`}
              >
                Download .GLB Asset
              </a>
            )}
          </section>
        </aside>

        <section className="viewport-area">
          <div className="viewport-toolbar">
            <div className="toolbar-left">
              <span className="toolbar-title">Interactive 3D Inspector</span>
              {result && <span className="asset-id">ID: {result.id}</span>}
            </div>
            <div className="toolbar-actions">
              <button
                type="button"
                className={`toggle-btn ${autoRotate ? 'active' : ''}`}
                onClick={() => setAutoRotate((v) => !v)}
              >
                Auto-Rotate
              </button>
              <button
                type="button"
                className={`toggle-btn ${wireframe ? 'active' : ''}`}
                onClick={() => setWireframe((v) => !v)}
              >
                Wireframe
              </button>
              <button
                type="button"
                className={`toggle-btn ${showGrid ? 'active' : ''}`}
                onClick={() => setShowGrid((v) => !v)}
              >
                Grid
              </button>
            </div>
          </div>

          <Viewport3D
            glbUrl={result?.glbUrl ?? null}
            isGenerating={isGenerating}
            autoRotate={autoRotate}
            wireframe={wireframe}
            showGrid={showGrid}
          />
        </section>
      </main>
    </div>
  );
}

export default App;
