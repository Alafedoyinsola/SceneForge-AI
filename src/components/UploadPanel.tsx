import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';

interface UploadPanelProps {
  selectedFile: File | null;
  previewUrl: string | null;
  isGenerating: boolean;
  onSelectFile: (file: File) => void;
  onGenerate: () => void;
}

function createSampleImageFile(name: string, accent: string): Promise<File> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(128, 32);
      ctx.lineTo(212, 96);
      ctx.lineTo(182, 208);
      ctx.lineTo(74, 208);
      ctx.lineTo(44, 96);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    canvas.toBlob((blob) => {
      const file = new File([blob ?? new Blob()], name, { type: 'image/png' });
      resolve(file);
    }, 'image/png');
  });
}

export function UploadPanel({
  selectedFile,
  previewUrl,
  isGenerating,
  onSelectFile,
  onGenerate,
}: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onSelectFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onSelectFile(file);
    }
  };

  const handleSample = async (name: string, accent: string) => {
    const file = await createSampleImageFile(name, accent);
    onSelectFile(file);
  };

  return (
    <section className="panel-section">
      <div className="section-header">
        <h2>1. Reference Image</h2>
        <span className="hint-tag">PNG / JPG / WEBP</span>
      </div>

      <div
        className={`dropzone ${isDragging ? 'dragging' : ''} ${previewUrl ? 'has-preview' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          hidden
        />
        {previewUrl ? (
          <div className="preview-container">
            <img src={previewUrl} alt="Reference input" className="preview-image" />
            <div className="preview-meta">
              <span className="file-name">{selectedFile?.name}</span>
              <span className="file-size">
                {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : ''}
              </span>
            </div>
          </div>
        ) : (
          <div className="dropzone-placeholder">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <p>Drop an object image or click to browse</p>
            <span>Single centered subject works best</span>
          </div>
        )}
      </div>

      <div className="sample-row">
        <span className="sample-label">Quick Samples:</span>
        <button
          type="button"
          className="sample-btn"
          onClick={() => handleSample('crystal-sample.png', '#38bdf8')}
          disabled={isGenerating}
        >
          Crystal
        </button>
        <button
          type="button"
          className="sample-btn"
          onClick={() => handleSample('monolith-sample.png', '#f59e0b')}
          disabled={isGenerating}
        >
          Monolith
        </button>
        <button
          type="button"
          className="sample-btn"
          onClick={() => handleSample('prism-sample.png', '#34d399')}
          disabled={isGenerating}
        >
          Prism
        </button>
      </div>

      <button
        type="button"
        className="primary-btn"
        disabled={!selectedFile || isGenerating}
        onClick={onGenerate}
      >
        {isGenerating ? 'Forging 3D Asset...' : 'Generate 3D Asset (.glb)'}
      </button>
    </section>
  );
}
