import {
  estimateSettingsSchema,
  offerSchema,
  minorToMajor,
  canUseAsset,
} from '../catalog/contracts.ts';
import type { z } from 'zod';
import type { rateSchema } from '../catalog/contracts.ts';
import { renovationScope } from './renovationScope.ts';
import type { RenovationRoom, RenovationScope } from './renovationScope.ts';
import { isServicePoint, serviceGroup } from '../furniture/models/serviceTypes.ts';
import type { ServiceGroup } from '../furniture/models/serviceTypes.ts';
import { isStair, stairSpec } from '../furniture/models/stairSpec.ts';
import { allFurniture, levelProjects, levelVoids } from '../architecture/core/levels.ts';
import { overlapArea } from '../architecture/core/polygonClip.ts';
import { flooringProduct, flooringWaste } from '../catalog/flooring.ts';
import type { EstimateSettings, Furniture, Project, Room } from '../types/project.ts';
import type { CatalogItem } from '../types/catalog.ts';
import type { PhaseChanges } from '../architecture/core/phases.ts';

type EstimateInput = z.input<typeof estimateSettingsSchema>;
type RateInput = z.infer<typeof rateSchema>;
type OfferSource = {
  kind: 'offer';
  label: string;
  referenceUrl: string;
  observedAt: string;
  offerId: string;
  taxBasis: string;
  expiresAt: string;
};
export type QuoteRateSource = RateInput['source'] | OfferSource;
export type QuoteRate = Pick<RateInput, 'money' | 'unit' | 'coveragePerPack'> & {
  source: QuoteRateSource;
};
type PointLine = {
  item: Partial<CatalogItem>;
  group: ServiceGroup;
  type: string;
  count: number;
  ids: string[];
  legacy: string;
};
export type PurchaseQuantity = {
  netQuantity: number;
  requiredQuantity: number;
  purchaseQuantity: number;
  coverageQuantity: number;
  purchaseUnit: string;
};
export type ProjectQuoteRow = {
  id: string;
  name: string;
  category: string;
  netQuantity: number;
  quantityUnit: 'm2' | 'm' | 'item';
  scopeKey?: string;
  waste?: boolean;
  paintLiters?: number;
  drywallSheets?: number;
  studs?: number;
  materialId?: string;
  productId?: string;
  packCoverageM2?: number;
  piecesPerPack?: number;
  patternWaste?: number;
  roomIds?: string[];
  levelIds?: string[];
  levelId?: string;
  instanceId?: string;
  instanceIds?: string[];
  catalogItemId?: string | null;
  catalogVersion?: number | null;
  owned?: boolean;
  object?: Furniture;
  rateTargets?: string[];
  stepTargets?: string[];
  stairSteps?: number;
  serviceType?: string;
  labelKey?: ServiceGroup['labelKey'];
  labelParts?: ServiceGroup['parts'];
  status?: 'owned' | 'priced' | 'unpriced';
  source?: QuoteRateSource | null;
  unitPriceMinor?: number | null;
  amountMinor?: number | null;
  reason?: string | null;
  packs?: number;
  wasteRate?: number;
  currency?: string;
  requiredQuantity?: number;
  purchaseQuantity?: number;
  coverageQuantity?: number;
  purchaseUnit?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number | null;
  total?: number | null;
};
type FloorRow = ProjectQuoteRow & { roomIds: string[] };
export type MergedRenovationScope = Omit<RenovationScope, 'rooms'> & {
  rooms: (RenovationRoom & { levelId?: string })[];
};
type RenovationPhases = NonNullable<RenovationScope['phases']>;
export type QuoteOptions = EstimateInput & {
  catalog?: CatalogItem[];
  offers?: unknown[];
  offerRights?: Record<string, unknown>;
  asOf?: string;
  revision?: number | null;
  levelId?: string | null;
};
export type ProjectQuote = {
  schemaVersion: 1;
  asOf: string;
  projectRevision: number | null;
  currency: string;
  market: string | null;
  scope: 'modeled-products-flooring-and-renovation' | 'modeled-products-and-flooring';
  rows: ProjectQuoteRow[];
  area: number;
  settings: EstimateSettings;
  totals: {
    knownSubtotalMinor: number;
    contingencyMinor: number;
    knownTotalMinor: number;
    totalMinor: number | null;
  };
  coverage: {
    totalLines: number;
    pricedLines: number;
    ownedLines: number;
    unpricedLines: number;
    complete: boolean;
  };
  subtotal: number;
  contingency: number;
  total: number | null;
  exclusions: string[];
  assumptions: string;
  renovation?: {
    rooms: MergedRenovationScope['rooms'];
    totals: RenovationScope['totals'];
    demolition: RenovationScope['demolition'];
    phases: RenovationPhases | null;
    paint: { coats: number; coverageM2PerLiter: number; wallLiters: number };
  };
};

const scale = 1000000n;
function micro(value: number): bigint {
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 1e6)))
    throw new Error('Quantity is outside supported precision.');
  return BigInt(Math.round(value * 1e6));
}
function safe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < 0n)
    throw new Error('Quote amount exceeds supported precision.');
  return Number(value);
}
const ceilDiv = (a: bigint, b: bigint): bigint => (a + b - 1n) / b;
export function polygonArea(points: [number, number][] = []): number {
  if (points.length < 3) return 0;
  return (
    Math.abs(
      points.reduce((sum, a, i) => {
        const b = points[(i + 1) % points.length];
        return sum + a[0] * b[1] - b[0] * a[1];
      }, 0),
    ) / 2000000
  );
}
export function purchaseQuantity(
  netQuantity: number,
  {
    wasteRate = 0,
    coveragePerPack,
    unit = 'm2',
  }: { wasteRate?: number; coveragePerPack?: number; unit?: string } = {},
): PurchaseQuantity {
  const net = micro(netQuantity),
    required = ceilDiv(net * (scale + micro(wasteRate)), scale);
  if (coveragePerPack !== undefined) {
    const coverage = micro(coveragePerPack);
    if (coverage <= 0n) throw new Error('Pack coverage must be positive.');
    const packs = ceilDiv(required, coverage);
    return {
      netQuantity: safe(net) / 1e6,
      requiredQuantity: safe(required) / 1e6,
      purchaseQuantity: safe(packs),
      coverageQuantity: safe(packs * coverage) / 1e6,
      purchaseUnit: 'pack',
    };
  }
  return {
    netQuantity: safe(net) / 1e6,
    requiredQuantity: safe(required) / 1e6,
    purchaseQuantity: safe(required) / 1e6,
    coverageQuantity: safe(required) / 1e6,
    purchaseUnit: unit,
  };
}
export function paintLiters({
  areaM2,
  coats,
  coverageM2PerLiter,
}: {
  areaM2: number;
  coats: number;
  coverageM2PerLiter: number;
}): number {
  if (!Number.isInteger(coats) || coats < 1 || !(coverageM2PerLiter > 0))
    throw new Error('Paint requires positive coverage and a whole number of coats.');
  const coverage = micro(coverageM2PerLiter);
  if (coverage === 0n) throw new Error('Paint coverage is below supported precision.');
  return safe(ceilDiv(micro(areaM2) * BigInt(coats) * scale, coverage)) / 1e6;
}
function sameVariant(f: Furniture | undefined, item: Partial<CatalogItem> | undefined): boolean {
  return (
    !!f &&
    !!item &&
    item.fidelity === 'manufacturer' &&
    f.catalogVersion === item.version &&
    Math.abs(f.w - item.w!) < 0.001 &&
    Math.abs(f.d - item.d!) < 0.001 &&
    (!item.h || Math.abs((f.h as number) - item.h) < 0.001) &&
    (!item.color || f.color === item.color)
  );
}
export function projectQuoteSettings(
  project: Pick<Project, 'estimateSettings' | 'furniture' | 'architecture'>,
  overrides: EstimateInput = {},
): EstimateSettings {
  const legacyCurrency =
    !project.estimateSettings &&
    allFurniture(project as Project).some(
      (item: Furniture) => Number.isFinite(item.estimatePrice) && item.estimatePrice! >= 0,
    )
      ? { currency: 'TWD' }
      : {};
  return estimateSettingsSchema.parse({
    ...legacyCurrency,
    ...project.estimateSettings,
    ...overrides,
  });
}
const round3 = (value: number): number => Math.round(value * 1000) / 1000;
function addNumbers(
  target: Record<string, number>,
  source: Record<string, unknown> | null | undefined,
): Record<string, number> {
  for (const [key, value] of Object.entries(source || {}))
    if (typeof value === 'number') target[key] = round3((target[key] || 0) + value);
  return target;
}
export function mergeRenovationScopes(
  entries: { id: string; scope: RenovationScope }[],
): MergedRenovationScope {
  if (entries.length === 1) return entries[0].scope;
  const phased = entries.filter(({ scope }) => scope.phases);
  return {
    settings: entries[0].scope.settings,
    rooms: entries.flatMap(({ id, scope }) =>
      scope.rooms.map((room) => ({ ...room, levelId: id })),
    ),
    totals: entries.reduce<Record<string, number>>(
      (sum, { scope }) => addNumbers(sum, scope.totals),
      {},
    ) as RenovationScope['totals'],
    demolition: entries.reduce<Record<string, number>>(
      (sum, { scope }) => addNumbers(sum, scope.demolition),
      {},
    ) as RenovationScope['demolition'],
    phases: phased.length
      ? (phased.reduce<Record<string, number>>((sum, { scope }) => addNumbers(sum, scope.phases), {
          baseline: phased[0].scope.phases!.baseline,
        } as unknown as Record<string, number>) as unknown as RenovationPhases)
      : null,
    assumptions: entries[0].scope.assumptions,
  };
}
export function createProjectQuote(
  project: Project,
  {
    catalog = [],
    offers = [],
    offerRights = {},
    asOf = new Date().toISOString(),
    revision = null,
    levelId = null,
    ...overrides
  }: QuoteOptions = {},
): ProjectQuote {
  const settings = projectQuoteSettings(project, overrides);
  if (!Number.isFinite(Date.parse(asOf))) throw new Error('A valid quote timestamp is required.');
  const stacked = levelProjects(project),
    multiple = stacked.length > 1,
    levels = stacked.filter((floor) => !levelId || floor.id === levelId);
  if (levelId && !levels.length) throw new Error(`Unknown level: ${levelId}`);
  const rows: ProjectQuoteRow[] = [],
    floors = new Map<string, FloorRow>();
  for (const floor of levels) {
    const voids = multiple ? levelVoids(project, floor.id) : [];
    for (const room of floor.project.architecture?.rooms || []) {
      if (room.counted === false) continue;
      const material = floor.project.rooms?.[room.id]?.mat || room.mat || 'tile800',
        product = flooringProduct(material);
      if (!floors.has(material))
        floors.set(material, {
          id: `floor:${material}`,
          name: product?.name || material,
          category: 'Flooring',
          materialId: material,
          ...(product
            ? {
                productId: product.id,
                packCoverageM2: product.packM2,
                piecesPerPack: product.piecesPerPack,
                patternWaste: 0,
              }
            : {}),
          roomIds: [],
          ...(multiple ? { levelIds: [] } : {}),
          netQuantity: 0,
          quantityUnit: 'm2',
        });
      const row = floors.get(material)!;
      const open = voids.reduce((sum, value) => sum + overlapArea(room.poly, value.poly), 0);
      row.netQuantity += Math.max(0, polygonArea(room.poly) - open / 1e6);
      row.roomIds.push(room.id);
      if (product)
        row.patternWaste = Math.max(
          row.patternWaste!,
          flooringWaste(floor.project.rooms?.[room.id]?.layout),
        );
      if (multiple && !row.levelIds!.includes(floor.id)) row.levelIds!.push(floor.id);
    }
  }
  rows.push(...floors.values());
  let scope: MergedRenovationScope | null = null;
  if (settings.renovation) {
    const scopeSettings = {
      ...(settings.paintCoats ? { paintCoats: settings.paintCoats } : {}),
      ...(settings.paintCoverageM2PerLiter
        ? { paintCoverageM2PerLiter: settings.paintCoverageM2PerLiter }
        : {}),
      ...(settings.wetWallTileHeight ? { wetWallTileHeight: settings.wetWallTileHeight } : {}),
    };
    scope = mergeRenovationScopes(
      levels.map((floor) => ({
        id: floor.id,
        scope: renovationScope(floor.project, scopeSettings),
      })),
    );
    const liters = (areaM2: number) =>
      paintLiters({
        areaM2,
        coats: scope!.settings.paintCoats,
        coverageM2PerLiter: scope!.settings.paintCoverageM2PerLiter,
      });
    for (const [key, name, category, quantity, unit, waste] of [
      ['wall-paint', 'Wall painting', 'Painting', scope.totals.wallPaintM2, 'm2', false],
      ['ceiling-paint', 'Ceiling painting', 'Painting', scope.totals.ceilingPaintM2, 'm2', false],
      ['wall-tiles', 'Wall tiling', 'Tiling', scope.totals.wallTileM2, 'm2', true],
      ['skirting', 'Skirting boards', 'Carpentry', scope.totals.skirtingM, 'm', true],
      ['demolition', 'Wall demolition', 'Demolition', scope.demolition.areaM2, 'm2', false],
      [
        'partitions',
        'New partition walls',
        'Construction',
        scope.phases?.newAreaM2 || 0,
        'm2',
        false,
      ],
    ] as [string, string, string, number, 'm2' | 'm', boolean][])
      if (quantity > 0)
        rows.push({
          id: `renovation:${key}`,
          name,
          category,
          scopeKey: key,
          netQuantity: quantity,
          quantityUnit: unit,
          waste,
          ...(category === 'Painting' ? { paintLiters: liters(quantity) } : {}),
          ...(key === 'partitions'
            ? { drywallSheets: scope.phases!.drywallSheets, studs: scope.phases!.studs }
            : {}),
        });
  }
  const points = new Map<string, PointLine>();
  for (const { f, level } of levels.flatMap((floor) =>
    floor.project.furniture.map((f): { f: Furniture; level: string } => ({
      f,
      level: floor.id,
    })),
  )) {
    if (isServicePoint(f)) {
      const item: Partial<CatalogItem> =
        catalog.find((value) => value.id === f.catalogItemId) ||
        catalog.find((value) => value.type === f.type) ||
        {};
      const group = serviceGroup(f);
      const line = points.get(group.key) || {
        item,
        group,
        type: f.type,
        count: 0,
        ids: [],
        legacy: `services:${item.assetId?.split(':').at(-1) || f.type}`,
      };
      line.count++;
      line.ids.push(f.id);
      points.set(group.key, line);
      continue;
    }
    const stair = isStair(f) ? stairSpec(f) : null;
    rows.push({
      id: `furniture:${f.id}`,
      name: f.name || f.type,
      category: stair ? 'Stairs' : 'Furniture',
      ...(stair
        ? {
            rateTargets: [`stairs:${f.type}`],
            stepTargets: [`stairs:${f.type}:step`, 'stairs:step'],
            stairSteps: stair.steps,
          }
        : {}),
      instanceId: f.id,
      ...(multiple ? { levelId: level } : {}),
      catalogItemId: f.catalogItemId || null,
      catalogVersion: f.catalogVersion || null,
      netQuantity: 1,
      quantityUnit: 'item',
      owned: f.owned === true,
      object: f,
    });
  }
  for (const [key, { item, group, type, count, ids, legacy }] of points)
    rows.push({
      id: key,
      name: group.name,
      category: 'Services',
      serviceType: type,
      instanceIds: ids,
      catalogItemId: item.id || null,
      labelKey: group.labelKey,
      labelParts: group.parts,
      rateTargets: [...new Set([legacy, `services:${type}`])].filter((target) => target !== key),
      netQuantity: count,
      quantityUnit: 'item',
    });
  const parsedOffers = offers.map((offer) => offerSchema.parse(offer));
  for (const row of rows) {
    let rate: QuoteRate | undefined = [row.id, ...(row.rateTargets || []), row.catalogItemId]
      .map((target) => settings.rates.find((rate) => rate.targetId === target))
      .find(Boolean);
    if (
      !rate &&
      Number.isFinite(row.object?.estimatePrice) &&
      row.object!.estimatePrice! >= 0 &&
      Number.isSafeInteger(Math.round(row.object!.estimatePrice! * 100))
    )
      rate = {
        money: { amountMinor: Math.round(row.object!.estimatePrice! * 100), currency: 'TWD' },
        unit: 'item',
        source: { kind: 'legacy', label: 'Legacy user-entered price in TWD' },
      };
    let perStepQuantity: number | null | undefined = null;
    if (!rate && row.stepTargets) {
      const perStep = row.stepTargets
        .map((target) => settings.rates.find((value) => value.targetId === target))
        .find(Boolean);
      if (perStep) {
        rate = perStep;
        perStepQuantity = row.stairSteps;
      }
    }
    const item = catalog.find((item) => item.id === row.catalogItemId);
    const candidates = parsedOffers.filter(
      (offer) =>
        offer.catalogItemId === row.catalogItemId && offer.catalogVersion === row.catalogVersion,
    );
    let reason = 'missing_price';
    if (!rate && candidates.length) {
      if (!settings.market) reason = 'missing_market';
      else if (!sameVariant(row.object, item)) reason = 'customized_variant';
      else {
        const valid = candidates.filter(
          (offer) =>
            canUseAsset(offerRights[offer.rightsId], 'mcpUse', { market: settings.market, asOf }) &&
            canUseAsset(offerRights[offer.rightsId], 'hostedDisplay', {
              market: settings.market,
              asOf,
            }) &&
            offer.market === settings.market &&
            offer.money.currency === settings.currency &&
            offer.availability === 'in_stock' &&
            Date.parse(offer.observedAt) <= Date.parse(asOf) &&
            Date.parse(offer.expiresAt) > Date.parse(asOf),
        );
        const offer = valid.sort(
          (a, b) => a.money.amountMinor - b.money.amountMinor || a.id.localeCompare(b.id),
        )[0];
        if (offer)
          rate = {
            money: offer.money,
            unit: offer.unit,
            source: {
              kind: 'offer',
              label: offer.seller,
              referenceUrl: offer.sourceUrl,
              observedAt: offer.observedAt,
              offerId: offer.id,
              taxBasis: offer.taxBasis,
              expiresAt: offer.expiresAt,
            },
          };
        else reason = 'no_current_offer';
      }
    }
    if (rate && rate.money.currency !== settings.currency) reason = 'currency_mismatch';
    if (
      rate &&
      ((row.quantityUnit === 'item' && rate.unit !== 'item') ||
        (row.quantityUnit === 'm2' && !['m2', 'pack'].includes(rate.unit)) ||
        (row.quantityUnit === 'm' && !['m', 'pack'].includes(rate.unit)))
    )
      reason = 'unit_mismatch';
    const priced = !!rate && !['currency_mismatch', 'unit_mismatch'].includes(reason);
    Object.assign(
      row,
      row.quantityUnit !== 'item'
        ? purchaseQuantity(row.netQuantity, {
            wasteRate:
              row.waste === false ? 0 : Math.max(settings.floorWasteRate, row.patternWaste || 0),
            coveragePerPack:
              priced && rate!.unit === 'pack'
                ? (rate!.coveragePerPack ?? row.packCoverageM2)
                : undefined,
            unit: row.quantityUnit,
          })
        : {
            requiredQuantity: perStepQuantity ?? row.netQuantity,
            purchaseQuantity: perStepQuantity ?? row.netQuantity,
            coverageQuantity: perStepQuantity ?? row.netQuantity,
            purchaseUnit: 'item',
          },
    );
    row.status = row.owned ? 'owned' : priced ? 'priced' : 'unpriced';
    row.source = rate?.source || null;
    row.unitPriceMinor = priced ? rate!.money.amountMinor : null;
    row.amountMinor = row.owned
      ? 0
      : priced
        ? safe(
            (BigInt(rate!.money.amountMinor) * micro(row.purchaseQuantity!) + scale / 2n) / scale,
          )
        : null;
    row.reason = row.status === 'unpriced' ? reason : null;
    if (row.packCoverageM2) {
      const { purchaseQuantity: packs } = purchaseQuantity(row.netQuantity, {
        wasteRate: Math.max(settings.floorWasteRate, row.patternWaste || 0),
        coveragePerPack: row.packCoverageM2,
      });
      row.packs = packs;
      row.wasteRate = Math.max(settings.floorWasteRate, row.patternWaste || 0);
    }
    row.currency = settings.currency;
    row.quantity = row.purchaseQuantity;
    row.unit = row.purchaseUnit;
    row.unitPrice =
      row.unitPriceMinor === null ? null : minorToMajor(row.unitPriceMinor, settings.currency);
    row.total = row.amountMinor === null ? null : minorToMajor(row.amountMinor, settings.currency);
    delete row.object;
    delete row.patternWaste;
    delete row.waste;
    delete row.stepTargets;
    delete row.stairSteps;
  }
  const knownSubtotalMinor = safe(
    rows.reduce((sum, row) => sum + BigInt(row.amountMinor || 0), 0n),
  );
  const contingencyMinor = safe(
    (BigInt(knownSubtotalMinor) * micro(settings.contingencyRate) + scale / 2n) / scale,
  );
  const knownTotalMinor = safe(BigInt(knownSubtotalMinor) + BigInt(contingencyMinor));
  const unpricedCount = rows.filter((row) => row.status === 'unpriced').length;
  return {
    schemaVersion: 1,
    asOf,
    projectRevision: revision,
    currency: settings.currency,
    market: settings.market,
    scope: scope ? 'modeled-products-flooring-and-renovation' : 'modeled-products-and-flooring',
    rows,
    area: [...floors.values()].reduce((sum, row) => sum + row.netQuantity, 0),
    settings,
    totals: {
      knownSubtotalMinor,
      contingencyMinor,
      knownTotalMinor,
      totalMinor: unpricedCount ? null : knownTotalMinor,
    },
    coverage: {
      totalLines: rows.length,
      pricedLines: rows.filter((row) => row.status === 'priced').length,
      ownedLines: rows.filter((row) => row.status === 'owned').length,
      unpricedLines: unpricedCount,
      complete: unpricedCount === 0,
    },
    subtotal: minorToMajor(knownSubtotalMinor, settings.currency),
    contingency: minorToMajor(contingencyMinor, settings.currency),
    total: unpricedCount ? null : minorToMajor(knownTotalMinor, settings.currency),
    exclusions: ['labor', 'delivery', 'tax_adjustments', 'unmodeled_work'],
    assumptions:
      'Prices retain their original currency. Unpriced items are excluded from the known subtotal. Labor, delivery, tax adjustments and unmodeled work are excluded.' +
      (scope ? ` ${scope.assumptions}` : ''),
    ...(scope
      ? {
          renovation: {
            rooms: scope.rooms,
            totals: scope.totals,
            demolition: scope.demolition,
            phases: scope.phases,
            paint: {
              coats: scope.settings.paintCoats,
              coverageM2PerLiter: scope.settings.paintCoverageM2PerLiter,
              wallLiters: scope.totals.wallPaintM2
                ? paintLiters({
                    areaM2: scope.totals.wallPaintM2,
                    coats: scope.settings.paintCoats,
                    coverageM2PerLiter: scope.settings.paintCoverageM2PerLiter,
                  })
                : 0,
            },
          },
        }
      : {}),
  };
}
