import { brandLogoMarkup, brandLogos } from '../src/data/brandLogos.ts';
import { isSizePreset } from '../src/data/furnitureSizePresets.ts';
import { everydayTypes, leisureTypes } from '../src/furniture/models/expandedTypes.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import validator from 'gltf-validator';
import { catalog, MATS, searchCatalog, placementProperties } from '../src/services/catalogIndex.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import {
  furniturePropertyFields,
  validateFurnitureProperties,
} from '../src/models/furnitureSpec.ts';
import {
  buildExpandedFurniture,
  expandedTypes,
} from '../src/furniture/models/expandedFurniture.ts';
import { expandedPlanSymbol, texturedPlanSymbol } from '../src/furniture/models/expandedSymbols.ts';
import { fitFurnitureModel } from '../src/furniture/models/fitModel.ts';
import { isServicePoint } from '../src/furniture/models/serviceTypes.ts';
import { bundledVariant } from '../src/furniture/models/bundledModels.ts';
import bundledAssets from '../src/catalog/bundledAssets.json' with { type: 'json' };
import bundledMaterials from '../src/catalog/bundledMaterials.json' with { type: 'json' };
import { checkFurnitureCollision } from '../src/furniture/core/collisionEngine.ts';
import { expandedFloorPatterns } from '../src/materials/floorPatterns.ts';
import { defaultFinishes } from '../src/materials/projectFinishes.ts';
import type { BatchInput } from '../src/editor/editorApi.ts';
import type { Furniture, Project } from '../src/types/project.ts';

type Disposable = THREE.Object3D & {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
};
const originalGenericItems = catalog.filter(
  (item) => item.identity === 'generic' && !isSizePreset(item.id),
);
const added = originalGenericItems.filter((item) => item.defaults.h);
const near = (actual: number, expected: number): void =>
  assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} differs from ${expected}`);
test('expanded catalog has 128 dimensioned expansion variants, distinct renderer types and filtered discovery', () => {
  assert.equal(added.length, 128);
  assert.equal(originalGenericItems.length, 194);
  assert.equal(Object.values(MATS).filter((material) => !material.product).length, 37);
  assert.equal(searchCatalog(catalog, { representation: 'mesh', limit: 100 }).length, 22);
  const fits = searchCatalog(catalog, {
    query: 'freezer',
    identity: 'generic',
    maxWidth: 650,
    maxHeight: 1000,
    limit: 100,
  });
  assert.deepEqual(
    fits.map((item) => item.name),
    ['Under-counter Freezer', 'Compact Chest Freezer'],
  );
  assert.deepEqual(
    searchCatalog(catalog, { offset: 3, limit: 2 }).map((item) => item.id),
    catalog.slice(3, 5).map((item) => item.id),
  );
  assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
  for (const item of added) {
    validateFurnitureProperties(
      { ...item, ...placementProperties(item) } as Furniture,
      item.defaults,
    );
    assert.ok(
      furniturePropertyFields({ ...item, ...item.defaults } as Furniture).some(
        (field) => field.key === 'h',
      ),
    );
  }
});
test('all expanded procedural types render nonempty geometry and plan symbols at their declared dimensions', () => {
  assert.equal(expandedTypes.length, 72);
  for (const type of expandedTypes) {
    const item = added.find((item) => item.type === type)!,
      f = { ...item, ...placementProperties(item) } as Furniture;
    const model = buildExpandedFurniture(f)!,
      bounds = new THREE.Box3().setFromObject(model),
      size = bounds.getSize(new THREE.Vector3());
    if (isServicePoint(f)) {
      for (const [actual, limit] of [
        [size.x, item.w],
        [size.y, item.h!],
        [size.z, item.d],
      ])
        assert.ok(actual > 0.002 && actual <= limit / 1000 + 0.003, `${type} ${actual} > ${limit}`);
      assert.ok(bounds.min.y >= (f.elev || 0) / 1000 - 0.003, type);
      assert.ok(bounds.max.y <= (f.elev! + f.h!) / 1000 + 0.003, type);
    } else if (item.section === 'stairs') {
      assert.ok(size.x >= item.w / 1000 - 0.01 && size.x <= item.w / 1000 + 0.06, type);
      assert.ok(size.z >= item.d / 1000 - 0.01 && size.z <= item.d / 1000 + 0.06, type);
      assert.ok(size.y >= item.h! / 1000 && size.y <= item.h! / 1000 + 1.1, type);
      near(bounds.min.y, 0);
    } else {
      near(size.x, item.w / 1000);
      near(size.z, item.d / 1000);
      near(size.y, item.h! / 1000);
      near(bounds.min.y, (f.elev || 0) / 1000);
    }
    const symbol = expandedPlanSymbol(type, f.w, f.d, f.color!)!;
    assert.match(symbol, /<(rect|path|ellipse|polygon)/);
    assert.doesNotMatch(symbol, /NaN|undefined/);
    model.traverse((node: Disposable) => {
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
  const project: Project = { rooms: {}, furniture: [] };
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
    assert.equal(bundledVariant(f)!.id, items[index].id);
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
        (image: { uri?: string; bufferView?: number }) =>
          image.uri === undefined && Number.isInteger(image.bufferView),
      ),
    );
    assert.ok(document.buffers.every((buffer: { uri?: string }) => buffer.uri === undefined));
    assert.match(document.asset.copyright, /CC0-1.0/);
  }
});
test('bundled material maps retain source hashes and color/normal/roughness channels', () => {
  for (const material of Object.values(bundledMaterials))
    for (const channel of ['diff', 'nor_gl', 'arm'] as const) {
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
  const project: Project = { rooms: {}, furniture: [] };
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
  assert.equal(
    prepareBatch(input as BatchInput, project, catalog, MATS).next.finishes!.wallColor,
    '#b5c1ac',
  );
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
    })!;
    assert.match(symbol, /<(rect|path|ellipse|polygon)/);
    assert.doesNotMatch(symbol, /<g[ >]|NaN|undefined/);
  }
  assert.equal(
    texturedPlanSymbol('table', 1000, 600, '#ffffff', { catalogItemId: 'untrusted' }),
    null,
  );
});

test('leisure variants have permanent unique identities, localized labels and distinct symbols in both styles', () => {
  const symbols = new Set();
  const project: Project = { rooms: {}, furniture: [] };
  const items = leisureTypes.map((type, index) => {
    const matches = catalog.filter((item) => item.type === type);
    assert.equal(matches.length, 1);
    const item = matches[0];
    assert.equal(item.id, `floorcery:variant:${String(205 + index).padStart(5, '0')}`);
    assert.equal(item.category, 'Study & Leisure');
    assert.equal(item.identity, 'generic');
    assert.equal(item.dimensionSource, 'planning_preset');
    assert.ok(item.clearances.front! >= 500);
    assert.ok(item.tags.includes('leisure'));
    for (const locale of JSON.parse(readFileSync('src/i18n/locales.json', 'utf8'))) {
      const dictionary = JSON.parse(readFileSync(`src/i18n/${locale.code}.json`, 'utf8'));
      assert.ok(dictionary[item.labelKey!], `${locale.code}: ${item.labelKey}`);
    }
    for (const handDrawn of [false, true]) {
      const symbol = expandedPlanSymbol(type, item.w, item.d, item.color, handDrawn)!;
      assert.doesNotMatch(symbol, /NaN|undefined/);
      assert.match(symbol, handDrawn ? /#665b4e/ : /#59665c/);
      symbols.add(symbol);
    }
    return item;
  });
  assert.equal(symbols.size, leisureTypes.length * 2);
  assert.equal(new Set(catalog.map((item) => item.assetId)).size, catalog.length);
  const { next } = prepareBatch(
    {
      requestId: 'place-leisure',
      expectedRevision: 0,
      operations: items.map((item, index) => ({
        type: 'addFurniture',
        catalogId: item.id,
        id: `leisure-${index}`,
        cx: index * 4000,
        cy: 1000,
      })),
    },
    project,
    catalog,
    MATS,
  );
  for (const [index, f] of JSON.parse(JSON.stringify(next)).furniture.entries()) {
    assert.equal(f.h, items[index].h);
    assert.equal(f.catalogItemId, items[index].id);
  }
  assert.equal(project.furniture.length, 0);
});

test('brand logos preserve the pinned paths and identify listed brands', () => {
  const brands = new Set(catalog.map((item) => item.product?.brand).filter(Boolean));
  for (const brand of Object.keys(brandLogos)) assert.ok(brands.has(brand), brand);
  const hashes = {
    IKEA: 'fdb68232ff956fb2b61c0a706011709f950866ad82635de381614df992536c2f',
    Samsung: '819d1959f3ee5db8244f0a7cac1747f289a39c8908be8f656fcae0044072b3ee',
  };
  for (const [brand, hash] of Object.entries(hashes)) {
    const logo = brandLogos[brand];
    assert.equal(createHash('sha256').update(logo.path!).digest('hex'), hash);
    assert.match(logo.viewBox, /^0 [\d.]+ 24 [\d.]+$/);
  }
  assert.equal(brandLogos.Unknown, undefined);
  assert.match(
    brandLogoMarkup('IKEA', 'logo'),
    /<rect [^>]*fill="#ffdb00"\/><path [^>]*fill="#0058a3"/,
  );
  assert.match(brandLogoMarkup('Samsung', 'logo'), /fill="#1428a0"/);
  assert.match(brandLogoMarkup('MUJI', 'logo'), /fill="#7f0019"/);
  assert.match(brandLogoMarkup('Herman Miller', 'logo'), /fill="#e32d00"/);
  assert.match(brandLogoMarkup('Article', 'logo'), /href="\/catalog\/brand\/article\.png"/);
  assert.ok(readFileSync(new URL('../public/catalog/brand/article.png', import.meta.url)).length);
  assert.equal(brandLogoMarkup('Unknown', 'logo'), '');
});

test('everyday variants keep reserved identities, translated labels, separate clearances and saved placement properties', () => {
  const symbols = new Set();
  const items = everydayTypes.map((type, index) => {
    const matches = catalog.filter((item) => item.type === type);
    assert.equal(matches.length, 1);
    const item = matches[0];
    assert.equal(item.id, `floorcery:variant:${String(220 + index).padStart(5, '0')}`);
    assert.equal(item.identity, 'generic');
    assert.equal(item.dimensionSource, 'planning_preset');
    assert.equal(item.representation, 'procedural');
    assert.equal(item.rightsId, 'floorcery:rights:builtin-mit');
    assert.ok(item.tags.length >= 3);
    assert.deepEqual(Object.keys(item.clearances).sort(), ['back', 'front', 'left', 'right']);
    assert.ok(item.clearances.front! >= 300);
    for (const locale of JSON.parse(readFileSync('src/i18n/locales.json', 'utf8'))) {
      const dictionary = JSON.parse(readFileSync(`src/i18n/${locale.code}.json`, 'utf8'));
      assert.ok(dictionary[item.labelKey!], `${locale.code}: ${item.labelKey}`);
      for (const group of ['outdoor', 'nursery', 'fitness', 'pets'])
        assert.ok(dictionary[`ui.catalog.group.${group}`]);
    }
    for (const handDrawn of [false, true]) {
      const symbol = expandedPlanSymbol(type, item.w, item.d, item.color, handDrawn)!;
      assert.doesNotMatch(symbol, /NaN|undefined/);
      assert.match(symbol, handDrawn ? /#665b4e/ : /#59665c/);
      symbols.add(symbol);
    }
    return item;
  });
  assert.equal(items.length, 30);
  assert.equal(symbols.size, items.length * 2);
  assert.equal(catalog.filter((item) => item.name === 'Garden Bench').length, 1);
  const project: Project = { rooms: {}, furniture: [] };
  const { next } = prepareBatch(
    {
      requestId: 'place-everyday',
      expectedRevision: 0,
      operations: items.map((item, index) => ({
        type: 'addFurniture',
        catalogId: item.id,
        id: `everyday-${index}`,
        cx: index * 4000,
        cy: 1000,
        rot: 90,
      })),
    },
    project,
    catalog,
    MATS,
  );
  for (const [index, f] of JSON.parse(JSON.stringify(next)).furniture.entries()) {
    assert.equal(f.h, items[index].h);
    assert.equal(f.w, items[index].w);
    assert.equal(f.d, items[index].d);
    assert.equal(f.catalogItemId, items[index].id);
    assert.equal(f.representationId, items[index].representationId);
    const model = buildExpandedFurniture(f)!;
    model.rotation.y = Math.PI / 2;
    const bounds = new THREE.Box3().setFromObject(model),
      size = bounds.getSize(new THREE.Vector3()),
      center = bounds.getCenter(new THREE.Vector3());
    near(size.x, f.d / 1000);
    near(size.z, f.w / 1000);
    near(bounds.min.y, 0);
    near(center.x, 0);
    near(center.z, 0);
    model.traverse((node: Disposable) => {
      node.geometry?.dispose();
      for (const material of [node.material].flat()) material?.dispose();
    });
  }
  assert.equal(project.furniture.length, 0);
  assert.equal(searchCatalog(catalog, { query: 'yoga', maxHeight: 10 })[0].h, 8);
});

test('thin yoga mats keep editable realistic heights through the command boundary', () => {
  const item = catalog.find((item) => item.type === 'yogamat')!;
  const { next } = prepareBatch(
    {
      requestId: 'thin-yoga-mat',
      expectedRevision: 0,
      operations: [
        { type: 'addFurniture', catalogId: item.id, id: 'yoga-mat', cx: 0, cy: 0 },
        { type: 'updateFurniture', id: 'yoga-mat', patch: { h: 5 } },
      ],
    },
    { rooms: {}, furniture: [] },
    catalog,
    MATS,
  );
  assert.equal(next.furniture[0].h, 5);
  assert.throws(() => validateFurnitureProperties({ type: 'standingdesk' } as never, { h: 5 }));
});

test('artificial grass is a floor finish with its own plan pattern', () => {
  assert.equal(MATS.artificialgrass?.pattern, 'grass');
  const pattern = expandedFloorPatterns().match(
    /<pattern id="m-artificialgrass".*?<\/pattern>/,
  )?.[0];
  assert.match(pattern || '', /<path d="M\d+ \d+l/);
  assert.doesNotMatch(pattern || '', /NaN|undefined/);
});
