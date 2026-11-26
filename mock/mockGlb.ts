/**
 * Lightweight, zero-dependency glTF 2.0 Binary (.glb) generator for Checkpoint 1.
 * Produces valid, spec-compliant 3D meshes with POSITION (with min/max), NORMAL,
 * indices, and a PBR material so Three.js / Drei can load, light, and export them.
 */

export interface MockMeshStats {
  vertices: number;
  faces: number;
  preset: string;
}

export interface GeneratedGlb {
  buffer: Buffer;
  stats: MockMeshStats;
}

type Vec3 = [number, number, number];

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Builds a flat-shaded mesh (unique vertices per triangle for crisp normals)
 * from a list of triangle vertex triples.
 */
function buildFlatMesh(
  triangles: Array<[Vec3, Vec3, Vec3]>,
  baseColor: [number, number, number, number],
  metallicFactor: number,
  roughnessFactor: number,
  preset: string
): GeneratedGlb {
  const vertexCount = triangles.length * 3;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices = new Uint16Array(vertexCount);

  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];

  for (let i = 0; i < triangles.length; i++) {
    const [a, b, c] = triangles[i];
    const n = normalize(cross(subtract(b, a), subtract(c, a)));

    const verts = [a, b, c];
    for (let j = 0; j < 3; j++) {
      const idx = i * 3 + j;
      const v = verts[j];
      positions[idx * 3] = v[0];
      positions[idx * 3 + 1] = v[1];
      positions[idx * 3 + 2] = v[2];

      normals[idx * 3] = n[0];
      normals[idx * 3 + 1] = n[1];
      normals[idx * 3 + 2] = n[2];

      indices[idx] = idx;

      for (let k = 0; k < 3; k++) {
        if (v[k] < min[k]) min[k] = v[k];
        if (v[k] > max[k]) max[k] = v[k];
      }
    }
  }

  const posBytes = Buffer.from(positions.buffer);
  const normBytes = Buffer.from(normals.buffer);
  const idxBytes = Buffer.from(indices.buffer);

  // Pad index buffer to 4-byte boundary if needed
  const idxPad = (4 - (idxBytes.length % 4)) % 4;
  const binBuffer = Buffer.concat([
    posBytes,
    normBytes,
    idxBytes,
    Buffer.alloc(idxPad),
  ]);

  const posOffset = 0;
  const normOffset = posBytes.length;
  const idxOffset = normOffset + normBytes.length;

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'SceneForge AI Mock Pipeline (Checkpoint 1)',
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: `SceneForge_${preset}` }],
    meshes: [
      {
        name: `SceneForge_${preset}`,
        primitives: [
          {
            attributes: {
              POSITION: 0,
              NORMAL: 1,
            },
            indices: 2,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'SceneForgeMaterial',
        pbrMetallicRoughness: {
          baseColorFactor: baseColor,
          metallicFactor,
          roughnessFactor,
        },
      },
    ],
    buffers: [{ byteLength: binBuffer.length }],
    bufferViews: [
      { buffer: 0, byteOffset: posOffset, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: normOffset, byteLength: normBytes.length, target: 34962 },
      { buffer: 0, byteOffset: idxOffset, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126, // FLOAT
        count: vertexCount,
        type: 'VEC3',
        min,
        max,
      },
      {
        bufferView: 1,
        componentType: 5126, // FLOAT
        count: vertexCount,
        type: 'VEC3',
      },
      {
        bufferView: 2,
        componentType: 5123, // UNSIGNED_SHORT
        count: vertexCount,
        type: 'SCALAR',
      },
    ],
  };

  const jsonString = JSON.stringify(gltf);
  const jsonRaw = Buffer.from(jsonString, 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return {
    buffer: Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binBuffer]),
    stats: {
      vertices: vertexCount,
      faces: triangles.length,
      preset,
    },
  };
}

function createCrystalTriangles(sides: number, height: number, radius: number): Array<[Vec3, Vec3, Vec3]> {
  const tris: Array<[Vec3, Vec3, Vec3]> = [];
  const top: Vec3 = [0, height * 0.65, 0];
  const bottom: Vec3 = [0, -height * 0.55, 0];

  const upperRing: Vec3[] = [];
  const lowerRing: Vec3[] = [];

  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    const twist = angle + Math.PI / sides;
    upperRing.push([Math.cos(angle) * radius, height * 0.22, Math.sin(angle) * radius]);
    lowerRing.push([Math.cos(twist) * radius * 0.85, -height * 0.18, Math.sin(twist) * radius * 0.85]);
  }

  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    // Top cap
    tris.push([top, upperRing[next], upperRing[i]]);
    // Middle band
    tris.push([upperRing[i], upperRing[next], lowerRing[i]]);
    tris.push([upperRing[next], lowerRing[next], lowerRing[i]]);
    // Bottom cap
    tris.push([bottom, lowerRing[i], lowerRing[next]]);
  }
  return tris;
}

function createArchitecturalMonolith(): Array<[Vec3, Vec3, Vec3]> {
  const tris: Array<[Vec3, Vec3, Vec3]> = [];
  const addBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const p: Vec3[] = [
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
    ];
    const quads: Array<[number, number, number, number]> = [
      [0, 1, 2, 3], // front
      [5, 4, 7, 6], // back
      [4, 0, 3, 7], // left
      [1, 5, 6, 2], // right
      [3, 2, 6, 7], // top
      [4, 5, 1, 0], // bottom
    ];
    for (const [a, b, c, d] of quads) {
      tris.push([p[a], p[b], p[c]]);
      tris.push([p[a], p[c], p[d]]);
    }
  };

  addBox(0, -0.5, 0, 1.5, 0.25, 1.5);
  addBox(0, -0.1, 0, 1.05, 0.55, 1.05);
  addBox(0, 0.45, 0, 0.65, 0.65, 0.65);
  addBox(0.25, 0.9, -0.1, 0.3, 0.35, 0.3);
  return tris;
}

export function generateMockGlb(seedInput: string): GeneratedGlb {
  let hash = 0;
  for (let i = 0; i < seedInput.length; i++) {
    hash = (hash * 31 + seedInput.charCodeAt(i)) >>> 0;
  }

  const variant = hash % 3;
  if (variant === 0) {
    return buildFlatMesh(
      createCrystalTriangles(7, 1.8, 0.8),
      [0.24, 0.72, 0.96, 1.0],
      0.25,
      0.35,
      'HexCrystal'
    );
  }
  if (variant === 1) {
    return buildFlatMesh(
      createArchitecturalMonolith(),
      [0.86, 0.55, 0.32, 1.0],
      0.15,
      0.55,
      'SteppedMonolith'
    );
  }
  return buildFlatMesh(
    createCrystalTriangles(10, 1.55, 0.92),
    [0.36, 0.88, 0.64, 1.0],
    0.35,
    0.28,
    'PrismArtifact'
  );
}
