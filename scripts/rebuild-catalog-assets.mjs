import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildCatalogModel, optimizeCatalogImage } from './catalog-asset-pipeline.mjs';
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
  if (
    data.length !== info.size ||
    digest(data, 'md5') !== info.md5 ||
    (info.sha256 && digest(data) !== info.sha256)
  )
    throw new Error('Upstream asset changed. Review the manifest before updating.');
  return data;
}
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
  await save(asset.file, await buildCatalogModel(asset, fetchVerified), asset.sha256);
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
    await save(
      map.file,
      optimizeCatalogImage(await fetchVerified(map.source), material.imageProcessing),
      map.sha256,
    );
  }
