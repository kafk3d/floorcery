import { z } from 'zod';
import { currencySchema, formatMoney, minorToDecimal } from '../catalog/contracts.ts';
import type { Translate } from '../types/editor.ts';
import { billCategoryOrder } from './contractorBill.ts';
import type { BillCategory, BillLine } from './contractorBill.ts';
import { bidSum } from './bids.ts';
import type { Bid, BidLine } from './bids.ts';
import { toCsv } from '../export/csv.ts';

export const outlierRatio = 1.4;
export const gapStatuses = new Set(['excluded', 'question', 'missing']);
export const compareBidsSchema = z
  .object({
    fillGaps: z
      .boolean()
      .default(true)
      .describe(
        'Estimate each gap (excluded, unclear or missing line) from the median of the other quotes that priced it. Estimates are labelled and never replace a real price.',
      ),
    currency: currencySchema
      .optional()
      .describe(
        'Currency to compare in. Quotes in other currencies are listed but not compared, and nothing is converted. Defaults to the project currency when a quote uses it, otherwise the most common quote currency.',
      ),
  })
  .strict();
export type CompareStatus = BidLine['status'] | 'included-elsewhere' | 'missing';
export type CompareCell = {
  bidId: string;
  status: CompareStatus;
  amountMinor: number | null;
  note: string;
  coveredBy: string | null;
  quantityChange: { was: number; now: number } | null;
  comparable: boolean;
  lowest: boolean;
  outlier: 'high' | 'low' | null;
  estimateMinor: number | null;
  gap?: boolean;
};
type PricedCell = CompareCell & { amountMinor: number };
export type CompareRowInput = {
  ref: string;
  category: BillCategory | 'removed';
  categoryLabel?: string;
  item: string;
  rooms: string;
  quantity: number | null;
  unit: string | null;
  unitLabel: string;
  inBill: boolean;
};
export type CompareRow = CompareRowInput & {
  cells: CompareCell[];
  medianMinor: number | null;
  pricedCount: number;
  lowestMinor: number | null;
  quoted: boolean;
};
export type CompareTotals = {
  quotedMinor: number;
  linesMinor: number;
  lumpSumsMinor: number;
  extrasMinor: number;
  sumMinor: number;
  differenceMinor: number;
  removedMinor: number;
  estimatedMinor: number;
  unknownGaps: number;
  comparableMinor: number | null;
};
export type BidSummary = {
  id: string;
  contractor: Bid['contractor'];
  currency: string;
  comparable: boolean;
  receivedAt: string;
  validUntil: string | null;
  expired: boolean;
  packageId: string | null;
  oneTotal: boolean;
  counts: Record<string, number>;
  gaps: { ref: string; item: string; status: CompareStatus; estimateMinor: number | null }[];
  planChanged: boolean;
  totals: CompareTotals;
};
export type CompareGroup = { category: string; label: string | null; rows: CompareRow[] };
export type BidQuestionKind =
  | 'missing'
  | 'excluded'
  | 'unclear'
  | 'quantity'
  | 'removed'
  | 'breakdown'
  | 'lump'
  | 'included'
  | 'high'
  | 'low'
  | 'allowance'
  | 'arithmetic'
  | 'extras'
  | 'expired'
  | 'validity';
export type BidQuestion = {
  kind: BidQuestionKind;
  refs: string[];
  items: string[];
  label?: string;
  amountMinor?: number;
  sumMinor?: number;
  totalMinor?: number | null;
  date?: string | null;
};
export type BidComparisonBase = {
  currency: string | null;
  currencies: string[];
  asOf: string;
  fillGaps: boolean;
  ratio: number;
  bids: BidSummary[];
  rows: CompareRow[];
  groups: CompareGroup[];
};
export type BidComparison = BidComparisonBase & { questions: Record<string, BidQuestion[]> };
export type CompareBidsOptions = {
  bill?: BillLine[];
  bids?: Bid[];
  currency?: string | null;
  projectCurrency?: string | null;
  fillGaps?: boolean;
  asOf?: string;
  ratio?: number;
};
const upper = (value: unknown): string => String(value ?? '').toUpperCase();
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}
const today = (): string => new Date().toISOString().slice(0, 10);
function chooseCurrency(bids: Bid[], preferred: string | null): string | null {
  if (preferred && bids.some((bid) => bid.currency === preferred)) return preferred;
  const counts = new Map<string, number>();
  for (const bid of bids) counts.set(bid.currency, (counts.get(bid.currency) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || preferred || null;
}
const changed = (was: number, now: number): boolean =>
  Number.isFinite(was) && Number.isFinite(now) && Math.abs(was - now) > Math.max(0.01, now * 0.02);
export function compareBids({
  bill = [],
  bids = [],
  currency = null,
  projectCurrency = null,
  fillGaps = true,
  asOf = today(),
  ratio = outlierRatio,
}: CompareBidsOptions = {}): BidComparison {
  const compareIn = currency || chooseCurrency(bids, projectCurrency);
  const comparable = (bid: Bid): boolean => bid.currency === compareIn;
  const billRefs = new Set(bill.map((line) => upper(line.ref)));
  const removed = new Map<string, CompareRowInput>();
  for (const bid of bids)
    for (const line of bid.lines)
      if (!billRefs.has(upper(line.ref)) && !removed.has(upper(line.ref)))
        removed.set(upper(line.ref), {
          ref: line.ref,
          category: 'removed',
          item: line.item || line.ref,
          rooms: '',
          quantity: line.quantity ?? null,
          unit: null,
          unitLabel: '',
          inBill: false,
        });
  const rows = [
    ...bill.map((line): CompareRowInput => ({
      ref: line.ref,
      category: line.category,
      categoryLabel: line.categoryLabel,
      item: line.item,
      rooms: line.rooms,
      quantity: line.quantity,
      unit: line.unit,
      unitLabel: line.unitLabel,
      inBill: true,
    })),
    ...removed.values(),
  ] as CompareRow[];
  const lineMaps = new Map(
    bids.map((bid) => [bid.id, new Map(bid.lines.map((line) => [upper(line.ref), line]))]),
  );
  for (const row of rows) {
    row.cells = bids.map((bid): CompareCell => {
      const line = lineMaps.get(bid.id)!.get(upper(row.ref));
      const lump = bid.lumpSums.find((item) =>
        (item.covers || []).some((ref) => upper(ref) === upper(row.ref)),
      );
      const status: CompareStatus = line ? line.status : lump ? 'included-elsewhere' : 'missing';
      return {
        bidId: bid.id,
        status,
        amountMinor:
          status === 'priced' || status === 'allowance' ? (line?.amountMinor ?? null) : null,
        note: line?.note || '',
        coveredBy: status === 'included-elsewhere' ? (lump?.label ?? null) : null,
        quantityChange:
          row.inBill && line && changed(line.quantity!, row.quantity!)
            ? { was: line.quantity!, now: row.quantity! }
            : null,
        comparable: comparable(bid),
        lowest: false,
        outlier: null,
        estimateMinor: null,
      };
    });
    const priced = row.cells.filter(
      (cell): cell is PricedCell => cell.comparable && cell.status === 'priced',
    );
    const amounts = priced.map((cell) => cell.amountMinor);
    row.medianMinor = median(amounts);
    row.pricedCount = priced.length;
    row.lowestMinor = amounts.length > 1 ? Math.min(...amounts) : null;
    const spread = amounts.length > 1 && Math.max(...amounts) !== Math.min(...amounts);
    for (const cell of priced) {
      cell.lowest = spread && cell.amountMinor === row.lowestMinor;
      const reference = median(priced.filter((other) => other !== cell).map((o) => o.amountMinor));
      if ((reference as number) > 0)
        cell.outlier =
          cell.amountMinor > (reference as number) * ratio
            ? 'high'
            : cell.amountMinor * ratio < (reference as number)
              ? 'low'
              : null;
    }
    for (const cell of row.cells) {
      const othersPriced = row.cells.some(
        (other) => other !== cell && (other.status === 'priced' || other.status === 'allowance'),
      );
      cell.gap =
        row.inBill &&
        (cell.status === 'excluded' ||
          cell.status === 'question' ||
          (cell.status === 'missing' && othersPriced));
      if (cell.gap && cell.comparable) cell.estimateMinor = row.medianMinor;
    }
    row.quoted = row.cells.some((cell) => cell.status !== 'missing');
  }
  const summaries = bids.map((bid, index): BidSummary => {
    const cells = rows.map((row) => ({ row, cell: row.cells[index] }));
    const counts = Object.fromEntries(
      ['priced', 'allowance', 'included-elsewhere', 'excluded', 'question'].map(
        (s): [string, number] => [
          s,
          cells.filter(({ row, cell }) => row.inBill && cell.status === s).length,
        ],
      ),
    );
    counts.missing = cells.filter(({ cell }) => cell.gap && cell.status === 'missing').length;
    counts.unquoted = cells.filter(
      ({ row, cell }) => row.inBill && cell.status === 'missing' && !cell.gap,
    ).length;
    const gaps = cells.filter(({ cell }) => cell.gap);
    const removedLines = cells.filter(
      ({ row, cell }) => !row.inBill && ['priced', 'allowance'].includes(cell.status),
    );
    const lumpSumsMinor = bid.lumpSums.reduce((sum, item) => sum + item.amountMinor, 0);
    const extrasMinor = bid.extras.reduce((sum, item) => sum + item.amountMinor, 0);
    const sumMinor = bidSum(bid);
    const removedMinor = removedLines.reduce((sum, { cell }) => sum + (cell.amountMinor || 0), 0);
    const estimatedMinor = gaps.reduce((sum, { cell }) => sum + (cell.estimateMinor || 0), 0);
    const unknownGaps = gaps.filter(({ cell }) => cell.estimateMinor === null).length;
    const isComparable = comparable(bid);
    return {
      id: bid.id,
      contractor: bid.contractor,
      currency: bid.currency,
      comparable: isComparable,
      receivedAt: bid.receivedAt,
      validUntil: bid.validUntil || null,
      expired: !!bid.validUntil && bid.validUntil < asOf,
      packageId: bid.packageId || null,
      oneTotal:
        bid.lumpSums.length === 1 &&
        !bid.extras.length &&
        !bid.lines.some((line) => ['priced', 'allowance'].includes(line.status)),
      counts,
      gaps: gaps.map(({ row, cell }) => ({
        ref: row.ref,
        item: row.item,
        status: cell.status,
        estimateMinor: cell.estimateMinor,
      })),
      planChanged: cells.some(({ cell }) => cell.quantityChange) || removedLines.length > 0,
      totals: {
        quotedMinor: bid.totalMinor,
        linesMinor: sumMinor - lumpSumsMinor - extrasMinor,
        lumpSumsMinor,
        extrasMinor,
        sumMinor,
        differenceMinor: bid.totalMinor - sumMinor,
        removedMinor,
        estimatedMinor: fillGaps ? estimatedMinor : 0,
        unknownGaps: fillGaps ? unknownGaps : gaps.length,
        comparableMinor: isComparable
          ? bid.totalMinor - removedMinor + (fillGaps ? estimatedMinor : 0)
          : null,
      },
    };
  });
  const groupOf = (row: CompareRow): string =>
    row.inBill && !row.quoted && bids.length ? 'unquoted' : row.category;
  const groups: CompareGroup[] = [...billCategoryOrder, 'unquoted', 'removed']
    .map((category) => ({
      category,
      label: rows.find((row) => row.category === category)?.categoryLabel || null,
      rows: rows.filter((row) => groupOf(row) === category),
    }))
    .filter((group) => group.rows.length);
  const comparison = {
    currency: compareIn,
    currencies: [...new Set(bids.map((bid) => bid.currency))],
    asOf,
    fillGaps,
    ratio,
    bids: summaries,
    rows,
    groups,
  } as BidComparison;
  comparison.questions = Object.fromEntries(
    bids.map((bid, index): [string, BidQuestion[]] => [
      bid.id,
      bidQuestions(comparison, index, bids[index]),
    ]),
  );
  return comparison;
}
export const groupLabel = (group: CompareGroup, t: Translate): string | null =>
  group.category === 'removed'
    ? t('ui.bids.removed.group')
    : group.category === 'unquoted'
      ? t('ui.bids.unquoted.group')
      : group.label;
const label = (row: CompareRow): string => `${row.item} (${row.ref})`;
function bidQuestions(comparison: BidComparisonBase, index: number, bid: Bid): BidQuestion[] {
  const summary = comparison.bids[index];
  const cells = comparison.rows.map((row) => ({ row, cell: row.cells[index] }));
  const pick = (
    test: (cell: CompareCell, row: CompareRow) => unknown,
  ): { row: CompareRow; cell: CompareCell }[] => cells.filter(({ row, cell }) => test(cell, row));
  const questions: BidQuestion[] = [];
  const add = (
    kind: BidQuestionKind,
    entries: { row: CompareRow; cell: CompareCell }[],
    extra: Partial<Omit<BidQuestion, 'kind' | 'refs' | 'items'>> = {},
  ) => {
    if (entries.length)
      questions.push({
        kind,
        refs: entries.map(({ row }) => row.ref),
        items: entries.map(({ row, cell }) => {
          if (kind === 'quantity')
            return `${label(row)}: ${cell.quantityChange!.was} → ${cell.quantityChange!.now} ${row.unitLabel}`.trim();
          if (kind === 'unclear' && cell.note) return `${label(row)}: ${cell.note}`;
          return label(row);
        }),
        ...extra,
      });
  };
  add(
    'missing',
    pick((cell) => cell.gap && cell.status === 'missing'),
  );
  add(
    'excluded',
    pick((cell, row) => row.inBill && cell.status === 'excluded'),
  );
  add(
    'unclear',
    pick((cell, row) => row.inBill && cell.status === 'question'),
  );
  add(
    'quantity',
    pick((cell) => !!cell.quantityChange),
  );
  add(
    'removed',
    pick((cell, row) => !row.inBill && ['priced', 'allowance'].includes(cell.status)),
  );
  if (summary.oneTotal) questions.push({ kind: 'breakdown', refs: [], items: [] });
  for (const lump of bid.lumpSums)
    if (!lump.covers?.length)
      questions.push({
        kind: 'lump',
        refs: [],
        items: [lump.label],
        label: lump.label,
        amountMinor: lump.amountMinor,
      });
  add(
    'included',
    pick((cell) => cell.status === 'included-elsewhere' && !cell.coveredBy),
  );
  add(
    'high',
    pick((cell) => cell.outlier === 'high'),
  );
  add(
    'low',
    pick((cell) => cell.outlier === 'low'),
  );
  add(
    'allowance',
    pick((cell, row) => row.inBill && cell.status === 'allowance'),
  );
  if (summary.totals.differenceMinor !== 0)
    questions.push({
      kind: 'arithmetic',
      refs: [],
      items: [],
      sumMinor: summary.totals.sumMinor,
      totalMinor: summary.totals.quotedMinor,
    });
  if (bid.extras.length)
    questions.push({
      kind: 'extras',
      refs: [],
      items: bid.extras.map((item) => item.label),
    });
  if (summary.expired)
    questions.push({ kind: 'expired', refs: [], items: [], date: summary.validUntil });
  else if (!summary.validUntil) questions.push({ kind: 'validity', refs: [], items: [] });
  return questions;
}
export function listText(
  items: string[],
  { t, locale = 'en', limit = 6 }: { t: Translate; locale?: string; limit?: number },
): string {
  const shown = items.slice(0, limit);
  if (items.length > limit) shown.push(t('ui.bids.more', { count: items.length - limit }));
  try {
    return new Intl.ListFormat(locale, { type: 'conjunction' }).format(shown);
  } catch {
    return shown.join(', ');
  }
}
export function questionText(
  question: BidQuestion,
  { t, locale = 'en', currency }: { t: Translate; locale?: string; currency: string },
): string {
  const money = (value: number) => formatMoney(value, currency, locale);
  return t(`ui.bids.q.${question.kind}`, {
    items: listText(question.items, { t, locale }),
    label: question.label as string,
    amount: question.amountMinor !== undefined ? money(question.amountMinor) : '',
    sum: question.sumMinor !== undefined ? money(question.sumMinor) : '',
    total: question.totalMinor !== undefined ? money(question.totalMinor as number) : '',
    date: question.date ? new Date(`${question.date}T12:00:00Z`).toLocaleDateString(locale) : '',
  });
}
export function questionLetter(
  summary: BidSummary,
  questions: BidQuestion[],
  { t, locale = 'en' }: { t: Translate; locale?: string },
): string {
  return [
    t('ui.bids.letter.greeting', { name: summary.contractor.name }),
    '',
    t('ui.bids.letter.intro'),
    '',
    ...questions.map(
      (question, index) =>
        `${index + 1}. ${questionText(question, { t, locale, currency: summary.currency })}`,
    ),
    '',
    t('ui.bids.letter.closing'),
  ].join('\n');
}
export function statusText(
  cell: { status: string; coveredBy?: string | null },
  t: Translate,
): string {
  if (cell.status === 'included-elsewhere')
    return cell.coveredBy
      ? t('ui.bids.status.in', { label: cell.coveredBy })
      : t('ui.bids.status.included');
  return t(`ui.bids.status.${cell.status}`);
}
export function comparisonCsv(comparison: BidComparison, { t }: { t: Translate }): string {
  const amount = (value: number | null | undefined, currency: string | null): string =>
    value === null || value === undefined ? '' : minorToDecimal(value, currency as string);
  const flags = (cell: CompareCell) =>
    [
      statusText(cell, t),
      cell.lowest && t('ui.bids.lowest'),
      cell.outlier && t(`ui.bids.outlier.${cell.outlier}`),
      cell.quantityChange && t('ui.bids.quantity.changed'),
      cell.estimateMinor !== null &&
        comparison.fillGaps &&
        `${t('ui.bids.estimate')}: ${amount(cell.estimateMinor, comparison.currency)}`,
      cell.note,
    ]
      .filter(Boolean)
      .join(' · ');
  const people = comparison.bids;
  const header = [
    t('ui.package.ref'),
    t('ui.package.category'),
    t('ui.package.item'),
    t('ui.package.quantity'),
    t('ui.package.unit'),
    ...people.flatMap((bid) => [
      `${bid.contractor.name} (${bid.currency})`,
      `${bid.contractor.name} · ${t('ui.bids.details')}`,
    ]),
    `${t('ui.bids.median')} (${comparison.currency})`,
  ];
  const lines = comparison.rows.map((row) => [
    row.ref,
    row.inBill ? row.categoryLabel : t('ui.bids.removed.group'),
    row.item,
    row.quantity ?? '',
    row.unitLabel,
    ...row.cells.flatMap((cell, index) => [
      amount(cell.amountMinor, people[index].currency),
      flags(cell),
    ]),
    amount(row.medianMinor, comparison.currency),
  ]);
  const total = (key: keyof CompareTotals, title: string) => [
    '',
    '',
    title,
    '',
    '',
    ...people.flatMap((bid) => [amount(bid.totals[key], bid.currency), '']),
    '',
  ];
  return toCsv([
    header,
    ...lines,
    [],
    total('linesMinor', t('ui.bids.total.lines')),
    total('lumpSumsMinor', t('ui.bids.total.lumps')),
    total('extrasMinor', t('ui.bids.total.extras')),
    total('quotedMinor', t('ui.bids.total.quoted')),
    total('removedMinor', t('ui.bids.total.removed')),
    total('estimatedMinor', t('ui.bids.total.estimated')),
    total('comparableMinor', t('ui.bids.total.comparable')),
  ]);
}
const escape = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<
          string,
          string
        >
      )[c],
  );
export function comparisonHtml(
  comparison: BidComparison,
  { t, locale = 'en', title = '' }: { t: Translate; locale?: string; title?: string },
): string {
  const money = (value: number | null | undefined, currency: string | null): string =>
    value === null || value === undefined ? '' : formatMoney(value, currency as string, locale);
  const people = comparison.bids;
  const cellHtml = (cell: CompareCell, index: number): string => {
    const parts = [];
    if (cell.amountMinor !== null)
      parts.push(`<b>${escape(money(cell.amountMinor, people[index].currency))}</b>`);
    if (cell.status !== 'priced')
      parts.push(`<span class="tag">${escape(statusText(cell, t))}</span>`);
    if (cell.lowest) parts.push(`<span class="tag low">${escape(t('ui.bids.lowest'))}</span>`);
    if (cell.outlier)
      parts.push(`<span class="tag warn">${escape(t(`ui.bids.outlier.${cell.outlier}`))}</span>`);
    if (cell.quantityChange)
      parts.push(`<span class="tag warn">${escape(t('ui.bids.quantity.changed'))}</span>`);
    if (comparison.fillGaps && cell.estimateMinor !== null)
      parts.push(
        `<span class="muted">≈ ${escape(money(cell.estimateMinor, comparison.currency))}</span>`,
      );
    return `<td class="n${cell.gap ? ' gap' : ''}">${parts.join('<br>')}</td>`;
  };
  const head = `<tr><th>${escape(t('ui.package.ref'))}</th><th>${escape(t('ui.package.item'))}</th><th class="n">${escape(t('ui.package.quantity'))}</th>${people.map((bid) => `<th class="n">${escape(bid.contractor.name)}${bid.contractor.company ? `<br><span class="muted">${escape(bid.contractor.company)}</span>` : ''}</th>`).join('')}</tr>`;
  const body = comparison.groups
    .map((group) =>
      group.category === 'unquoted'
        ? `<tr class="group"><th colspan="${3 + people.length}">${escape(groupLabel(group, t))} · ${group.rows.length}</th></tr><tr><td colspan="${3 + people.length}" class="muted">${escape(t('ui.bids.unquoted.help'))} ${escape(group.rows.map((row) => `${row.item} (${row.ref})`).join(', '))}</td></tr>`
        : `<tr class="group"><th colspan="${3 + people.length}">${escape(groupLabel(group, t))}</th></tr>${group.rows
            .map(
              (row) =>
                `<tr><td>${escape(row.ref)}</td><td>${escape(row.item)}</td><td class="n">${escape(row.quantity ?? '')} ${escape(row.unitLabel)}</td>${row.cells.map(cellHtml).join('')}</tr>`,
            )
            .join('')}`,
    )
    .join('');
  const totals = (
    [
      ['quotedMinor', 'ui.bids.total.quoted'],
      ['removedMinor', 'ui.bids.total.removed'],
      ['estimatedMinor', 'ui.bids.total.estimated'],
      ['comparableMinor', 'ui.bids.total.comparable'],
    ] as const
  )
    .map(
      ([key, name]) =>
        `<tr class="total"><th colspan="3">${escape(t(name))}</th>${people.map((bid) => `<td class="n">${escape(money(bid.totals[key], bid.currency))}</td>`).join('')}</tr>`,
    )
    .join('');
  const questions = people
    .map((bid) => {
      const list = comparison.questions[bid.id] || [];
      return `<section><h3>${escape(bid.contractor.name)}</h3>${list.length ? `<ol>${list.map((question) => `<li>${escape(questionText(question, { t, locale, currency: bid.currency }))}</li>`).join('')}</ol>` : `<p class="muted">${escape(t('ui.bids.questions.none'))}</p>`}</section>`;
    })
    .join('');
  const rtl = ['ar', 'fa'].includes(String(locale).split('-')[0]);
  return `<!doctype html><html lang="${escape(locale)}"${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(t('ui.bids.compare.title'))}${title ? ` · ${escape(title)}` : ''}</title><style>
@page{margin:12mm;size:landscape}body{font:12px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#18181b;margin:0 auto;max-width:1200px;padding:20px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px}h3{font-size:13px;margin:16px 0 4px}p{margin:4px 0}.muted{color:#6b6a64}
table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e7e5e0;padding:4px 6px;text-align:start;vertical-align:top}th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#6b6a64}
.n{text-align:end;font-variant-numeric:tabular-nums}.group th{background:#faf9f6;color:#3f3f46}.total th,.total td{font-weight:600;border-top:1px solid #d6d3cc}
.tag{display:inline-block;font-size:10.5px;color:#3f3f46;background:#f1f0ec;border-radius:4px;padding:0 4px}.tag.low{background:#f0f5f2;color:#344e41}.tag.warn{background:#fffbeb;color:#b45309}td.gap{background:#fffbeb}
ol{margin:4px 0 4px 18px;padding:0}</style></head><body>
<h1>${escape(t('ui.bids.compare.title'))}</h1>${title ? `<p><strong>${escape(title)}</strong></p>` : ''}<p class="muted">${escape(t('ui.bids.compare.neutral'))}</p>
<table><thead>${head}</thead><tbody>${body}${totals}</tbody></table>
<p class="muted">${escape(comparison.fillGaps ? t('ui.bids.estimate.help') : t('ui.bids.estimate.off'))}</p>
<h2>${escape(t('ui.bids.questions'))}</h2>${questions}
</body></html>`;
}
