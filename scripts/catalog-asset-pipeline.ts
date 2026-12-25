import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export type SourceInfo = {
  url: string;
  size: number;
  md5: string;
  sha256?: string;
  include?: Record<string, SourceInfo>;
};
export type CatalogAsset = {
  author: string;
  sourceGltf: SourceInfo;
  resources: Record<string, SourceInfo>;
  imageProcessing?: string;
  rootTranslation?: number[];
  rootRotation?: number[];
};
type GltfDocument = {
  asset: { copyright?: string };
  buffers: { uri?: string; byteLength?: number }[];
  bufferViews: { buffer: number; byteOffset: number; byteLength: number }[];
  images: { uri?: string; mimeType?: string; bufferView?: number }[];
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: unknown[];
};

const align = (data: Buffer, value: number = 0): Buffer =>
  Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, value)]);
export function optimizeCatalogImage(bytes: Buffer, processing?: string): Buffer {
  if (!processing) return bytes;
  if (processing !== 'jpeg82-444-pillow12') throw new Error('Unknown catalog image processing.');
  const result = spawnSync(
    process.env.FLOORCERY_PYTHON || 'python3',
    [fileURLToPath(new URL('./catalog-image.py', import.meta.url))],
    { input: bytes, maxBuffer: 8_000_000 },
  );
  if (result.error || result.status !== 0)
    throw new Error(`Catalog image processing failed: ${result.error || result.stderr}`);
  return result.stdout;
}
export async function buildCatalogModel(
  asset: CatalogAsset,
  fetchVerified: (info: SourceInfo) => Promise<Buffer>,
): Promise<Buffer> {
  const document = JSON.parse((await fetchVerified(asset.sourceGltf)).toString()) as GltfDocument;
  if (document.buffers.length !== 1) throw new Error('Expected one source buffer.');
  let body = await fetchVerified(asset.resources[document.buffers[0].uri as string]);
  delete document.buffers[0].uri;
  for (const image of document.images) {
    const bytes = optimizeCatalogImage(
      await fetchVerified(asset.resources[image.uri as string]),
      asset.imageProcessing,
    );
    delete image.uri;
    if (asset.imageProcessing) image.mimeType = 'image/jpeg';
    body = align(body);
    image.bufferView = document.bufferViews.length;
    document.bufferViews.push({ buffer: 0, byteOffset: body.length, byteLength: bytes.length });
    body = Buffer.concat([body, bytes]);
  }
  if (asset.rootTranslation) {
    const scene = document.scenes[document.scene || 0];
    const root: { name: string; children: number[]; translation: number[]; rotation?: number[] } = {
      name: 'Floor-centered asset',
      children: scene.nodes,
      translation: asset.rootTranslation,
    };
    if (asset.rootRotation) root.rotation = asset.rootRotation;
    scene.nodes = [document.nodes.length];
    document.nodes.push(root);
  }
  document.buffers[0].byteLength = body.length;
  document.asset.copyright = `${asset.author} / Poly Haven, CC0-1.0`;
  const json = align(Buffer.from(JSON.stringify(document)), 32),
    binary = align(body),
    header = Buffer.alloc(20),
    binaryHeader = Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + binary.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  binaryHeader.writeUInt32LE(binary.length, 0);
  binaryHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, json, binaryHeader, binary]);
}
