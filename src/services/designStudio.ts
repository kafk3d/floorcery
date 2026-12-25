import { MATS } from '../data/catalog.ts';
import { createProjectQuote } from '../estimates/quoteEngine.ts';
import { minorToMajor, minorToDecimal } from '../catalog/contracts.ts';
import { projectQuoteSettings } from '../estimates/quoteEngine.ts';
import { catalog } from './catalogIndex.ts';
import type { Project } from '../types/project.ts';
import type { ProjectQuote } from '../estimates/quoteEngine.ts';

export type DesignComparison = {
  roomsA: number;
  roomsB: number;
  furnitureA: number;
  furnitureB: number;
  areaA: number;
  areaB: number;
  totalA: ProjectQuote['totals']['totalMinor'];
  totalB: ProjectQuote['totals']['totalMinor'];
  delta: number | null;
};
export type CsvRow = {
  currency?: string;
  category?: string;
  name?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: string | number | null;
  unitPriceMinor?: number | null;
  total?: string | number | null;
  amountMinor?: number | null;
  status?: string;
  source?: { label?: string; referenceUrl?: string | null; observedAt?: string } | null;
  reason?: string | null;
};
export { polygonArea } from '../estimates/quoteEngine.ts';
export const FINISHES = Object.freeze(
  Object.fromEntries(
    Object.entries(MATS)
      .filter(([, material]) => !material.product)
      .map(([id, material]) => [
        id,
        { ...material, label: material.name, i18nKey: `ui.materials.floor.${id}` },
      ]),
  ),
);
export function plainSnapshot<T>(source: T): T {
  return JSON.parse(JSON.stringify(source));
}
export function calculateEstimate(
  project: Project,
  options: Parameters<typeof createProjectQuote>[1] = {},
): ProjectQuote {
  return createProjectQuote(project, { catalog, ...options });
}
export function compareDesigns(a: Project, b: Project): DesignComparison {
  const context = projectQuoteSettings(b);
  const rates = new Map(
    [...(a.estimateSettings?.rates || []), ...context.rates].map(
      (rate) => [rate.targetId, rate] as const,
    ),
  );
  const settings = { ...context, rates: [...rates.values()] };
  const x = calculateEstimate({ ...a, estimateSettings: settings }),
    y = calculateEstimate({ ...b, estimateSettings: settings });
  return {
    roomsA: Object.keys(a.rooms || {}).length,
    roomsB: Object.keys(b.rooms || {}).length,
    furnitureA: a.furniture?.length || 0,
    furnitureB: b.furniture?.length || 0,
    areaA: x.area,
    areaB: y.area,
    totalA: x.total,
    totalB: y.total,
    delta:
      x.totals.totalMinor === null || y.totals.totalMinor === null
        ? null
        : minorToMajor(y.totals.totalMinor - x.totals.totalMinor, y.currency),
  };
}
export function serializeCsv(rows: CsvRow[], currency = rows[0]?.currency || 'USD'): string {
  const values: unknown[][] = [
    [
      'Category',
      'Item',
      'Quantity',
      'Unit',
      `Unit price (${currency})`,
      `Amount (${currency})`,
      'Status',
      'Source',
      'Reference',
      'Observed at',
      'Reason',
    ],
    ...rows.map((r) => [
      r.category,
      r.name,
      r.quantity,
      r.unit,
      r.unitPriceMinor != null ? minorToDecimal(r.unitPriceMinor, currency) : r.unitPrice,
      r.amountMinor != null ? minorToDecimal(r.amountMinor, currency) : r.total,
      r.status,
      r.source?.label,
      r.source?.referenceUrl,
      r.source?.observedAt,
      r.reason,
    ]),
  ];
  return (
    '\uFEFF' +
    values
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(
                typeof v === 'string' && /^[=+@\t\r-]/.test(v) ? `'${v}` : (v ?? ''),
              ).replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n')
  );
}
export function safeTitle(value: unknown): string {
  return String(value || 'Design')
    .replace(/[<>\\/:"|?*\x00-\x1f]/g, '_')
    .slice(0, 60);
}
