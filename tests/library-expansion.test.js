import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import validator from 'gltf-validator';
import { catalog, MATS, searchCatalog, placementProperties } from '../src/services/catalogIndex.js';
import { prepareBatch } from '../src/editor/editorApi.js';
import {
  furniturePropertyFields,
  validateFurnitureProperties,
} from '../src/models/furnitureSpec.js';
import {
  buildExpandedFurniture,
  expandedTypes,
} from '../src/furniture/models/expandedFurniture.js';
import { expandedPlanSymbol, texturedPlanSymbol } from '../src/furniture/models/expandedSymbols.js';
import { fitFurnitureModel } from '../src/furniture/models/fitModel.js';
import { bundledVariant } from '../src/furniture/models/bundledModels.js';
import bundledAssets from '../src/catalog/bundledAssets.json' with { type: 'json' };
import bundledMaterials from '../src/catalog/bundledMaterials.json' with { type: 'json' };
import { checkFurnitureCollision } from '../src/furniture/core/collisionEngine.js';
import { defaultFinishes } from '../src/materials/projectFinishes.js';
const added = catalog.filter((item) => item.identity === 'generic' && item.defaults.h);
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} differs from ${expected}`);
test('expanded catalog has 44 new dimensioned variants, distinct renderer types and filtered discovery', () => {
  assert.equal(added.length, 44);
  assert.equal(catalog.filter((item) => item.identity === 'generic').length, 110);
  assert.equal(Object.keys(MATS).length, 22);
  assert.equal(searchCatalog(catalog, { representation: 'mesh', limit: 100 }).length, 4);
  const fits = searchCatalog(catalog, {
    query: 'freezer',
    identity: 'generic',
    maxWidth: 650,
    maxHeight: 1000,
    limit: 100,
  });
  assert.equal(fits.length, 1);
  assert.equal(fits[0].name, 'Under-counter Freezer');
  assert.deepEqual(
    searchCatalog(catalog, { offset: 3, limit: 2 }).map((item) => item.id),
    catalog.slice(3, 5).map((item) => item.id),
  );
  assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
  for (const item of added) {
    validateFurnitureProperties({ type: item.type }, item.defaults);
    assert.ok(
      furniturePropertyFields({ ...item, ...item.defaults }).some((field) => field.key === 'h'),
    );
  }
});
test('all expanded procedural types render nonempty geometry and plan symbols at their declared dimensions', () => {
  assert.equal(expandedTypes.length, 15);
  for (const type of expandedTypes) {
    const item = added.find((item) => item.type === type),
      f = { ...item, ...placementProperties(item) };
    const model = buildExpandedFurniture(f),
      bounds = new THREE.Box3().setFromObject(model),
      size = bounds.getSize(new THREE.Vector3());
    near(size.x, item.w / 1000);
    near(size.z, item.d / 1000);
    near(size.y, item.h / 1000);
    near(bounds.min.y, (f.elev || 0) / 1000);
    const symbol = expandedPlanSymbol(type, f.w, f.d, f.color);
    assert.match(symbol, /<rect/);
    assert.doesNotMatch(symbol, /NaN|undefined/);
    model.traverse((node) => {
      node.geometry?.dispose();
      for (const material of [node.material].flat()) material?.dispose();
    });
  }
});
test('model fitting preserves pivots, dimensions, elevation and rotated placement', () => {
  const source = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4));
  source.position.set(6, 7, 8);
  const fitted = fitFurnitureModel(source, { w: 600, d: 400, h: 900, elev: 1400 });
  fitted.rotation.y = Math.PI / 2;
  const bounds = new THREE.Box3().setFromObject(fitted),
    center = bounds.getCenter(new THREE.Vector3()),
    size = bounds.getSize(new THREE.Vector3());
  near(center.x, 0);
  near(center.z, 0);
  near(bounds.min.y, 1.4);
  near(size.x, 0.4);
  near(size.z, 0.6);
  near(size.y, 0.9);
  assert.throws(() => fitFurnitureModel(new THREE.Group(), { w: 600, d: 400, h: 900 }));
});
test('new placement carries preset properties and immutable mesh identity through validation and roundtrip', () => {
  const project = { rooms: {}, furniture: [] };
  const items = searchCatalog(catalog, { representation: 'mesh', limit: 100 });
  const { next } = prepareBatch(
    {
      requestId: 'place-meshes',
      expectedRevision: 0,
      operations: items.map((item, index) => ({
        type: 'addFurniture',
        catalogId: item.id,
        id: `mesh-${index}`,
        cx: index * 4000,
        cy: 1000,
      })),
    },
    project,
    catalog,
    MATS,
  );
  const loaded = JSON.parse(JSON.stringify(next));
  for (const [index, f] of loaded.furniture.entries()) {
    assert.equal(f.h, items[index].h);
    assert.equal(bundledVariant(f).id, items[index].id);
    assert.equal(bundledVariant({ ...f, type: 'untrusted' }), undefined);
    assert.equal(bundledVariant({ ...f, representationId: 'arbitrary-url' }), undefined);
  }
});
test('bundled GLBs validate, match hashes and budgets and contain no external resources', async () => {
  for (const [key, asset] of Object.entries(bundledAssets)) {
    const bytes = readFileSync(new URL('../public/' + asset.file, import.meta.url));
    assert.equal(bytes.length, asset.bytes);
    assert.ok(bytes.length < 4_000_000);
    assert.ok(asset.triangles < 10000);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    const report = await validator.validateBytes(new Uint8Array(bytes), {
      uri: key + '.glb',
      maxIssues: 20,
    });
    assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues.messages));
    const length = bytes.readUInt32LE(12),
      document = JSON.parse(bytes.subarray(20, 20 + length).toString());
    assert.ok(
      document.images.every(
        (image) => image.uri === undefined && Number.isInteger(image.bufferView),
      ),
    );
    assert.ok(document.buffers.every((buffer) => buffer.uri === undefined));
    assert.match(document.asset.copyright, /CC0-1.0/);
  }
});
test('bundled material maps retain source hashes and color/normal/roughness channels', () => {
  for (const material of Object.values(bundledMaterials))
    for (const channel of ['diff', 'nor_gl', 'arm']) {
      const map = material.maps[channel],
        bytes = readFileSync(new URL('../public/' + map.file, import.meta.url));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), map.sha256);
      assert.equal(bytes.length, map.bytes);
      assert.ok(bytes.length < 2_000_000);
    }
});
test('mounted kitchen modules do not collide with base units but overlapping upper units do', () => {
  const base = { id: 'base', type: 'basecabinet', cx: 0, cy: 0, w: 600, d: 600, h: 860 };
  const upper = {
    id: 'upper',
    type: 'uppercabinet',
    cx: 0,
    cy: 0,
    w: 600,
    d: 350,
    h: 720,
    elev: 1400,
  };
  assert.equal(checkFurnitureCollision(base, [base, upper]).length, 0);
  assert.ok(
    checkFurnitureCollision(upper, [upper, { ...upper, id: 'other' }]).some(
      (hit) => hit.severity === 'collision',
    ),
  );
});
test('paint finishes use an atomic validated operation and preserve the original project on failure', () => {
  const project = { rooms: {}, furniture: [] };
  const input = {
    requestId: 'paint',
    expectedRevision: 0,
    operations: [
      {
        type: 'setProjectFinishes',
        finishes: { wallColor: '#b5c1ac', ceilingColor: defaultFinishes.ceilingColor },
      },
    ],
  };
  assert.equal(prepareBatch(input, project, catalog, MATS).next.finishes.wallColor, '#b5c1ac');
  assert.equal(project.finishes, undefined);
  assert.throws(() =>
    prepareBatch(
      {
        ...input,
        operations: [
          {
            type: 'setProjectFinishes',
            finishes: { wallColor: 'url(secret)', ceilingColor: '#ffffff' },
          },
        ],
      },
      project,
      catalog,
      MATS,
    ),
  );
});

test('textured assets use furniture-only plan footprints without decorative groups', () => {
  for (const item of catalog.filter((value) => value.representation === 'mesh')) {
    const symbol = texturedPlanSymbol(item.type, item.w, item.d, item.color, {
      catalogItemId: item.id,
    });
    assert.match(symbol, /<rect/);
    assert.doesNotMatch(symbol, /circle|ellipse|NaN|undefined/);
  }
  assert.equal(
    texturedPlanSymbol('table', 1000, 600, '#ffffff', { catalogItemId: 'untrusted' }),
    null,
  );
});
