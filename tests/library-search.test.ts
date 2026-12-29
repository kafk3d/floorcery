import test from 'node:test';
import assert from 'node:assert/strict';
import { indexLibraryItem, searchLibrary } from '../src/services/librarySearch.ts';
import { catalog, searchCatalog } from '../src/services/catalogIndex.ts';
import type { CatalogItem } from '../src/types/catalog.ts';

const items = [
  {
    id: 'generic',
    name: 'Bench',
    type: 'bench',
    category: 'Seating',
    w: 1200,
    d: 400,
    identity: 'generic',
    tags: ['wood'],
  },
  {
    id: 'product',
    name: 'Bookcase',
    type: 'shelf',
    category: 'Storage',
    w: 800,
    d: 280,
    h: 2020,
    identity: 'manufacturer',
    product: { brand: 'IKEA', series: 'BILLY', articleNumber: '002.638.50' },
  },
] as CatalogItem[];

test('fit accepts either footprint orientation including exact boundaries', () => {
  assert.deepEqual(searchLibrary(items, { maxWidth: 400, maxDepth: 1200 }), items);
  assert.deepEqual(searchLibrary(items, { maxWidth: 399, maxDepth: 1200 }), [items[1]]);
  assert.deepEqual(searchLibrary(items, { maxWidth: 400, maxDepth: 1199 }), [items[1]]);
  assert.deepEqual(searchLibrary(items, { maxWidth: 279 }), []);
  assert.deepEqual(searchLibrary(items, { maxDepth: 280 }), [items[1]]);
});

test('brand and generic identity filters combine with text and dimensions', () => {
  assert.deepEqual(
    searchLibrary(items, { brand: 'iKeA', query: 'billy', maxWidth: 280, maxDepth: 800 }),
    [items[1]],
  );
  assert.deepEqual(searchLibrary(items, { brand: 'Samsung' }), []);
  assert.deepEqual(searchLibrary(items, { identity: 'generic', query: 'wood' }), [items[0]]);
  assert.deepEqual(searchLibrary(items, { identity: 'generic', brand: 'IKEA' }), []);
});

test('article queries accept dots, digits, spaces and hyphens without changing leading zeros', () => {
  for (const query of ['002.638.50', '00263850', '002 638 50', '002-638-50']) {
    assert.deepEqual(searchLibrary(items, { query }), [items[1]]);
    assert.deepEqual(
      searchLibrary(
        items.map((item) => indexLibraryItem(item)),
        { query },
      ),
      [indexLibraryItem(items[1])],
    );
  }
  assert.deepEqual(searchLibrary(items, { query: '00263851' }), []);
});

test('indexed labels, names, categories and tags remain searchable', () => {
  const entry = indexLibraryItem(items[0], ['Localized bench label']);
  for (const query of [' BENCH ', 'localized', 'seating', 'wood']) {
    assert.deepEqual(searchLibrary([entry], { query }), [entry]);
  }
  assert.deepEqual(searchLibrary([entry], { category: 'SEATING' }), [entry]);
  assert.deepEqual(searchLibrary([entry], { category: 'Storage' }), []);
});

test('words match in any order and every word must match', () => {
  for (const query of ['IKEA bookcase', 'bookcase ikea', 'billy  ikea storage'])
    assert.deepEqual(searchLibrary(items, { query }), [items[1]]);
  assert.deepEqual(searchLibrary(items, { query: 'ikea bench' }), []);
  const ids = (query: string) => searchCatalog(catalog, { query, limit: 100 }).map(({ id }) => id);
  assert.ok(ids('IKEA sofa').length > 0);
  assert.deepEqual(ids('IKEA sofa'), ids('sofa IKEA'));
});

test('missing height is excluded only when a maximum height is requested', () => {
  assert.deepEqual(searchLibrary(items, { maxHeight: 2020 }), [items[1]]);
  assert.deepEqual(searchLibrary(items, { maxHeight: 2019 }), []);
  assert.deepEqual(searchLibrary(items), items);
});

test('MCP catalog search shares rotation and article matching with the library', () => {
  const product = catalog.find((item) => item.product?.brand === 'IKEA' && item.w > item.d)!;
  const options = {
    query: product.product!.articleNumber!.replaceAll('.', '-'),
    maxWidth: product.d,
    maxDepth: product.w,
  };
  assert.deepEqual(searchCatalog(catalog, options), searchLibrary(catalog, options).slice(0, 30));
  assert.ok(searchCatalog(catalog, options).includes(product));
});
