import crypto from 'node:crypto';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { generateMockGlb, type GeneratedGlb } from './mock/mockGlb.ts';

function mockReconstructionApi(): Plugin {
  const modelStore = new Map<string, GeneratedGlb>();
  const MAX_CACHED_MODELS = 10;

  return {
    name: 'sceneforge-mock-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';

        if (req.method === 'GET' && url === '/api/health') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              status: 'ok',
              mode: 'mock',
              engine: 'TripoSR-Mock-v1',
              gpu: 'Simulated (Checkpoint 1)',
              timestamp: new Date().toISOString(),
            })
          );
          return;
        }

        if (req.method === 'POST' && url === '/api/reconstruct') {
          const start = Date.now();
          let byteCount = 0;
          const chunks: Buffer[] = [];

          req.on('data', (chunk: Buffer) => {
            byteCount += chunk.length;
            // Only keep first 256 bytes for seed/filename inspection to keep RAM low
            if (chunks.reduce((acc, c) => acc + c.length, 0) < 256) {
              chunks.push(chunk);
            }
          });

          req.on('end', () => {
            const sample = Buffer.concat(chunks).toString('utf8');
            const filenameHeader = String(req.headers['x-file-name'] ?? '');
            const seed = `${filenameHeader}:${byteCount}:${sample.slice(0, 64)}`;

            setTimeout(() => {
              const id = crypto.randomBytes(4).toString('hex');
              const generated = generateMockGlb(seed);

              if (modelStore.size >= MAX_CACHED_MODELS) {
                const oldestKey = modelStore.keys().next().value;
                if (oldestKey) modelStore.delete(oldestKey);
              }
              modelStore.set(id, generated);

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  id,
                  glbUrl: `/api/models/${id}.glb`,
                  inferenceTimeMs: Date.now() - start,
                  vertices: generated.stats.vertices,
                  faces: generated.stats.faces,
                  preset: generated.stats.preset,
                  format: 'glb',
                  mode: 'mock',
                })
              );
            }, 850);
          });

          req.on('error', () => {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid upload stream' }));
          });
          return;
        }

        if (req.method === 'GET' && url.startsWith('/api/models/') && url.endsWith('.glb')) {
          const id = url.slice('/api/models/'.length, -'.glb'.length);
          const model = modelStore.get(id);
          if (!model) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Mock GLB model not found or expired' }));
            return;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'model/gltf-binary');
          res.setHeader('Content-Length', String(model.buffer.length));
          res.setHeader('Content-Disposition', `inline; filename="sceneforge-${id}.glb"`);
          res.end(model.buffer);
          return;
        }

        next();
      });
    },
  };
}

const proxyTarget = process.env.VITE_BACKEND_PROXY_TARGET?.trim();
const backendApiKey = process.env.SCENEFORGE_API_KEY?.trim();



export default defineConfig({
  plugins: proxyTarget ? [react()] : [react(), mockReconstructionApi()],
  server: proxyTarget
    ? {
        proxy: {
          '/api': {
            target: proxyTarget,
            changeOrigin: true,
            configure: (proxy) => {
              if (backendApiKey) {
                proxy.on('proxyReq', (proxyReq) => {
                  proxyReq.setHeader('x-api-key', backendApiKey);
                });
              }
            },
          },
        },
      }
    : undefined,
});
