import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEditorApi, prepareBatch, proposalFootprint } from '../src/editor/editorApi.ts';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import { buildContractorPackage } from '../src/export/contractorPackage.ts';
import {
  assignRefs,
  billRef,
  contractorBill,
  newPackageId,
  stableCode,
} from '../src/estimates/contractorBill.ts';
import {
  classifyText,
  defaultMapping,
  detectDecimal,
  draftFromImport,
  importQuoteCsv,
  parseCsv,
  parseMoney,
} from '../src/estimates/bidImport.ts';
import {
  compareBids,
  comparisonCsv,
  comparisonHtml,
  median,
  questionLetter,
  questionText,
} from '../src/estimates/bidComparison.ts';
import { bidSchema, sanitizeBids } from '../src/estimates/bids.ts';
import { sanitizeProjectStrings, validateProject } from '../src/services/projectValidation.ts';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
import type { EditorApiOptions } from '../src/editor/editorApi.ts';
import type { Furniture, Project, EstimateSettings } from '../src/types/project.ts';
import type { Translate, TranslateParams } from '../src/types/editor.ts';
import type { BillDraft, BillLine } from '../src/estimates/contractorBill.ts';
import type { Bid, BidLine } from '../src/estimates/bids.ts';
import type { QuoteImport } from '../src/estimates/bidImport.ts';
import type {
  BidComparison,
  BidQuestion,
  BidSummary,
  CompareRow,
} from '../src/estimates/bidComparison.ts';

type ApiComparison = Pick<BidComparison, 'rows' | 'bids' | 'currency'> & {
  revision: number;
  questions: { bidId: string; message: string; questions: (BidQuestion & { text: string })[] }[];
};
const english: Record<string, string> = JSON.parse(
  readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'),
);
const t = (key: string, params: TranslateParams = {}): string =>
  String(english[key] ?? key).replace(/\{(\w+)\}/g, (_: string, name: string) =>
    String(params[name] ?? ''),
  );
const german: Record<string, string> = JSON.parse(
  readFileSync(new URL('../src/i18n/de.json', import.meta.url), 'utf8'),
);
const tGerman = (key: string, params: TranslateParams = {}): string =>
  String(german[key] ?? english[key] ?? key).replace(/\{(\w+)\}/g, (_: string, name: string) =>
    String(params[name] ?? ''),
  );
const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/quotes/${name}`, import.meta.url), 'utf8');
const preset = (): Project =>
  JSON.parse(readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url), 'utf8'));
function renovated(): Project {
  const project = preset();
  project.estimateSettings = { currency: 'EUR', renovation: true } as EstimateSettings;
  return project;
}
const bill = (project: Project = renovated(), translate: Translate = t): BillLine[] =>
  contractorBill(project, { catalog, t: translate }).lines;
const line = (lines: BillLine[], ref: string): BillLine => lines.find((item) => item.ref === ref)!;
const base = (id: string, name: string, extra: Partial<Bid> = {}): Bid =>
  ({
    id,
    contractor: { name },
    receivedAt: '2026-12-01',
    currency: 'EUR',
    lines: [],
    lumpSums: [],
    extras: [],
    totalMinor: 0,
    ...extra,
  }) as Bid;

test('bill refs are readable, stable across locales, dates and unrelated edits', () => {
  const first = bill();
  const refs = first.map((item) => item.ref);
  assert.equal(new Set(refs).size, refs.length);
  for (const ref of ['PT-WALL', 'PT-CEIL', 'TL-WALL', 'CP-SKIRT', 'FL-WOOD'])
    assert.ok(refs.includes(ref), ref);
  assert.ok(refs.every((ref) => /^[A-Z]{2}-[A-Z0-9-]+$/.test(ref)));
  assert.match(line(first, 'PT-WALL').item, /Wall painting/);
  const german = bill(renovated(), tGerman);
  assert.deepEqual(
    german.map((item) => item.ref),
    refs,
  );
  assert.notEqual(line(german, 'PT-WALL').item, line(first, 'PT-WALL').item);
  const changed = renovated();
  changed.furniture.reverse();
  changed.furniture.push({
    id: 'extra-sofa',
    type: 'sofa',
    name: 'Sofa',
    cx: 4000,
    cy: 4000,
    w: 2100,
    d: 950,
  } as Furniture);
  const later = bill(changed);
  for (const item of first)
    assert.ok(
      later.some((value) => value.ref === item.ref),
      `${item.ref} kept after an unrelated edit`,
    );
  assert.equal(later.length, first.length + 1);
  assert.equal(stableCode('renovation:wall-paint'), stableCode('renovation:wall-paint'));
  assert.equal(billRef('services:socket', 'services'), 'SV-SOCKET');
  assert.match(billRef('services:socket:2-gang:usb', 'services'), /^SV-SOCKET-[0-9A-Z]{4}$/);
  const clashing = assignRefs([
    { key: 'floor:oak-herringbone-natural', category: 'flooring' },
    { key: 'floor:oakherringbonenatural', category: 'flooring' },
  ] as BillDraft[]);
  assert.notEqual(clashing[0]!.ref, clashing[1]!.ref);
  assert.match(newPackageId(new Date(2026, 11, 11), 'x'), /^FC-261211-[0-9A-Z]{4}$/);
});

test('the package prints the stable refs, a package ID and its generation time', () => {
  const project = renovated();
  const files = buildContractorPackage({
    project,
    catalog,
    t,
    packageId: 'FC-261211-7K2Q',
    revision: 12,
    date: new Date('2026-12-11T09:30:00Z'),
  });
  const scope = files.find((file) => file.name === 'scope.csv')!.content;
  const html = files.find((file) => file.name === 'quote-request.html')!.content;
  for (const item of bill(project)) assert.ok(scope.includes(`"${item.ref}"`), item.ref);
  assert.match(scope, /"Package","FC-261211-7K2Q"/);
  assert.match(scope, /"Generated","2026-12-11T09:30:00.000Z"/);
  assert.match(scope, /"Revision",12/);
  assert.match(html, /Package FC-261211-7K2Q/);
  assert.match(html, /keep the Ref column/i);
  const result = importQuoteCsv(scope, { bill: bill(project), currency: 'EUR' }) as QuoteImport;
  assert.equal(result.ok, true);
  assert.equal(result.packageId, 'FC-261211-7K2Q');
  assert.equal(result.packageRevision, 12);
  assert.equal(result.packageGeneratedAt, '2026-12-11T09:30:00.000Z');
  assert.equal(result.counts.priced, 0);
  assert.equal(result.blank.length, bill(project).length);
});

test('CSV parsing copes with quotes, line breaks, BOM and every delimiter', () => {
  assert.deepEqual(parseCsv('﻿a,"b, c","d ""e"""\r\n1,"two\nlines",3'), [
    ['a', 'b, c', 'd "e"'],
    ['1', 'two\nlines', '3'],
  ]);
  assert.deepEqual(parseCsv('a;b\n1;2', ';'), [
    ['a', 'b'],
    ['1', '2'],
  ]);
  assert.equal(detectDecimal(['1.234,56', '12,5']), ',');
  assert.equal(detectDecimal(['1,234.56', '12.5']), '.');
  assert.equal(detectDecimal(['1234'], ';'), ',');
  assert.equal(parseMoney('€ 1.234,56', 'EUR', ','), 123456);
  assert.equal(parseMoney('1,234.5', 'USD', '.'), 123450);
  assert.equal(parseMoney("CHF 1'250.00", 'CHF', '.'), 125000);
  assert.equal(parseMoney('2 450 ₽', 'RUB', ','), 245000);
  assert.equal(parseMoney('1500,-', 'EUR', ','), 150000);
  assert.equal(parseMoney('12.345', 'EUR', '.'), 1235);
  assert.equal(parseMoney('-50', 'EUR', '.'), null);
  assert.equal(parseMoney('call me', 'EUR', '.'), null);
  assert.equal(parseMoney('1500', 'JPY', '.'), 1500);
  assert.equal(classifyText('incl.'), 'included-elsewhere');
  assert.equal(classifyText('Not included'), 'excluded');
  assert.equal(classifyText('bauseits'), 'excluded');
  assert.equal(classifyText('TBC'), 'question');
  assert.equal(classifyText('—'), 'question');
  assert.equal(classifyText('hello'), null);
});

test('a re-saved European spreadsheet imports by ref with decimal commas and currency symbols', () => {
  const lines = bill();
  const result = importQuoteCsv(fixture('painter-semicolon.csv'), {
    bill: lines,
    currency: 'USD',
  }) as QuoteImport;
  assert.equal(result.ok, true);
  assert.equal(result.delimiter, ';');
  assert.equal(result.decimal, ',');
  assert.equal(result.currency, 'EUR');
  assert.equal(result.packageId, 'FC-261211-7K2Q');
  const byRef = Object.fromEntries(result.lines.map((item) => [item.ref, item]));
  assert.equal(byRef['PT-WALL'].amountMinor, 436470);
  assert.equal(byRef['PT-WALL'].status, 'priced');
  assert.equal(byRef['PT-CEIL'].amountMinor, 146820);
  assert.equal(byRef['TL-WALL'].status, 'excluded');
  assert.equal(byRef['CP-SKIRT'].status, 'included-elsewhere');
  assert.equal(byRef['FL-WOOD'].amountMinor, 152450);
  assert.equal(byRef['FL-WOOD'].quantity, 30.49);
  assert.equal(result.totalMinor, 990000);
  assert.equal(result.unmatched.length, 1);
  assert.equal(result.unmatched[0].item, 'Skip hire and site protection');
  assert.equal(defaultMapping(result)[0], 'extra');
  const draft = draftFromImport(result, defaultMapping(result), { bill: lines });
  assert.deepEqual(draft.extras, [{ label: 'Skip hire and site protection', amountMinor: 35000 }]);
  assert.equal(draft.totalMinor, 990000);
  assert.equal(draft.packageId, 'FC-261211-7K2Q');
  assert.ok(
    bidSchema.safeParse({ id: 'x', contractor: { name: 'P' }, receivedAt: '2026-12-02', ...draft })
      .success,
  );
});

test('reordered and extra columns, unit prices, split rows and legacy refs still map', () => {
  const lines = bill();
  const result = importQuoteCsv(fixture('builder-reordered.csv'), {
    bill: lines,
    currency: 'EUR',
  }) as QuoteImport;
  assert.equal(result.ok, true);
  assert.equal(result.delimiter, ',');
  const byRef = Object.fromEntries(result.lines.map((item) => [item.ref, item]));
  assert.equal(byRef['PT-WALL'].amountMinor, 349176);
  assert.equal(byRef['PT-CEIL'].amountMinor, 117456 + 20000);
  assert.match(byRef['PT-CEIL'].note, /primer/);
  assert.equal(byRef['TL-WALL'].status, 'question');
  const legacy = result.unmatched.find((row) => row.ref === 'S04')!;
  assert.equal(legacy.suggestion, 'FL-WOOD');
  assert.equal(legacy.amountMinor, 140000);
  const mapping = defaultMapping(result);
  assert.equal(mapping[legacy.index], 'FL-WOOD');
  const lump = result.unmatched.find((row) => /electrical/i.test(row.item))!;
  mapping[lump.index] = 'lump';
  const draft = draftFromImport(result, mapping, { bill: lines });
  assert.equal(draft.lines.find((item) => item.ref === 'FL-WOOD')!.amountMinor, 140000);
  assert.deepEqual(draft.lumpSums, [{ label: 'All electrical work', amountMinor: 420000 }]);
  assert.equal(draft.totalMinor, undefined);
});

test('a returned file with only a total becomes one lump sum covering every line', () => {
  const lines = bill().slice(0, 4);
  const csv = [
    'Ref\tItem\tQuantity\tAmount',
    ...lines.map((item) => `${item.ref}\t${item.item}\t${item.quantity}\t`),
    'TOTAL\t\t\t$12,500.00',
  ].join('\n');
  const result = importQuoteCsv(csv, { bill: lines, currency: 'EUR' }) as QuoteImport;
  assert.equal(result.delimiter, '\t');
  assert.equal(result.currency, 'USD');
  assert.equal(result.oneTotal, true);
  const draft = draftFromImport(result, {}, { bill: lines, totalLabel: 'Whole job' });
  assert.equal(draft.totalMinor, 1250000);
  assert.deepEqual(
    draft.lumpSums[0].covers,
    lines.map((item) => item.ref),
  );
  assert.ok(draft.lines.every((item) => item.status === 'included-elsewhere'));
  assert.equal(importQuoteCsv('just,some\ntext,here', { bill: lines }).ok, false);
});

const compareBill = [
  {
    ref: 'PT-WALL',
    category: 'painting',
    categoryLabel: 'Painting',
    item: 'Wall painting',
    quantity: 100,
    unit: 'm2',
    unitLabel: 'm²',
  },
  {
    ref: 'TL-WALL',
    category: 'tiling',
    categoryLabel: 'Tiling',
    item: 'Wall tiling',
    quantity: 20,
    unit: 'm2',
    unitLabel: 'm²',
  },
  {
    ref: 'FL-WOOD',
    category: 'flooring',
    categoryLabel: 'Flooring',
    item: 'Oak floor',
    quantity: 30,
    unit: 'm2',
    unitLabel: 'm²',
  },
  {
    ref: 'SV-SOCKET',
    category: 'services',
    categoryLabel: 'Electrical',
    item: 'Socket',
    quantity: 12,
    unit: 'item',
    unitLabel: 'pcs',
  },
] as BillLine[];
const priced = (ref: string, amountMinor: number, extra: Partial<BidLine> = {}): BidLine =>
  ({ ref, status: 'priced', amountMinor, ...extra }) as BidLine;
const quotes = (): Bid[] => [
  base('a', 'Anna Build', {
    lines: [
      priced('PT-WALL', 300000),
      priced('TL-WALL', 200000),
      priced('FL-WOOD', 150000),
      priced('SV-SOCKET', 60000),
    ],
    totalMinor: 710000,
    validUntil: '2027-01-31',
  }),
  base('b', 'Bruno & Sons', {
    lines: [
      priced('PT-WALL', 320000),
      { ref: 'TL-WALL', status: 'excluded' },
      priced('FL-WOOD', 160000),
      priced('SV-SOCKET', 30000),
    ],
    totalMinor: 510000,
  }),
  base('c', 'Cleo', {
    lines: [
      priced('PT-WALL', 500000),
      priced('TL-WALL', 220000),
      priced('FL-WOOD', 155000),
      { ref: 'SV-SOCKET', status: 'question', note: 'Depends on cable runs' },
    ],
    totalMinor: 875000,
  }),
];

test('the comparison flags lowest prices, outliers and gaps and fills gaps only as labelled estimates', () => {
  const result = compareBids({ bill: compareBill, bids: quotes(), asOf: '2026-12-11' });
  assert.equal(result.currency, 'EUR');
  const wall = result.rows.find((row) => row.ref === 'PT-WALL')!;
  assert.equal(wall.medianMinor, 320000);
  assert.deepEqual(
    wall.cells.map((cell) => cell.lowest),
    [true, false, false],
  );
  assert.deepEqual(
    wall.cells.map((cell) => cell.outlier),
    [null, null, 'high'],
  );
  const sockets = result.rows.find((row) => row.ref === 'SV-SOCKET')!;
  assert.deepEqual(
    sockets.cells.map((cell) => cell.outlier),
    ['high', 'low', null],
  );
  assert.equal(sockets.cells[2].estimateMinor, 45000);
  const tiles = result.rows.find((row) => row.ref === 'TL-WALL')!;
  assert.equal(tiles.cells[1]!.status, 'excluded');
  assert.equal(tiles.cells[1]!.estimateMinor, 210000);
  const [a, b, c] = result.bids as [BidSummary, BidSummary, BidSummary];
  assert.equal(a.totals.comparableMinor, 710000);
  assert.equal(b.totals.estimatedMinor, 210000);
  assert.equal(b.totals.comparableMinor, 720000);
  assert.equal(c.totals.comparableMinor, 875000 + 45000);
  assert.equal(b.counts.excluded, 1);
  assert.equal(c.counts.question, 1);
  assert.equal(median([1, 3, 2, 4]), 3);
  const plain = compareBids({ bill: compareBill, bids: quotes(), fillGaps: false });
  assert.equal(plain.bids[1].totals.comparableMinor, 510000);
  assert.equal(plain.bids[1].totals.unknownGaps, 1);
});

test('lump sums, removed lines, changed quantities and other currencies are handled honestly', () => {
  const bids = [
    base('a', 'Anna', {
      lines: [
        priced('PT-WALL', 300000, { quantity: 80 }),
        priced('OLD-LINE', 50000, { item: 'Old wardrobe' }),
      ],
      lumpSums: [{ label: 'Tiles and floor', amountMinor: 380000, covers: ['TL-WALL', 'FL-WOOD'] }],
      totalMinor: 730000,
    }),
    base('b', 'Bea', {
      lines: [
        priced('PT-WALL', 310000),
        priced('TL-WALL', 190000),
        priced('FL-WOOD', 140000),
        priced('SV-SOCKET', 40000),
      ],
      lumpSums: [{ label: 'Site setup', amountMinor: 20000 }],
      extras: [{ label: 'Skip', amountMinor: 30000 }],
      totalMinor: 700000,
    }),
    base('c', 'Carl', {
      currency: 'GBP',
      lines: [priced('PT-WALL', 1)],
      totalMinor: 1,
      validUntil: '2026-11-30',
    }),
  ];
  const result = compareBids({
    bill: compareBill,
    bids,
    projectCurrency: 'EUR',
    asOf: '2026-12-11',
  });
  const a = result.bids[0];
  assert.equal(
    result.rows.find((row) => row.ref === 'TL-WALL')!.cells[0]!.coveredBy,
    'Tiles and floor',
  );
  assert.equal(a.counts['included-elsewhere'], 2);
  assert.equal(a.counts.missing, 1);
  assert.equal(a.totals.removedMinor, 50000);
  assert.equal(a.totals.comparableMinor, 730000 - 50000 + 40000);
  assert.equal(a.planChanged, true);
  assert.deepEqual(result.rows.find((row) => row.ref === 'PT-WALL')!.cells[0]!.quantityChange, {
    was: 80,
    now: 100,
  });
  const removed = result.groups.at(-1)!;
  assert.equal(removed.category, 'removed');
  assert.equal(removed.rows[0].item, 'Old wardrobe');
  assert.equal(result.bids[1]!.totals.differenceMinor, 700000 - 730000);
  assert.equal(result.bids[2]!.comparable, false);
  assert.equal(result.bids[2]!.totals.comparableMinor, null);
  assert.equal(result.bids[2]!.expired, true);
  assert.equal(result.rows.find((row) => row.ref === 'PT-WALL')!.cells[2]!.lowest, false);
  const kinds = (id: string): string[] => result.questions[id]!.map((question) => question.kind);
  assert.deepEqual(kinds('a'), ['missing', 'quantity', 'removed', 'validity']);
  assert.deepEqual(kinds('b'), ['lump', 'arithmetic', 'extras', 'validity']);
  assert.deepEqual(kinds('c'), ['missing', 'expired']);
});

test('questions read as plain sentences and assemble into a message', () => {
  const result = compareBids({ bill: compareBill, bids: quotes(), asOf: '2026-12-11' });
  const questions = result.questions.b;
  assert.deepEqual(
    questions.map((question) => question.kind),
    ['excluded', 'low', 'validity'],
  );
  const text = questions.map((question) => questionText(question, { t, currency: 'EUR' }));
  assert.equal(
    text[0],
    'You left out Wall tiling (TL-WALL). Is that work you do not do, or could you price it?',
  );
  assert.match(text[1], /^Your price for Socket \(SV-SOCKET\) is well below/);
  const unclear = result.questions.c!.find((question) => question.kind === 'unclear')!;
  assert.match(
    questionText(unclear, { t, currency: 'EUR' }),
    /Socket \(SV-SOCKET\): Depends on cable runs/,
  );
  const letter = questionLetter(result.bids[1]!, questions, { t });
  assert.match(letter, /^Hello Bruno & Sons,\n\nThank you for your quote\./);
  assert.match(letter, /\n1\. You left out/);
  assert.match(letter, /\n3\. How long is your price valid\?/);
  const many = questionText(
    { kind: 'missing', items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] } as BidQuestion,
    { t, currency: 'EUR' },
  );
  assert.match(many, /a, b, c, d, e, f, and 2 more/);
  const csv = comparisonCsv(result, { t });
  assert.match(csv, /"Anna Build \(EUR\)"/);
  assert.match(csv, /"PT-WALL","Painting","Wall painting",100,"m²","3000.00","Priced · Lowest"/);
  assert.match(csv, /"Excluded · Estimate: 2100.00"/);
  assert.match(csv, /"Comparable total","","",(?:"[^"]*",)*"7200.00"/);
  const html = comparisonHtml(
    compareBids({
      bill: compareBill,
      bids: [base('x', '<b>Evil</b>', { lines: [priced('PT-WALL', 1)], totalMinor: 1 })],
    }),
    { t, title: 'Flat' },
  );
  assert.doesNotMatch(html, /<b>Evil/);
  assert.match(html, /&lt;b&gt;Evil/);
});

test('bids validate, old projects stay valid and broken bids are dropped on load', () => {
  const project = preset();
  assert.ok(validateProject(project));
  const good = base('bid-1', 'Anna', { lines: [priced('PT-WALL', 1000)], totalMinor: 1000 });
  assert.ok(validateProject({ ...project, bids: [good] }));
  for (const bad of [
    { ...good, lines: [{ ref: 'PT-WALL', status: 'priced' }] },
    { ...good, lines: [{ ref: 'PT-WALL', status: 'excluded', amountMinor: 5 }] },
    { ...good, lines: [priced('PT-WALL', 1), priced('pt-wall', 2)] },
    { ...good, currency: 'XXX1' },
    { ...good, totalMinor: -1 },
    { ...good, receivedAt: '2026-02-30' },
    { ...good, lines: [priced('bad ref', 1)] },
    { ...good, contractor: { name: ' ' } },
  ])
    assert.throws(() => validateProject({ ...project, bids: [bad] }));
  assert.throws(() => validateProject({ ...project, bids: [good, good] }), /Quote IDs/);
  const loaded = sanitizeProjectStrings({
    ...project,
    bids: [good, { ...good, id: 'bid-2', totalMinor: 'lots' as never }],
  });
  assert.deepEqual(
    loaded.bids!.map((bid) => bid.id),
    ['bid-1'],
  );
  assert.equal(sanitizeBids({ bids: 'nope' as never }).bids, undefined);
});

test('addBid, updateBid and removeBid run through the validated batch boundary', () => {
  const project = renovated();
  const add = prepareBatch(
    {
      requestId: 'add',
      expectedRevision: 0,
      operations: [
        {
          type: 'addBid',
          id: 'bid-anna',
          bid: {
            contractor: { name: 'Anna', company: 'Anna Build' },
            receivedAt: '2026-12-02',
            currency: 'EUR',
            lines: [priced('PT-WALL', 300000), { ref: 'TL-WALL', status: 'excluded' }],
            extras: [{ label: 'Skip', amountMinor: 30000 }],
          },
        },
      ],
    },
    project,
    catalog,
    MATS,
  );
  assert.deepEqual(add.created, ['bid-anna']);
  assert.equal(add.next.bids![0]!.totalMinor, 330000);
  assert.deepEqual(add.next.bids![0]!.lumpSums, []);
  const update = prepareBatch(
    {
      requestId: 'update',
      expectedRevision: 1,
      operations: [
        {
          type: 'updateBid',
          id: 'bid-anna',
          patch: { lines: [priced('PT-WALL', 310000)], validUntil: '2027-01-15' },
        },
      ],
    },
    add.next,
    catalog,
    MATS,
  );
  assert.equal(update.next.bids![0]!.totalMinor, 340000);
  assert.equal(update.next.bids![0]!.validUntil, '2027-01-15');
  const quoted = prepareBatch(
    {
      requestId: 'quoted',
      expectedRevision: 2,
      operations: [
        { type: 'updateBid', id: 'bid-anna', patch: { totalMinor: 345000, validUntil: null } },
      ],
    },
    update.next,
    catalog,
    MATS,
  ).next;
  assert.equal(quoted.bids![0]!.totalMinor, 345000);
  assert.equal('validUntil' in quoted.bids![0]!, false);
  assert.equal(
    prepareBatch(
      {
        requestId: 'keep',
        expectedRevision: 3,
        operations: [
          { type: 'updateBid', id: 'bid-anna', patch: { lines: [priced('PT-WALL', 1)] } },
        ],
      },
      quoted,
      catalog,
      MATS,
    ).next.bids![0]!.totalMinor,
    345000,
  );
  const removed = prepareBatch(
    {
      requestId: 'remove',
      expectedRevision: 3,
      operations: [{ type: 'removeBid', id: 'bid-anna' }],
    },
    quoted,
    catalog,
    MATS,
  ).next;
  assert.equal(removed.bids, undefined);
  for (const operation of [
    { type: 'removeBid', id: 'nobody' },
    { type: 'updateBid', id: 'nobody', patch: {} },
    {
      type: 'addBid',
      bid: {
        contractor: { name: 'X' },
        receivedAt: '2026-12-02',
        currency: 'EUR',
        lines: [{ ref: 'PT-WALL', status: 'priced' }],
      },
    },
    {
      type: 'addBid',
      id: 'bid-anna',
      bid: { contractor: { name: 'X' }, receivedAt: '2026-12-02', currency: 'EUR' },
    },
  ] as never[])
    assert.throws(() =>
      prepareBatch(
        { requestId: 'bad', expectedRevision: 1, operations: [operation] },
        add.next,
        catalog,
        MATS,
      ),
    );
  assert.notEqual(
    proposalFootprint(add.next, [{ type: 'removeBid', id: 'bid-anna' }]),
    proposalFootprint(project, [{ type: 'removeBid', id: 'bid-anna' }]),
  );
});

test('the editor API records quotes as one undo step and answers compare_bids', async () => {
  let state = renovated(),
    revision = 0;
  const history = createHistoryManager<Project>();
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    translate: t,
    transact(next: Project): boolean {
      const before = history.snapshot(state);
      state = next;
      if (history.record(before, state)) revision++;
      return true;
    },
    undo(): void {
      state = history.undo(state)!;
      revision++;
    },
  } as Partial<EditorApiOptions> as EditorApiOptions);
  assert.equal((api.compare_bids() as ApiComparison).bids.length, 0);
  const result = await api.apply_batch({
    requestId: 'quotes',
    expectedRevision: 0,
    label: 'Record quotes',
    operations: [
      {
        type: 'addBid',
        id: 'anna',
        bid: {
          contractor: { name: 'Anna' },
          receivedAt: '2026-12-02',
          currency: 'EUR',
          validUntil: '2099-01-01',
          lines: [priced('PT-WALL', 300000), priced('PT-CEIL', 100000), priced('TL-WALL', 250000)],
        },
      },
      {
        type: 'addBid',
        id: 'ben',
        bid: {
          contractor: { name: 'Ben' },
          receivedAt: '2026-12-03',
          currency: 'EUR',
          lines: [
            priced('PT-WALL', 600000),
            priced('PT-CEIL', 110000),
            { ref: 'TL-WALL', status: 'excluded' },
          ],
        },
      },
    ],
  });
  assert.deepEqual(result.created, ['anna', 'ben']);
  assert.equal(history.undoEntries.length, 1);
  const comparison = api.compare_bids({}) as ApiComparison;
  assert.equal(comparison.revision, 1);
  assert.equal(comparison.currency, 'EUR');
  const wall = comparison.rows.find((row) => row.ref === 'PT-WALL')!;
  assert.equal(wall.item, 'Wall painting');
  assert.deepEqual(
    wall.cells.map((cell) => cell.outlier),
    ['low', 'high'],
  );
  const ben = comparison.questions.find((entry) => entry.bidId === 'ben')!;
  assert.ok(ben.questions.some((question) => question.kind === 'excluded'));
  assert.match(ben.message, /^Hello Ben,/);
  assert.match(
    ben.questions.find((question) => question.kind === 'excluded')!.text,
    /Wall tiling \(TL-WALL\)/,
  );
  assert.equal(comparison.bids[1]!.totals.estimatedMinor, 250000);
  assert.throws(() => api.compare_bids({ currency: 'nope' }));
  state = history.undo(state)!;
  assert.equal(state.bids, undefined);
});
