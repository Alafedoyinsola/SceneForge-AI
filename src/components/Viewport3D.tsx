import { Component, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { Center, Grid, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ModelErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <mesh>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color="#ef4444" wireframe />
        </mesh>
      );
    }
    return this.props.children;
  }
}

interface GlbModelProps {
  url: string;
  wireframe: boolean;
}

function GlbModel({ url, wireframe }: GlbModelProps) {
  const gltf = useGLTF(url);

  const clonedScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (mesh.material) {
          const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
          mat.wireframe = wireframe;
          mesh.material = mat;
        }
      }
    });
    return clone;
  }, [gltf.scene, wireframe]);

  useEffect(() => {
    return () => {
      clonedScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
    };
  }, [clonedScene]);

  return (
    <Center>
      <primitive object={clonedScene} />
    </Center>
  );
}

interface Viewport3DProps {
  glbUrl: string | null;
  isGenerating: boolean;
  autoRotate: boolean;
  wireframe: boolean;
  showGrid: boolean;
}

export function Viewport3D({
  glbUrl,
  isGenerating,
  autoRotate,
  wireframe,
  showGrid,
}: Viewport3DProps) {
  return (
    <div className="viewport-canvas-wrap">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [2.4, 1.8, 2.8], fov: 45, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: 'default' }}
      >
        <color attach="background" args={['#0b0f17']} />
        <ambientLight intensity={0.65} />
        <hemisphereLight args={['#dbeafe', '#1e293b', 0.6]} />
        <directionalLight position={[4, 6, 4]} intensity={1.35} />
        <directionalLight position={[-4, 2, -3]} intensity={0.55} color="#7dd3fc" />

        {showGrid && (
          <Grid
            position={[0, -0.9, 0]}
            args={[10, 10]}
            cellSize={0.5}
            cellThickness={0.5}
            cellColor="#1e293b"
            sectionSize={2}
            sectionThickness={1}
            sectionColor="#334155"
            fadeDistance={14}
            infiniteGrid
          />
        )}

        {glbUrl && !isGenerating && (
          <ModelErrorBoundary key={glbUrl}>
            <Suspense fallback={null}>
              <GlbModel url={glbUrl} wireframe={wireframe} />
            </Suspense>
          </ModelErrorBoundary>
        )}

        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.07}
          autoRotate={autoRotate && Boolean(glbUrl) && !isGenerating}
          autoRotateSpeed={1.6}
          minDistance={1.2}
          maxDistance={12}
        />
      </Canvas>

      {!glbUrl && !isGenerating && (
        <div className="viewport-overlay">
          <div className="empty-state-card">
            <div className="empty-badge">3D Viewport Ready</div>
            <h2>Upload an image to forge a 3D asset</h2>
            <p>
              Drop a single object photo on the left or click a sample preset to test the local
              mock GLB reconstruction pipeline.
            </p>
          </div>
        </div>
      )}

      {isGenerating && (
        <div className="viewport-overlay">
          <div className="loading-card">
            <div className="spinner" />
            <p>Reconstructing 3D mesh (.glb)...</p>
            <span>TripoSR is generating your 3D model...</span>
          </div>
        </div>
      )}
    </div>
  );
}
