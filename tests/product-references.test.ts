import test from 'node:test';
import assert from 'node:assert/strict';
import references from '../src/data/productReferences.json' with { type: 'json' };
import { LIB } from '../src/data/catalog.ts';
import { catalog, resolveCatalogItem, searchCatalog } from '../src/services/catalogIndex.ts';
import { rightsRecords } from '../src/catalog/rights.ts';
import { canUseAsset } from '../src/catalog/contracts.ts';
import { createProjectQuote } from '../src/estimates/quoteEngine.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import { MATS } from '../src/services/catalogIndex.ts';
import type { Furniture, Project } from '../src/types/project.ts';

const products = catalog.filter((item) => item.identity === 'manufacturer');
const normalize = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const formats: Record<string, RegExp> = {
  IKEA: /^\d{3}\.\d{3}\.\d{2}$/,
  Samsung: /^[A-Z0-9]{8,16}(\/[A-Z0-9]{2,3})?$/,
  MUJI: /^(\d{4}|P-\d{5}-[A-Z0-9]-\d{6})$/,
  Article: /^SKU\d+[A-Z]?$/,
  'Herman Miller': /^[A-Z0-9.]+$/,
};
const sites: Record<string, RegExp> = {
  IKEA: /^https:\/\/www\.ikea\.com\/gb\/en\/p\//,
  Samsung: /^https:\/\/www\.samsung\.com\/uk\//,
  MUJI: /^https:\/\/(www|uk|france|germany)\.muji\.eu\/products\//,
  Article: /^https:\/\/www\.article\.com\/product\/\d+\//,
  'Herman Miller': /^https:\/\/store\.hermanmiller\.com\/[^/]+\/[^/]+\/\d+(?:-\d+)?\.html/,
};
const genericTypes = new Set(
  LIB.filter((group) => !group.brand).flatMap((group) => group.items.map((item) => item[0])),
);

test('product references carry a traceable source and plausible millimetre dimensions', () => {
  assert.ok(references.length >= 750);
  assert.deepEqual(
    new Set(references.map((product) => product.brand)),
    new Set(Object.keys(sites)),
  );
  for (const product of references) {
    assert.match(product.articleNumber, formats[product.brand]);
    assert.match(product.url, sites[product.brand]);
    if (['IKEA', 'Samsung'].includes(product.brand))
      assert.ok(normalize(product.url).includes(normalize(product.articleNumber)), product.url);
    assert.match(product.market, /^[A-Z]{2}$/);
    assert.ok([product.w, product.d, product.h].every(Number.isInteger));
    assert.match(product.retrievedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(genericTypes.has(product.type), product.type);
    for (const key of ['w', 'd'] as const) assert.ok(product[key] >= 150 && product[key] <= 6000);
    assert.ok(product.h >= 2 && product.h <= 3000);
    assert.match(product.color, /^#[0-9a-f]{6}$/);
  }
  assert.equal(
    new Set(references.map((product) => `${product.brand}:${product.articleNumber}`)).size,
    references.length,
  );
});

test('brand products expose manufacturer identity with approximate appearance', () => {
  assert.equal(products.length, references.length);
  assert.equal(new Set(products.map((item) => item.id)).size, products.length);
  const [first] = references;
  const item = resolveCatalogItem(
    catalog,
    `floorcery:product:ikea-${normalize(first.articleNumber)}`,
  )!;
  assert.equal(item.fidelity, 'manufacturer');
  assert.equal(item.appearance, 'approximate');
  assert.equal(item.dimensionSource, 'manufacturer_listing');
  assert.equal(item.product!.articleNumber, first.articleNumber);
  assert.equal(item.product!.sourceUrl, first.url);
  assert.deepEqual([item.w, item.d, item.h], [first.w, first.d, first.h]);
  assert.ok(
    canUseAsset(rightsRecords[item.rightsId as keyof typeof rightsRecords], 'mcpUse') &&
      canUseAsset(rightsRecords[item.rightsId as keyof typeof rightsRecords], 'export3D'),
  );
  assert.ok(
    catalog.filter((entry) => !entry.product).every((entry) => entry.identity === 'generic'),
  );
});

test('search finds products by brand, series, and either article number format', () => {
  const [first] = references;
  const digits = first.articleNumber.replace(/\D/g, '');
  for (const query of [first.articleNumber, digits])
    assert.equal(searchCatalog(catalog, { query })[0]!.product!.articleNumber, first.articleNumber);
  assert.ok(
    searchCatalog(catalog, { query: first.series.toLowerCase(), limit: 100 }).some(
      (item) => item.product?.series === first.series,
    ),
  );
  const branded = searchCatalog(catalog, { brand: 'ikea', limit: 100 });
  assert.ok(branded.length > 0 && branded.every((item) => item.product!.brand === 'IKEA'));
  const samsung = references.find((product) => product.brand === 'Samsung')!;
  assert.equal(
    searchCatalog(catalog, { query: samsung.articleNumber.split('/')[0].toLowerCase() })[0]!
      .product!.articleNumber,
    samsung.articleNumber,
  );
  assert.ok(
    searchCatalog(catalog, { brand: 'samsung', limit: 100 }).every(
      (item) => item.product!.brand === 'Samsung',
    ),
  );
  for (const brand of ['MUJI', 'Article', 'Herman Miller']) {
    const referencesByBrand = references.filter((product) => product.brand === brand);
    assert.ok(referencesByBrand.length >= 40, brand);
    const matches = searchCatalog(catalog, { brand, limit: 100 });
    assert.ok(matches.length && matches.every((item) => item.product!.brand === brand));
    for (const product of referencesByBrand) {
      const [match] = searchCatalog(catalog, { brand, query: product.articleNumber }) as [
        (typeof catalog)[number],
      ];
      assert.equal(match.product!.articleNumber, product.articleNumber);
      assert.deepEqual([match.w, match.d, match.h], [product.w, product.d, product.h]);
    }
  }
  assert.ok(
    searchCatalog(catalog, { identity: 'generic', limit: 100 }).every((item) => !item.product),
  );
});

test('placing a product keeps its identity and only the exact size can take its offer', () => {
  const item = products[0];
  const { next } = prepareBatch(
    {
      requestId: 'place-product',
      expectedRevision: 0,
      operations: [{ type: 'addFurniture', catalogId: item.id, cx: 2000, cy: 2000 }],
    },
    { rooms: {}, furniture: [] },
    catalog,
    MATS,
  );
  const placed = next.furniture.at(-1)!;
  assert.equal(placed.catalogItemId, item.id);
  assert.deepEqual([placed.w, placed.d], [item.w, item.d]);
  const rights = rightsRecords['floorcery:rights:builtin-mit'];
  const offer = {
    id: 'fixture:offer',
    rightsId: rights.id,
    catalogItemId: item.id,
    catalogVersion: item.version,
    seller: 'Fixture seller',
    market: 'GB',
    money: { amountMinor: 5500, currency: 'GBP' },
    unit: 'item',
    availability: 'in_stock',
    taxBasis: 'included',
    sourceUrl: 'https://example.invalid/offer',
    observedAt: '2026-12-05T00:00:00Z',
    expiresAt: '2026-12-07T00:00:00Z',
  };
  const quote = (furniture: Furniture) =>
    createProjectQuote(
      {
        rooms: {},
        furniture: [furniture],
        estimateSettings: { currency: 'GBP', market: 'GB' },
      } as Project,
      {
        catalog: [item],
        offers: [offer],
        offerRights: { [rights.id]: rights },
        asOf: '2026-12-06T12:00:00Z',
      },
    ).totals.totalMinor;
  assert.equal(quote(placed), 5500);
  assert.equal(quote({ ...placed, w: placed.w + 100 }), null);
});
