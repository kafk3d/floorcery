import test from 'node:test';
import assert from 'node:assert/strict';
import { LIB } from '../src/data/catalog.ts';
import { buildCatalog, catalog, MATS, resolveCatalogItem } from '../src/services/catalogIndex.ts';
import { rightsRecords } from '../src/catalog/rights.ts';
import {
  canUseAsset,
  majorToMinor,
  formatMoney,
  estimateSettingsSchema,
} from '../src/catalog/contracts.ts';
import { createProjectQuote, purchaseQuantity, paintLiters } from '../src/estimates/quoteEngine.ts';
import { createEditorApi, prepareBatch } from '../src/editor/editorApi.ts';
import type { EditorApiOptions } from '../src/editor/editorApi.ts';
import { validateProject } from '../src/services/projectValidation.ts';
import { compareDesigns, serializeCsv } from '../src/services/designStudio.ts';
import type { EstimateSettings, Furniture, Project, Room } from '../src/types/project.ts';
import type { CatalogItem } from '../src/types/catalog.ts';

type Rate = EstimateSettings['rates'][number];
type RateUnit = Rate['unit'];
type BatchInput = Parameters<typeof prepareBatch>[0];
type OwnedFurniture = Furniture & { owned?: boolean };
const rights = rightsRecords['floorcery:rights:builtin-mit'];
const asOf = '2026-12-06T12:00:00.000Z';
const rate = (
  targetId: string,
  amountMinor: number,
  unit: RateUnit = 'item',
  currency: string = 'USD',
  extra: Partial<Rate> = {},
): Rate =>
  ({
    targetId,
    money: { amountMinor, currency },
    unit,
    source: { kind: 'manual', label: 'User-entered price' },
    ...extra,
  }) as Rate;
const room = (id: string, x: number = 0): Room => ({
  id,
  name: id,
  mat: 'wood',
  poly: [
    [x, 0],
    [x + 4000, 0],
    [x + 4000, 5000],
    [x, 5000],
  ],
});
function fixture(): Project {
  return {
    rooms: { a: { mat: 'wood' }, b: { mat: 'wood' } },
    architecture: { rooms: [room('a'), room('b', 4000)] },
    furniture: [{ id: 'desk', type: 'desk', name: 'Desk', cx: 2000, cy: 1000, w: 1400, d: 600 }],
  } as Project;
}
test('canonical identity survives reorder and rename; historical IDs still place the canonical variant', () => {
  const shuffled = structuredClone(LIB).reverse();
  for (const category of shuffled) {
    category.items.reverse();
    for (const item of category.items) item[1] = 'Renamed';
  }
  const rebuilt = buildCatalog(shuffled);
  for (const item of catalog) {
    assert.equal(resolveCatalogItem(rebuilt, item.id)!.id, item.id);
    for (const alias of item.aliases!)
      assert.equal(resolveCatalogItem(rebuilt, alias)!.id, item.id);
  }
  const item = resolveCatalogItem(catalog, 'builtin:1:0')!;
  const { next } = prepareBatch(
    {
      requestId: 'place',
      expectedRevision: 0,
      operations: [{ type: 'addFurniture', catalogId: 'builtin:1:0', cx: 1000, cy: 1000 }],
    },
    { rooms: {}, furniture: [] } as Project,
    catalog,
    MATS,
  );
  assert.equal(next.furniture[0].catalogItemId, item.id);
  assert.equal(
    validateProject(JSON.parse(JSON.stringify(next))).furniture[0].representationId,
    item.representationId,
  );
  assert.equal(new Set(catalog.map((item) => item.id)).size, catalog.length);
});
test('rights fail closed for absent permission, invalid date, territory and expiry', () => {
  assert.equal(canUseAsset(rights, 'mcpUse', { asOf }), true);
  assert.equal(canUseAsset(undefined, 'mcpUse', { asOf }), false);
  assert.equal(canUseAsset({ ...rights, permissions: {} }, 'mcpUse', { asOf }), false);
  assert.equal(canUseAsset(rights, 'mcpUse', { asOf: 'bad' }), false);
  const regional = { ...rights, territories: ['JP'], expiresAt: '2026-12-07T00:00:00Z' };
  assert.equal(canUseAsset(regional, 'mcpUse', { asOf, market: 'JP' }), true);
  assert.equal(canUseAsset(regional, 'mcpUse', { asOf, market: 'US' }), false);
  assert.equal(
    canUseAsset(regional, 'mcpUse', { asOf: '2026-12-07T00:00:00Z', market: 'JP' }),
    false,
  );
});
test('currency arithmetic preserves ISO precision without exchange rates', () => {
  assert.equal(majorToMinor('12.34', 'USD'), 1234);
  assert.equal(majorToMinor('1234', 'JPY'), 1234);
  assert.equal(majorToMinor('12.345', 'KWD'), 12345);
  assert.equal(majorToMinor('0', 'USD'), 0);
  assert.throws(() => majorToMinor('12.001', 'USD'), /precision/);
  assert.throws(() => majorToMinor('1.1', 'JPY'), /precision/);
  assert.throws(() => majorToMinor('9007199254740991', 'USD'), /large/);
  assert.equal(formatMoney(null, 'USD'), '—');
  assert.throws(() => estimateSettingsSchema.parse({ currency: 'ZZZ' }));
});
test('whole packs round after aggregating rooms; paint uses coats and coverage', () => {
  assert.deepEqual(purchaseQuantity(20, { wasteRate: 0.08, coveragePerPack: 2.2 }), {
    netQuantity: 20,
    requiredQuantity: 21.6,
    purchaseQuantity: 10,
    coverageQuantity: 22,
    purchaseUnit: 'pack',
  });
  const project = fixture();
  project.estimateSettings = {
    rates: [rate('floor:wood', 1000, 'pack', 'USD', { coveragePerPack: 2.2 })],
  } as EstimateSettings;
  const q = createProjectQuote(project, { asOf });
  assert.equal(q.rows[0].purchaseQuantity, 20);
  assert.equal(q.rows[0].amountMinor, 20000);
  assert.equal(q.coverage.unpricedLines, 1);
  assert.equal(q.totals.totalMinor, null);
  assert.equal(paintLiters({ areaM2: 40, coats: 2, coverageM2PerLiter: 10 }), 8);
  assert.throws(() => purchaseQuantity(1, { coveragePerPack: 0 }));
  assert.throws(() => paintLiters({ areaM2: 40, coats: 2, coverageM2PerLiter: 1e-10 }));
  assert.throws(() => purchaseQuantity(Number.MAX_SAFE_INTEGER));
});
test('unknown is never zero, manual zero is valid, foreign money is never converted', () => {
  const project = fixture();
  assert.equal(createProjectQuote(project).totals.totalMinor, null);
  project.estimateSettings = {
    currency: 'JPY',
    rates: [rate('furniture:desk', 0, 'item', 'JPY'), rate('floor:wood', 100, 'm2', 'USD')],
  } as EstimateSettings;
  const q = createProjectQuote(project);
  assert.equal(q.rows[1].amountMinor, 0);
  assert.equal(q.rows[0].reason, 'currency_mismatch');
  assert.equal(q.totals.totalMinor, null);
  (project.furniture[0] as OwnedFurniture).owned = true;
  assert.equal(createProjectQuote(project).rows[1].status, 'owned');
  project.furniture[0].estimatePrice = Number.NaN;
  project.estimateSettings = {} as EstimateSettings;
  assert.doesNotThrow(() => createProjectQuote(project));
});
test('regional offers require rights, exact variant, availability, currency and freshness', () => {
  const item: CatalogItem = { ...catalog[0]!, h: 500, fidelity: 'manufacturer' };
  const project = {
    rooms: {},
    furniture: [
      {
        ...item,
        id: 'bed',
        catalogItemId: item.id,
        catalogVersion: item.version,
        cx: 0,
        cy: 0,
      } as Furniture,
    ],
    estimateSettings: { currency: 'USD', market: 'US' },
  } as Project;
  const offer = {
    id: 'seller:bed-us',
    rightsId: rights.id,
    catalogItemId: item.id,
    catalogVersion: item.version,
    seller: 'Fixture seller',
    market: 'US',
    money: { amountMinor: 12345, currency: 'USD' },
    unit: 'item',
    availability: 'in_stock',
    taxBasis: 'included',
    sourceUrl: 'https://example.invalid/bed',
    observedAt: '2026-12-05T00:00:00Z',
    expiresAt: '2026-12-07T00:00:00Z',
  };
  const read = (offers = [offer], extra = {}) =>
    createProjectQuote(project, {
      catalog: [item],
      offers,
      offerRights: { [rights.id]: rights },
      asOf,
      ...extra,
    });
  assert.equal(read().totals.totalMinor, 12345);
  assert.equal(read(undefined, { offerRights: {} }).totals.totalMinor, null);
  for (const patch of [
    { market: 'DE' },
    { availability: 'out_of_stock' },
    { money: { amountMinor: 12345, currency: 'EUR' } },
    { expiresAt: '2026-12-06T00:00:00Z' },
  ])
    assert.equal(read([{ ...offer, ...patch }]).totals.totalMinor, null);
  project.furniture[0].w++;
  assert.equal(read().rows[0].reason, 'customized_variant');
});
test('quotes share the validated command boundary, snapshot final batch, deduplicate and undo', async () => {
  let project = fixture(),
    revision = 0,
    previous!: Project;
  const api = createEditorApi({
    getState: () => project,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    transact: ((next: Project): boolean => {
      previous = project;
      project = next;
      revision++;
      return true;
    }) as EditorApiOptions['transact'],
    undo: () => {
      project = previous;
      revision++;
    },
  } as EditorApiOptions);
  const before = JSON.stringify(project);
  assert.equal(api.get_estimate().projectRevision, 0);
  assert.equal(JSON.stringify(project), before);
  const input = {
    requestId: 'quote-1',
    expectedRevision: 0,
    operations: [
      { type: 'saveQuote', id: 'quote:one', label: 'First quote' },
      {
        type: 'setEstimateSettings',
        settings: {
          rates: [
            rate('floor:wood', 1000, 'pack', 'USD', { coveragePerPack: 2.2 }),
            rate('furniture:desk', 5000),
          ],
        },
      },
    ],
  } satisfies BatchInput;
  const result = await api.apply_batch(input);
  assert.deepEqual(await api.apply_batch(input), result);
  assert.equal(project.quoteSnapshots!.length, 1);
  const snapshot = structuredClone(project.quoteSnapshots![0]);
  assert.equal(snapshot.quote.totals.totalMinor, 25000);
  assert.equal(snapshot.quote.projectRevision, null);
  assert.equal(snapshot.baseRevision, 0);
  assert.equal(snapshot.requestId, 'quote-1');
  await api.apply_batch({
    requestId: 'new-price',
    expectedRevision: 1,
    operations: [{ type: 'setEstimateSettings', settings: { rates: [] } }],
  });
  assert.deepEqual(project.quoteSnapshots![0], snapshot);
  assert.equal(api.get_estimate().totals.totalMinor, null);
  await api.undo_agent_batch({ expectedRevision: 2 });
  assert.equal(api.get_estimate().totals.totalMinor, 25000);
  assert.throws(
    () =>
      prepareBatch(
        {
          ...input,
          operations: [...input.operations, { type: 'saveQuote', id: 'q2', label: 'Second' }],
        },
        fixture(),
        catalog,
        MATS,
      ),
    /at most one/,
  );
  assert.equal((api.get_catalog_item({ id: 'builtin:1:0' }).rights as typeof rights).id, rights.id);
});
test('legacy prices stay TWD and comparisons use one current pricing context', () => {
  const a = fixture();
  a.furniture[0].estimatePrice = 250;
  assert.equal(createProjectQuote(a, { currency: 'TWD' }).rows[1].amountMinor, 25000);
  assert.equal(createProjectQuote(a, { currency: 'USD' }).rows[1].reason, 'currency_mismatch');
  const b = structuredClone(a);
  b.estimateSettings = {
    rates: [rate('floor:wood', 100, 'm2'), rate('furniture:desk', 200)],
  } as EstimateSettings;
  a.estimateSettings = { currency: 'EUR' } as EstimateSettings;
  assert.equal(compareDesigns(a, b).delta, 0);
  const csv = serializeCsv(createProjectQuote(b).rows, 'USD');
  assert.match(csv, /User-entered price/);
  assert.match(serializeCsv([{ name: '=HYPERLINK("bad")' }]), /'=HYPERLINK/);
});

test('oversized quotes, incomplete settings writes and non-web sources cannot poison a project', () => {
  const project = fixture();
  const input = {
    requestId: 'huge',
    expectedRevision: 0,
    operations: [
      {
        type: 'setEstimateSettings',
        settings: { rates: [rate('floor:wood', Number.MAX_SAFE_INTEGER, 'm2')] },
      },
    ],
  } satisfies BatchInput;
  assert.throws(() => prepareBatch(input, project, catalog, MATS), /precision/);
  assert.equal(project.estimateSettings, undefined);
  assert.throws(() =>
    prepareBatch(
      {
        ...input,
        operations: [{ type: 'setEstimateSettings', settings: { currency: 'EUR' } as never }],
      },
      project,
      catalog,
      MATS,
    ),
  );
  assert.throws(() =>
    estimateSettingsSchema.parse({
      rates: [
        rate('floor:wood', 100, 'm2', 'USD', {
          source: { kind: 'manual', label: 'Bad URL', referenceUrl: 'javascript:alert(1)' },
        }),
      ],
    }),
  );
});
test('pinned ISO minor units and decimal strings survive browser formatting differences', async () => {
  const { currencyDigits, minorToDecimal, localizedPriceToMinor } =
    await import('../src/catalog/contracts.ts');
  assert.equal(currencyDigits('IQD'), 3);
  assert.equal(currencyDigits('IRR'), 2);
  assert.equal(majorToMinor('1.234', 'IQD'), 1234);
  assert.equal(minorToDecimal(1234, 'IQD'), '1.234');
  assert.equal(minorToDecimal(10, 'USD'), '0.10');
  assert.equal(localizedPriceToMinor('39,99', 'EUR', 'de'), 3999);
  assert.throws(() => localizedPriceToMinor('1,234.56', 'USD', 'en'));
  assert.equal(
    createProjectQuote({
      rooms: {},
      furniture: [{ id: 'old', type: 'chair', estimatePrice: 250 }],
    } as Project).currency,
    'TWD',
  );
});
