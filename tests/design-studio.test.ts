import test from 'node:test';
import assert from 'node:assert/strict';
import {
  plainSnapshot,
  polygonArea,
  calculateEstimate,
  compareDesigns,
  serializeCsv,
} from '../src/services/designStudio.ts';
import { formatCurrency } from '../src/i18n/currency.ts';
import { createDesignVersions } from '../src/services/designVersions.ts';
import type { Furniture, Project } from '../src/types/project.ts';
const project: Project = {
  rooms: { r: { name: 'Living Room', mat: 'wood' } },
  architecture: {
    rooms: [
      {
        id: 'r',
        poly: [
          [0, 0],
          [2000, 0],
          [2000, 3000],
          [0, 3000],
        ],
      },
    ],
  },
  furniture: [{ id: 'f', type: 'sofa', name: 'Sofa', cx: 500, cy: 500 }],
} as never;
test('area in square meters and materials estimate', () => {
  assert.equal(polygonArea(project.architecture!.rooms![0].poly), 6);
  const e = calculateEstimate(project);
  assert.equal(e.area, 6);
  assert.equal(e.rows.length, 2);
  assert.equal(e.subtotal, 0);
  assert.equal(e.total, null);
  assert.equal(e.coverage.unpricedLines, 2);
});
test('different plans compare consistently', () => {
  const next = plainSnapshot(project);
  next.furniture.push({ id: '2', type: 'table', name: 'Table' } as Furniture);
  assert.equal(compareDesigns(project, next).furnitureB, 2);
  assert.equal(compareDesigns(project, next).delta, null);
});
test('CSV quotes and Unicode BOM for Excel', () => {
  const csv = serializeCsv([
    {
      category: 'Furniture',
      name: 'Test,\u0022Object\u0022',
      quantity: 1,
      unit: 'items',
      unitPrice: 100,
      total: 100,
    },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Test,\u0022\u0022Object\u0022\u0022'));
});
test('language changes only formatting, never the currency or amount', () => {
  assert.equal(formatCurrency(1000, 'en', 'USD'), '$1,000.00');
  assert.ok(formatCurrency(1000, 'ja', 'USD').includes('1,000.00'));
  assert.equal(formatCurrency(null, 'en', 'USD'), '—');
});
test('versions save immutable project and restore', () => {
  const data = new Map<string, string>(),
    storage: Storage = {
      getItem: (k: string) => data.get(k) || null,
      setItem: (k: string, v: string) => data.set(k, v),
    } as never;
  const versions = createDesignVersions(storage);
  const r = versions.save('A', project);
  project.furniture[0].cx = 900;
  assert.equal(versions.get(r.id)!.furniture[0].cx, 500);
  assert.equal(versions.list().length, 1);
  versions.remove(r.id);
  assert.equal(versions.list().length, 0);
});
test('reactive Proxy snapshot does not throw DataCloneError', () => {
  const proxy = new Proxy({ furniture: [new Proxy({ id: 'x' }, {})], rooms: {} }, {});
  assert.deepEqual(plainSnapshot(proxy).furniture[0], { id: 'x' });
});
