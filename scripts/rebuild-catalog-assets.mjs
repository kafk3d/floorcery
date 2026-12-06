import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assets from '../src/catalog/bundledAssets.json' with { type: 'json' };
import materials from '../src/catalog/bundledMaterials.json' with { type: 'json' };
const root = new URL('../public/', import.meta.url);
const digest = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
async function fetchVerified(info) {
  const url = new URL(info.url);
  if (url.protocol !== 'https:' || url.hostname !== 'dl.polyhaven.org')
    throw new Error('Unapproved asset source.');
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Floorcery/2.0 (https://github.com/kafk3d/floorcery)' },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Asset download failed: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length !== info.size || digest(data, 'md5') !== info.md5)
    throw new Error('Upstream asset changed. Review the manifest before updating.');
  return data;
}
const align = (data, value = 0) =>
  Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, value)]);
async function save(file, bytes, expected) {
  if (digest(bytes) !== expected) throw new Error(`Asset output hash differs: ${file}`);
  const target = new URL(file, root);
  await mkdir(new URL('.', target), { recursive: true });
  await writeFile(target, bytes);
  console.log(`Verified ${file}: ${bytes.length} bytes`);
}
for (const asset of Object.values(assets)) {
  try {
    const bytes = await readFile(new URL(asset.file, root));
    if (digest(bytes) === asset.sha256) {
      console.log(`Verified ${asset.file}`);
      continue;
    }
  } catch {}
  const document = JSON.parse((await fetchVerified(asset.sourceGltf)).toString());
  if (document.buffers.length !== 1) throw new Error('Expected one source buffer.');
  let body = await fetchVerified(asset.resources[document.buffers[0].uri]);
  delete document.buffers[0].uri;
  for (const image of document.images) {
    const bytes = await fetchVerified(asset.resources[image.uri]);
    delete image.uri;
    body = align(body);
    image.bufferView = document.bufferViews.length;
    document.bufferViews.push({ buffer: 0, byteOffset: body.length, byteLength: bytes.length });
    body = Buffer.concat([body, bytes]);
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
  await save(asset.file, Buffer.concat([header, json, binaryHeader, binary]), asset.sha256);
}
for (const material of Object.values(materials))
  for (const map of Object.values(material.maps)) {
    try {
      const bytes = await readFile(new URL(map.file, root));
      if (digest(bytes) === map.sha256) {
        console.log(`Verified ${map.file}`);
        continue;
      }
    } catch {}
    await save(map.file, await fetchVerified(map.source), map.sha256);
  }
