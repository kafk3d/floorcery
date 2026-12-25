import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import assets from '../src/catalog/bundledAssets.json' with { type: 'json' };
import materials from '../src/catalog/bundledMaterials.json' with { type: 'json' };
import definitions from '../src/data/openPackModels.json' with { type: 'json' };
import locales from '../src/i18n/locales.json' with { type: 'json' };
import { catalog, MATS, placementProperties } from '../src/services/catalogIndex.ts';
import { fitFurnitureModel } from '../src/furniture/models/fitModel.ts';
import { texturedPlanSymbol } from '../src/furniture/models/expandedSymbols.ts';
import { rightsRecords } from '../src/catalog/rights.ts';
import { canUseAsset } from '../src/catalog/contracts.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import { furnitureHeight, furniturePropertyFields } from '../src/models/furnitureSpec.ts';
import type { FitModelOptions } from '../src/furniture/models/fitModel.ts';
import type { Material } from '../src/types/catalog.ts';

type Provenance = {
  licenseId: string;
  retrievedAt: string;
  sourceUrl: string;
  sourceId: string;
  author: string;
  rightsId: string;
};
type PackSurface = Provenance & {
  colorSpaces: Record<string, string>;
  repeatSizeMm: number[];
  maps: Record<string, { file: string; bytes: number; source: { sha256: string } }>;
};
type Disposable = THREE.Object3D & { geometry?: THREE.BufferGeometry; material?: THREE.Material };

const packMaterials = (Object.values(materials) as PackSurface[]).filter(
  (entry) => entry.retrievedAt === '2026-12-07',
);
const near = (actual: number, expected: number, tolerance: number = 1e-6): void =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
function jpegSize(bytes: Buffer): number[] {
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  let offset = 2;
  while (offset < bytes.length) {
    assert.equal(bytes[offset], 0xff);
    const marker = bytes[offset + 1],
      length = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2].includes(marker))
      return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
    offset += length + 2;
  }
  throw new Error('JPEG has no dimensions.');
}
function geometryGlb(
  bytes: Buffer,
  document: {
    images?: unknown;
    textures?: unknown;
    materials?: unknown;
    meshes: { primitives: { material?: unknown }[] }[];
  },
): Buffer {
  delete document.images;
  delete document.textures;
  delete document.materials;
  for (const mesh of document.meshes)
    for (const primitive of mesh.primitives) delete primitive.material;
  const content = Buffer.from(JSON.stringify(document)),
    json = Buffer.concat([content, Buffer.alloc((4 - (content.length % 4)) % 4, 32)]),
    binary = bytes.subarray(20 + bytes.readUInt32LE(12)),
    header = Buffer.from(bytes.subarray(0, 20));
  header.writeUInt32LE(20 + json.length + binary.length, 8);
  header.writeUInt32LE(json.length, 12);
  return Buffer.concat([header, json, binary]);
}
function checkProvenance(entry: Provenance): void {
  assert.equal(entry.licenseId, 'CC0-1.0');
  assert.equal(entry.retrievedAt, '2026-12-07');
  assert.equal(entry.sourceUrl, `https://polyhaven.com/a/${entry.sourceId}`);
  assert.ok(entry.author.trim());
  for (const permission of [
    'publicDistribution',
    'hostedDisplay',
    'mcpUse',
    'export2D',
    'export3D',
    'modify',
    'cache',
  ])
    assert.ok(canUseAsset(rightsRecords[entry.rightsId as keyof typeof rightsRecords], permission));
}
function checkLocalized(key: string): void {
  const english = JSON.parse(readFileSync('src/i18n/en.json', 'utf8'))[key];
  assert.ok(english);
  for (const { code } of locales) {
    const value = JSON.parse(readFileSync(`src/i18n/${code}.json`, 'utf8'))[key];
    assert.ok(value?.trim(), `${code}: ${key}`);
    if (code !== 'en') assert.notEqual(value, english, `${code}: ${key}`);
  }
}

test('C4 models retain distinct permanent identities, source rights and localized discovery', () => {
  assert.equal(definitions.length, 18);
  assert.equal(new Set(definitions.map((entry) => entry.modelKey)).size, 18);
  let total = 0;
  for (const [index, entry] of definitions.entries()) {
    const asset = assets[entry.modelKey as keyof typeof assets],
      item = catalog.find((value) => value.id === entry.id)!;
    assert.equal(entry.id, `floorcery:variant:${String(300 + index).padStart(5, '0')}`);
    assert.equal(item.modelKey, entry.modelKey);
    assert.deepEqual([item.w, item.d, item.h], asset.dimensionsMm);
    assert.ok(item.tags.includes('openpack'));
    assert.deepEqual(Object.keys(item.clearances), ['front', 'back', 'left', 'right']);
    assert.ok(Object.values(item.clearances).every((value) => value >= 0));
    checkLocalized(item.labelKey!);
    checkProvenance(asset as Provenance);
    for (const source of [asset.sourceGltf, ...Object.values(asset.resources)] as unknown as {
      sha256: string;
      url: string;
    }[]) {
      assert.match(source.sha256, /^[a-f0-9]{64}$/);
      assert.match(source.url, /^https:\/\/dl\.polyhaven\.org\//);
    }
    assert.ok(asset.bytes <= 1_500_000);
    total += asset.bytes;
    const symbol = texturedPlanSymbol(item.type, item.w, item.d, '#8ea896', {
      catalogItemId: item.id,
    })!;
    assert.match(symbol, /<(rect|path|ellipse)/);
    assert.doesNotMatch(symbol, /NaN|undefined/);
  }
  assert.ok(total <= 18_000_000);
});

test('every C4 GLB embeds 1K textures and has a centered floor pivot at source scale before and after rotated fitting', async () => {
  const loader = new GLTFLoader();
  for (const entry of definitions) {
    const asset = assets[entry.modelKey as keyof typeof assets],
      bytes = readFileSync(`public/${asset.file}`),
      document = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)) as unknown as string),
      bodyStart = 28 + bytes.readUInt32LE(12);
    assert.ok(
      !document.extensionsRequired?.some((name: string) => /draco|meshopt|basisu/i.test(name)),
    );
    for (const image of document.images) {
      assert.equal(image.mimeType, 'image/jpeg');
      const view = document.bufferViews[image.bufferView],
        imageBytes = bytes.subarray(
          bodyStart + view.byteOffset,
          bodyStart + view.byteOffset + view.byteLength,
        );
      assert.ok(jpegSize(imageBytes).every((size) => size > 0 && size <= 1024));
    }
    const geometry = geometryGlb(bytes, document),
      { scene } = await loader.parseAsync(
        geometry.buffer.slice(
          geometry.byteOffset,
          geometry.byteOffset + geometry.byteLength,
        ) as ArrayBuffer,
        '',
      ),
      box = new THREE.Box3().setFromObject(scene),
      center = box.getCenter(new THREE.Vector3()),
      size = box.getSize(new THREE.Vector3());
    near(center.x, 0);
    near(center.z, 0);
    near(box.min.y, 0);
    for (const [index, value] of [size.x, size.z, size.y].entries())
      near(value, asset.dimensionsMm[index] / 1000, 0.00051);
    assert.equal((asset as { forward?: string }).forward, '+Z');
    const item = catalog.find((value) => value.id === entry.id)!,
      fitted = fitFurnitureModel(scene, {
        w: item.w,
        d: item.d,
        ...placementProperties(item),
      } as FitModelOptions);
    fitted.rotation.y = Math.PI / 2;
    const placed = new THREE.Box3().setFromObject(fitted),
      placedSize = placed.getSize(new THREE.Vector3());
    near(placed.min.y, (item.defaults.elev || 0) / 1000);
    near(placedSize.x, item.d / 1000);
    near(placedSize.z, item.w / 1000);
    near(placedSize.y, item.h! / 1000);
    fitted.traverse((node: Disposable) => {
      node.geometry?.dispose();
      node.material?.dispose();
    });
  }
});

test('C4 surfaces preserve real patch scale, localized labels, linear PBR channels and the texture budget', () => {
  assert.equal(packMaterials.length, 14);
  let total = 0;
  for (const surface of packMaterials) {
    checkProvenance(surface);
    assert.deepEqual(surface.colorSpaces, { diff: 'srgb', nor_gl: 'linear', arm: 'linear' });
    const [key, material] = Object.entries(MATS).find(
      ([, value]) => (value as Material & { assetKey?: string }).assetKey === surface.sourceId,
    )!;
    assert.deepEqual([material.sx! * 1000, material.sy! * 1000], surface.repeatSizeMm);
    checkLocalized(`ui.materials.floor.${key}`);
    for (const channel of ['diff', 'nor_gl', 'arm'] as const) {
      const map = surface.maps[channel];
      assert.match(map.source.sha256, /^[a-f0-9]{64}$/);
      assert.ok(jpegSize(readFileSync(`public/${map.file}`)).every((size) => size <= 1024));
      total += map.bytes;
    }
  }
  assert.ok(total <= 12_000_000);
});

test('all C4 models expose editable height and elevation through validated commands', () => {
  const project = { rooms: {}, furniture: [] },
    placed = prepareBatch(
      {
        requestId: 'c4-place',
        expectedRevision: 0,
        operations: definitions.map((entry, index) => ({
          type: 'addFurniture',
          catalogId: entry.id,
          id: `c4-${index}`,
          cx: index * 4000,
          cy: 1000,
        })),
      },
      project,
      catalog,
      MATS,
    ).next;
  for (const furniture of placed.furniture) {
    const fields = furniturePropertyFields(furniture);
    assert.ok(fields.some((field) => field.key === 'h'));
    assert.ok(fields.some((field) => field.key === 'elev'));
  }
  const updated = prepareBatch(
    {
      requestId: 'c4-edit',
      expectedRevision: 1,
      operations: placed.furniture.map((entry) => ({
        type: 'updateFurniture',
        id: entry.id,
        patch: { h: 150, elev: 900 },
      })),
    },
    placed,
    catalog,
    MATS,
  ).next;
  for (const furniture of updated.furniture) {
    assert.equal(furnitureHeight(furniture), 150);
    assert.equal(furniture.elev, 900);
  }
  assert.equal(placed.furniture.at(-1)!.elev, 1500);
  assert.equal(project.furniture.length, 0);
});
