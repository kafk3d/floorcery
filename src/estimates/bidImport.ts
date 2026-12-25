import aliases from './quoteCsvAliases.json' with { type: 'json' };
import { currencies, currencyDigits } from '../catalog/contracts.ts';
import type { BidExtra, BidLine, BidLumpSum } from './bids.ts';

export type Delimiter = ',' | ';' | '\t' | '|';
export type Decimal = ',' | '.';
type LineStatus = Exclude<BidLine['status'], 'allowance'>;
type TextKind = 'excluded' | 'question' | 'included-elsewhere';
type FieldName = (typeof fieldOrder)[number];
type HeaderFields = Partial<Record<FieldName, number>>;
type BodyRow = { cells: string[]; line: number };

export type BillLine = { ref: string; item: string; quantity?: number };

export type UnmatchedRow = {
  index: number;
  line: number;
  ref: string;
  category: string;
  item: string;
  amountMinor: number | null;
  status: LineStatus | null;
  note: string;
  suggestion?: string | null;
};

type ParsedLine = {
  ref: string;
  status: LineStatus | null;
  amountMinor: number | null;
  note: string;
  item: string;
  quantity: number | undefined;
};

export type ImportedLine = Omit<ParsedLine, 'status'> & { status: LineStatus };

export type BlankLine = { ref: string; item: string; quantity: number | undefined };

export type QuoteImport = {
  ok: true;
  delimiter: Delimiter;
  decimal: Decimal;
  currency: string;
  detectedCurrency: string | null;
  packageId: string | null;
  packageGeneratedAt: string | null;
  packageRevision: number | null;
  lines: ImportedLine[];
  blank: BlankLine[];
  unmatched: UnmatchedRow[];
  totalMinor: number | null;
  oneTotal: boolean;
  counts: { rows: number; matched: number; priced: number; unmatched: number };
};

export type QuoteImportFailure = { ok: false; error: 'NO_HEADER'; delimiter: Delimiter };

export type QuoteImportResult = QuoteImport | QuoteImportFailure;

type DraftLine = {
  ref: string;
  status?: BidLine['status'];
  amountMinor?: number | null;
  note?: string;
  item?: string;
  quantity?: number;
};

export type QuoteDraft = {
  currency: string;
  lines: BidLine[];
  lumpSums: BidLumpSum[];
  extras: BidExtra[];
  packageId?: string;
  packageGeneratedAt?: string;
  packageRevision?: number;
  totalMinor?: number;
};

const fieldOrder = [
  'ref',
  'category',
  'quantity',
  'unit',
  'unitPrice',
  'amount',
  'notes',
  'item',
] as const;
const fold = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const headerText = (value: unknown): string =>
  fold(value)
    .replace(/\s*[([][^)\]]*[)\]]\s*$/, '')
    .replace(/[:*]+$/, '')
    .trim();
const headerSets: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(aliases.headers).map(([field, names]): [string, Set<string>] => [
    field,
    new Set(names.map(fold)),
  ]),
);
const keywordLists: Record<string, string[]> = Object.fromEntries(
  (['excluded', 'question', 'included', 'total'] as const).map((kind): [string, string[]] => [
    kind,
    aliases[kind].map(fold).sort((a, b) => b.length - a.length),
  ]),
);
const symbols = Object.entries(aliases.symbols).sort((a, b) => b[0].length - a[0].length);
const currencySet = new Set(currencies);
export function parseCsv(text: string, delimiter: Delimiter = ','): string[][] {
  const source = String(text ?? '').trimStart();
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((cells) => cells.map((value) => value.trim()));
}
function headerFields(cells: string[]): HeaderFields {
  const fields: HeaderFields = {};
  cells.forEach((cell, index) => {
    const name = headerText(cell);
    if (!name) return;
    const field = fieldOrder.find((key) => !(key in fields) && headerSets[key].has(name));
    if (field) fields[field] = index;
  });
  return fields;
}
const isHeader = (fields: HeaderFields): boolean =>
  ('ref' in fields || 'item' in fields) && ('amount' in fields || 'unitPrice' in fields);
export function detectDelimiter(text: string): Delimiter {
  let best: { delimiter: Delimiter; score: number } = { delimiter: ',', score: -1 };
  const head = String(text ?? '')
    .split(/\r?\n/)
    .slice(0, 60)
    .join('\n');
  for (const delimiter of [',', ';', '\t', '|'] as Delimiter[]) {
    const rows = parseCsv(head, delimiter);
    const wide = rows.filter((cells) => cells.length > 1).length;
    const header = rows.some((cells) => isHeader(headerFields(cells)));
    const score = (header ? 10000 : 0) + wide;
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}
function currencyOf(value: unknown): string | null {
  const text = String(value ?? '');
  for (const match of text.toUpperCase().matchAll(/(^|[^A-Z])([A-Z]{3})(?=$|[^A-Z])/g))
    if (currencySet.has(match[2])) return match[2];
  for (const [symbol, code] of symbols) if (text.includes(symbol)) return code;
  if (text.includes('$')) return 'USD';
  return null;
}
function numericText(value: unknown): { text: string; negative: boolean } | null {
  let text = String(value ?? '')
    .normalize('NFKC')
    .replace(/[A-Za-z]{3}/g, (match) => (currencySet.has(match.toUpperCase()) ? '' : match));
  let symbol = false;
  for (const [mark] of symbols)
    if (text.includes(mark)) {
      text = text.split(mark).join('');
      symbol = true;
    }
  text = text.replace(/[$¥\s'’]/g, '');
  if (symbol) text = text.replace(/\.$/, '');
  const negative = /^\(.*\)$/.test(text) || /^[-−]/.test(text);
  text = text.replace(/^[-−+(]+|\)$/g, '').replace(/[.,]-+$/, '');
  if (!/^\d[\d.,]*$/.test(text) || /[.,]$/.test(text)) return null;
  return { text, negative };
}
export function detectDecimal(values: string[], delimiter: Delimiter = ','): Decimal {
  let comma = 0,
    dot = 0;
  for (const value of values) {
    const number = numericText(value);
    if (!number) continue;
    const last = Math.max(number.text.lastIndexOf(','), number.text.lastIndexOf('.'));
    if (last < 0) continue;
    const digits = number.text.length - last - 1;
    const both = number.text.includes(',') && number.text.includes('.');
    if (number.text[last] === ',' && (both || digits !== 3)) comma++;
    if (number.text[last] === '.' && (both || digits !== 3)) dot++;
  }
  if (comma !== dot) return comma > dot ? ',' : '.';
  return delimiter === ';' ? ',' : '.';
}
export function parseDecimal(
  value: unknown,
  decimal: Decimal = '.',
): { value: string; negative: boolean } | null {
  const number = numericText(value);
  if (!number) return null;
  const group = decimal === ',' ? '.' : ',';
  const parts = number.text.split(decimal);
  if (parts.length > 2 || (parts.length === 2 && parts[1].includes(group))) return null;
  const text = parts[0].split(group).join('') + (parts.length === 2 ? `.${parts[1]}` : '');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  return { value: text, negative: number.negative };
}
export function decimalToMinor(value: string, currency: string): number | null {
  const digits = currencyDigits(currency);
  const [whole, fraction = ''] = String(value).split('.');
  let minor =
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(fraction.slice(0, digits).padEnd(digits, '0') || '0');
  if (Number(fraction[digits] || 0) >= 5) minor += 1n;
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minor);
}
export function parseMoney(
  value: unknown,
  currency: string,
  decimal: Decimal = '.',
): number | null {
  const parsed = parseDecimal(value, decimal);
  if (!parsed || parsed.negative) return null;
  return decimalToMinor(parsed.value, currency);
}
export function classifyText(value: unknown): TextKind | null {
  const text = fold(value).replace(/[.!]+$/, '');
  if (!text) return null;
  for (const kind of ['excluded', 'question', 'included'] as const)
    for (const word of keywordLists[kind]) {
      const plain = word.replace(/[.!]+$/, '');
      if (
        text === plain ||
        text.startsWith(`${plain} `) ||
        (/\W$/.test(word) && text.startsWith(word))
      )
        return kind === 'included' ? 'included-elsewhere' : kind;
    }
  if (/^[-–—]+$/.test(text)) return 'question';
  return null;
}
const isTotalText = (value: unknown): boolean => {
  const text = fold(value).replace(/[:.]+$/, '');
  return !!text && keywordLists.total.some((word) => text === word || text.startsWith(`${word} `));
};
const itemKey = (value: unknown): string => fold(value).replace(/[^\p{L}\p{N}]+/gu, '');
const baseKey = (value: unknown): string => itemKey(String(value ?? '').split(' · ')[0]);
function suggest(row: UnmatchedRow, bill: BillLine[], taken: Set<string>): string | null {
  if (!row.item) return null;
  const free = bill.filter((line) => !taken.has(line.ref.toUpperCase()));
  const exact = free.filter((line) => itemKey(line.item) === itemKey(row.item));
  if (exact.length === 1) return exact[0].ref;
  const base = free.filter((line) => baseKey(line.item) === baseKey(row.item));
  if (base.length === 1) return base[0].ref;
  return null;
}
export function importQuoteCsv(
  text: string,
  { bill = [], currency = 'USD' }: { bill?: BillLine[]; currency?: string } = {},
): QuoteImportResult {
  const delimiter = detectDelimiter(text);
  const rows = parseCsv(text, delimiter);
  const headerIndex = rows.findIndex((cells) => isHeader(headerFields(cells)));
  if (headerIndex < 0) return { ok: false, error: 'NO_HEADER', delimiter };
  const fields = headerFields(rows[headerIndex]);
  const cell = (cells: string[], field: FieldName): string =>
    field in fields ? (cells[fields[field] as number] ?? '').trim() : '';
  const meta: Record<string, string> = {};
  const body: BodyRow[] = [];
  rows.slice(headerIndex + 1).forEach((cells, offset) => {
    const key = fold(cells[0]);
    if (['package', 'generated', 'revision'].includes(key) && cells[1]) {
      meta[key] = cells[1].trim();
      return;
    }
    if (cells.every((value) => !value)) return;
    body.push({ cells, line: headerIndex + offset + 2 });
  });
  const tallies = new Map<string, number>();
  for (const index of [fields.amount, fields.unitPrice].filter(
    (value) => value !== undefined,
  ) as number[]) {
    const code = currencyOf(rows[headerIndex][index]);
    if (code) tallies.set(code, (tallies.get(code) || 0) + 5);
  }
  for (const { cells } of body)
    for (const field of ['amount', 'unitPrice'] as const) {
      const value = cell(cells, field);
      const code = /\d/.test(value) ? currencyOf(value) : null;
      if (code) tallies.set(code, (tallies.get(code) || 0) + 1);
    }
  const detected = [...tallies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const money = detected || currency;
  const decimal = detectDecimal(
    body.flatMap(({ cells }) =>
      (['amount', 'unitPrice', 'quantity'] as const).map((field) => cell(cells, field)),
    ),
    delimiter,
  );
  const byRef = new Map<string, BillLine>(
    bill.map((line): [string, BillLine] => [line.ref.toUpperCase(), line]),
  );
  const lines = new Map<string, ParsedLine>(),
    unmatched: UnmatchedRow[] = [];
  let totalMinor: number | null = null;
  for (const { cells, line: sourceLine } of body) {
    const ref = cell(cells, 'ref');
    const item = cell(cells, 'item');
    const note = cell(cells, 'notes');
    const amountText = cell(cells, 'amount');
    const quantity = parseDecimal(cell(cells, 'quantity'), decimal);
    const billLine = byRef.get(ref.toUpperCase());
    let amountMinor = parseMoney(amountText, money, decimal);
    if (amountMinor === null && !amountText) {
      const unit = parseDecimal(cell(cells, 'unitPrice'), decimal);
      const count = quantity ? Number(quantity.value) : billLine?.quantity;
      if (unit && !unit.negative && Number.isFinite(count))
        amountMinor = decimalToMinor((Number(unit.value) * (count as number)).toFixed(6), money);
    }
    const status =
      amountMinor !== null
        ? 'priced'
        : classifyText(amountText) ||
          classifyText(cell(cells, 'unitPrice')) ||
          (amountText ? 'question' : classifyText(note));
    if (
      !billLine &&
      amountMinor !== null &&
      [ref, item, cell(cells, 'category')].some((value) => isTotalText(value))
    ) {
      totalMinor = amountMinor;
      continue;
    }
    const remark = [note, status === 'question' && amountMinor === null ? amountText : '']
      .filter(Boolean)
      .join(' · ');
    if (billLine) {
      const key = billLine.ref.toUpperCase();
      const existing = lines.get(key);
      if (!existing) {
        lines.set(key, {
          ref: billLine.ref,
          status,
          amountMinor,
          note: remark.slice(0, 500),
          item: item || billLine.item,
          quantity: quantity ? Number(quantity.value) : billLine.quantity,
        });
        continue;
      }
      existing.note = [existing.note, remark].filter(Boolean).join(' · ').slice(0, 500);
      if (existing.status === 'priced' && status === 'priced')
        existing.amountMinor! += amountMinor!;
      else if (status && (!existing.status || status === 'priced')) {
        existing.status = status;
        existing.amountMinor = amountMinor;
      }
      continue;
    }
    if (!item && !ref && amountMinor === null && !note) continue;
    if (status === null && !note) continue;
    unmatched.push({
      index: unmatched.length,
      line: sourceLine,
      ref,
      category: cell(cells, 'category'),
      item: item || ref,
      amountMinor,
      status,
      note: (note || (amountMinor === null ? amountText : '')).slice(0, 500),
    });
  }
  const taken = new Set(lines.keys());
  for (const row of unmatched) {
    row.suggestion = suggest(row, bill, taken);
    if (row.suggestion) taken.add(row.suggestion.toUpperCase());
  }
  const entries = [...lines.values()].filter((entry) => entry.status) as ImportedLine[];
  const blank: BlankLine[] = [...lines.values()]
    .filter((entry) => !entry.status)
    .map(({ ref, item, quantity }) => ({ ref, item, quantity }));
  const priced = entries.filter((entry) => entry.status === 'priced').length;
  return {
    ok: true,
    delimiter,
    decimal,
    currency: money,
    detectedCurrency: detected,
    packageId: /^[A-Za-z0-9-]{1,40}$/.test(meta.package || '') ? meta.package : null,
    packageGeneratedAt: Number.isFinite(Date.parse(meta.generated || ''))
      ? new Date(Date.parse(meta.generated)).toISOString()
      : null,
    packageRevision: /^\d+$/.test(meta.revision || '') ? Number(meta.revision) : null,
    lines: entries,
    blank,
    unmatched,
    totalMinor,
    oneTotal: !priced && totalMinor !== null && !unmatched.some((row) => row.amountMinor !== null),
    counts: { rows: body.length, matched: lines.size, priced, unmatched: unmatched.length },
  };
}
export function defaultMapping(result: QuoteImport): Record<number, string> {
  return Object.fromEntries(
    result.unmatched.map((row): [number, string] => [
      row.index,
      row.suggestion || (row.amountMinor !== null ? 'extra' : 'ignore'),
    ]),
  );
}
export function draftFromImport(
  result: QuoteImport,
  mapping: Record<number, string> = defaultMapping(result),
  { bill = [], totalLabel = 'Total' }: { bill?: BillLine[]; totalLabel?: string } = {},
): QuoteDraft {
  const lines = new Map<string, DraftLine>(
    result.lines.map((line): [string, DraftLine] => [line.ref.toUpperCase(), { ...line }]),
  );
  const extras: BidExtra[] = [],
    lumpSums: BidLumpSum[] = [];
  let totalMinor: number | null = result.totalMinor;
  for (const row of result.unmatched) {
    const action = mapping[row.index] || 'ignore';
    const label = (row.item || row.ref || row.note || '').slice(0, 160) || `#${row.line}`;
    if (action === 'ignore') continue;
    if (action === 'total') {
      if (row.amountMinor !== null) totalMinor = row.amountMinor;
      continue;
    }
    if (action === 'extra' || action === 'lump') {
      if (row.amountMinor !== null)
        (action === 'extra' ? extras : lumpSums).push({ label, amountMinor: row.amountMinor });
      continue;
    }
    const billLine = bill.find((line) => line.ref.toUpperCase() === String(action).toUpperCase());
    if (!billLine) continue;
    const key = billLine.ref.toUpperCase();
    const existing = lines.get(key);
    if (existing?.status === 'priced' && row.status === 'priced') {
      existing.amountMinor! += row.amountMinor!;
      continue;
    }
    lines.set(key, {
      ref: billLine.ref,
      status: row.status || 'question',
      amountMinor: row.amountMinor,
      note: row.note,
      item: row.item || billLine.item,
      quantity: billLine.quantity,
    });
  }
  if (result.oneTotal && totalMinor !== null && !lumpSums.length) {
    for (const line of result.blank)
      if (!lines.has(line.ref.toUpperCase())) lines.set(line.ref.toUpperCase(), { ...line });
    for (const line of lines.values()) {
      line.status = 'included-elsewhere';
      line.amountMinor = null;
    }
    lumpSums.push({
      label: totalLabel,
      amountMinor: totalMinor,
      covers: [...lines.values()].map((line) => line.ref),
    });
  }
  const draft: QuoteDraft = {
    currency: result.currency,
    lines: [...lines.values()].map((line) => {
      const value: BidLine = { ref: line.ref, status: line.status as LineStatus };
      if (line.status === 'priced' || line.status === 'allowance')
        value.amountMinor = line.amountMinor;
      if (line.note) value.note = line.note.slice(0, 500);
      if (line.item) value.item = String(line.item).slice(0, 240);
      if (Number.isFinite(line.quantity)) value.quantity = line.quantity;
      return value;
    }),
    lumpSums,
    extras,
    ...(result.packageId ? { packageId: result.packageId } : {}),
    ...(result.packageGeneratedAt ? { packageGeneratedAt: result.packageGeneratedAt } : {}),
    ...(Number.isInteger(result.packageRevision)
      ? { packageRevision: result.packageRevision as number }
      : {}),
  };
  if (totalMinor !== null) draft.totalMinor = totalMinor;
  return draft;
}
