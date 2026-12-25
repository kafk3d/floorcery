import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/flooringProducts.json' with { type: 'json' };
import {
  flooringProduct,
  flooringProducts,
  flooringWaste,
  normalLayout,
  searchFlooring,
} from '../src/catalog/flooring.ts';
import { plankPatternMarkup, plankTile } from '../src/materials/plankLayout.ts';
import { MATS } from '../src/data/catalog.ts';
import { createProjectQuote } from '../src/estimates/quoteEngine.ts';
import { prepareBatch, createEditorApi } from '../src/editor/editorApi.ts';
import { catalog } from '../src/services/catalogIndex.ts';
import type { EditorApiOptions } from '../src/editor/editorApi.ts';
import type { PatternMaterial } from '../src/types/catalog.ts';
import type { Project } from '../src/types/project.ts';

test('every flooring collection carries real dimensions, pack contents and sources', () => {
  assert.ok(data.collections.length >= 5);
  for (const collection of data.collections) {
    assert.ok(collection.brand && collection.series, collection.id);
    assert.ok(['laminate', 'vinyl'].includes(collection.category), collection.id);
    assert.ok(
      collection.markets.every((market) => /^[A-Z]{2}$/.test(market)),
      collection.id,
    );
    const { length, width, thickness } = collection.plank;
    assert.ok(length >= 600 && length <= 2500 && width >= 90 && width <= 400, collection.id);
    assert.ok(thickness >= 2 && thickness <= 22, collection.id);
    const pack = (length * width * collection.piecesPerPack) / 1e6;
    assert.ok(Math.abs(pack - collection.packM2) / collection.packM2 < 0.02, collection.id);
    assert.ok(
      collection.sources.length && collection.sources.every((url) => url.startsWith('https://')),
    );
    for (const decor of collection.decors) {
      assert.match(decor.tone, /^#[0-9a-f]{6}$/);
      assert.ok(decor.url.startsWith('https://'), decor.name);
    }
  }
  assert.equal(
    new Set(flooringProducts.map((product) => product.id)).size,
    flooringProducts.length,
  );
  for (const product of flooringProducts) {
    assert.match(product.id, /^[a-zA-Z0-9:_-]{1,120}$/);
    assert.equal(MATS[product.id].product, product.id);
  }
});

test('search filters by words, category and market', () => {
  assert.ok(
    searchFlooring({ query: 'soft oak' }).every((product) => /soft oak/i.test(product.name)),
  );
  assert.ok(searchFlooring({ category: 'vinyl' }).every((product) => product.category === 'vinyl'));
  assert.ok(searchFlooring({ market: 'us' }).every((product) => product.markets.includes('US')));
  assert.ok(searchFlooring({ market: 'pl' }).length > 0);
});

test('laying patterns tile to scale and diagonal laying wastes more', () => {
  const plank = { length: 1380, width: 190 };
  for (const pattern of ['straight', 'brick', 'random']) {
    const tile = plankTile(plank, { pattern });
    assert.equal(tile.width, 1380 * 3);
    const covered = tile.boards.reduce((sum, board) => sum + board.w * board.h, 0);
    assert.equal(covered, tile.width * tile.height);
  }
  assert.deepEqual(normalLayout({ pattern: 'brick', angle: 225 }), { pattern: 'brick', angle: 45 });
  assert.ok(
    flooringWaste({ pattern: 'straight', angle: 45 }) > flooringWaste({ pattern: 'straight' }),
  );
  const markup = plankPatternMarkup('x', MATS[flooringProducts[0].id] as PatternMaterial, {
    angle: 30,
  });
  assert.match(markup, /patternTransform="rotate\(30\)"/);
});

test('rooms laid with a product get packs and pattern waste in the estimate', () => {
  const product = flooringProduct('flooring:quick-step-impressive:im1855');
  assert.ok(product);
  const project = {
    furniture: [],
    rooms: {
      living: { name: 'Living', mat: product.id, layout: { pattern: 'straight', angle: 45 } },
    },
    architecture: {
      rooms: [
        {
          id: 'living',
          name: 'Living',
          mat: product.id,
          poly: [
            [0, 0],
            [5000, 0],
            [5000, 4000],
            [0, 4000],
          ],
        },
      ],
    },
  } as Project;
  const row = createProjectQuote(project).rows.find((value) => value.id === `floor:${product.id}`)!;
  assert.equal(row.name, product.name);
  assert.equal(row.netQuantity, 20);
  assert.equal(row.wasteRate, 0.12);
  assert.equal(row.packs, Math.ceil((20 * 1.12) / product.packM2));
});

test('agents search products and lay them with a pattern through updateRoom', async () => {
  let state = {
      furniture: [],
      rooms: { living: { name: 'Living', mat: 'wood' } },
      architecture: {
        rooms: [
          {
            id: 'living',
            name: 'Living',
            mat: 'wood',
            poly: [
              [0, 0],
              [4000, 0],
              [4000, 3000],
              [0, 3000],
            ],
          },
        ],
      },
    } as Project,
    revision = 0;
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    transact(next: Project) {
      state = next;
      revision++;
      return true as boolean;
    },
  } as unknown as EditorApiOptions);
  const [found] = (
    api.search_flooring({ query: 'abergele natural' }) as {
      products: { decor: string; materialId: string }[];
    }
  ).products;
  assert.equal(found.decor, 'Natural Abergele Oak');
  await api.apply_batch({
    requestId: 'floor',
    expectedRevision: 0,
    operations: [
      {
        type: 'updateRoom',
        id: 'living',
        patch: { mat: found.materialId, layout: { pattern: 'brick', angle: 90 } },
      },
    ],
  });
  assert.equal(state.rooms.living.mat, found.materialId);
  assert.deepEqual(state.rooms.living.layout, { pattern: 'brick', angle: 90 });
  assert.throws(
    () =>
      prepareBatch(
        {
          requestId: 'x',
          expectedRevision: 1,
          operations: [
            {
              type: 'updateRoom',
              id: 'living',
              patch: { layout: { pattern: 'herringbone' as never, angle: 0 } },
            },
          ],
        },
        state,
        catalog,
        MATS,
      ),
    /herringbone|Invalid/,
  );
});
