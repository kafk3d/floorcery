import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createZip, crc32 } from '../src/export/zip.ts';
import { csvCell, toCsv } from '../src/export/csv.ts';
import { buildContractorPackage, shareableProject } from '../src/export/contractorPackage.ts';
import { prepareBatch } from '../src/editor/editorApi.ts';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
import type { PackageFile } from '../src/export/contractorPackage.ts';
import type { TranslateParams } from '../src/types/editor.ts';
import type {
  Furniture,
  Project,
  RoomSettings,
  Site,
  EstimateSettings,
} from '../src/types/project.ts';

type FixtureFurniture = Furniture & {
  supplier?: { name: string; price: number };
  procurement?: { merchant: string; amount: number };
};
type FixtureRoom = RoomSettings & { underlay?: { url: string } };

const en = JSON.parse(
  readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'),
) as Record<string, string>;
const t = (key: string, params: TranslateParams = {}): string =>
  String(en[key] ?? key).replace(
    /\{(\w+)\}/g,
    (_: string, name: string) => (params[name] ?? '') as string,
  );
const preset = (): Project =>
  JSON.parse(
    readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url), 'utf8'),
  ) as Project;

function renovated(): Project {
  const socket = catalog.find((item) => item.type === 'socket')!;
  const project = prepareBatch(
    { requestId: 'base', expectedRevision: 0, operations: [{ type: 'captureBaseline' }] },
    preset(),
    catalog,
    MATS,
  ).next;
  project.baseline!.walls[3]!.type = 'structural';
  const next = prepareBatch(
    {
      requestId: 'socket',
      expectedRevision: 0,
      operations: [{ type: 'addFurniture', catalogId: socket.id, cx: 5000, cy: 150 }],
    },
    project,
    catalog,
    MATS,
  ).next;
  next.furniture[0]!.estimatePrice = 98765;
  (next.furniture[0] as FixtureFurniture).supplier = { name: 'Vendor X', price: 2400 };
  (next.furniture[0] as FixtureFurniture).procurement = { merchant: 'Vendor Y', amount: 2400 };
  next.rooms['owners-suite'] = { name: 'Owners suite', mat: 'wood' };
  next.rooms.living!.name += '\uD800';
  (next.rooms.living as FixtureRoom).underlay = { url: 'https://example.com/scan.png' };
  next.site = { label: 'Secret Street 1', lat: 52.1, lng: 4.3 } as never;
  next.estimateSettings = {
    currency: 'EUR',
    renovation: true,
    rates: [
      {
        targetId: 'renovation:wall-paint',
        money: { amountMinor: 3157, currency: 'EUR' },
        unit: 'm2',
        source: { kind: 'manual', label: 'Painter Quote Ltd' },
      },
    ],
  } as EstimateSettings;
  next.rooms.living!.name = '=HYPERLINK("http://x")<script>';
  return next;
}
const read = (files: PackageFile[], name: string): string =>
  files.find((file) => file.name === name)?.content as string;

test('the ZIP writer produces archives that unzip verifies', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const dir = mkdtempSync(join(tmpdir(), 'fc-zip-'));
  const path = join(dir, 'package.zip');
  writeFileSync(
    path,
    createZip(
      [
        { name: 'a.txt', content: 'hello' },
        { name: 'drawings/план.svg', content: '<svg/>' },
        { name: 'bytes.bin', content: new Uint8Array([0, 1, 255]) },
      ],
      new Date(2026, 11, 10, 9, 30, 4),
    ),
  );
  let output: string;
  try {
    output = execFileSync('unzip', ['-t', path], { encoding: 'utf8' });
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return;
    throw error;
  }
  assert.match(output, /No errors detected/);
  assert.equal(execFileSync('unzip', ['-p', path, 'a.txt'], { encoding: 'utf8' }), 'hello');
});

test('CSV cells cannot start a spreadsheet formula', () => {
  for (const value of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1', '\t=1', '＝1', '|cmd'])
    assert.match(csvCell(value), /^"'/);
  assert.equal(csvCell(-1.5), '-1.5');
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.ok(toCsv([['x']]).startsWith('﻿"x"\r\n'));
});

test('the contractor package carries the scope without prices or location', () => {
  const project = renovated();
  const sheets = ['proposed', 'demolition'].map((id) => ({
    id,
    title: id,
    svg: '<svg><defs><pattern id="fc-hatch"/></defs><text>Guest&nbsp;Bath\uD800</text></svg>',
  }));
  const files = buildContractorPackage({
    project,
    catalog,
    sheets,
    t,
    title: 'Two bedroom',
    revision: 7,
    date: new Date(2026, 11, 10),
  });
  assert.deepEqual(
    files.map((file) => file.name),
    [
      'quote-request.html',
      'scope.csv',
      'rooms.csv',
      'work-plan.csv',
      'services.csv',
      'drawings/01-proposed-plan.svg',
      'drawings/02-demolition-plan.svg',
      'README.txt',
    ],
  );
  const everything = files.map((file) => file.content).join('\n');
  for (const secret of [
    '98765',
    'Secret Street',
    '52.1',
    '31.57',
    'EUR',
    'Painter Quote',
    'Vendor X',
  ])
    assert.equal(everything.includes(secret), false, secret);
  const html = read(files, 'quote-request.html');
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /&lt;script&gt;/);
  assert.equal(
    html.match(/<img alt="[a-z]+" src="data:image\/svg\+xml;charset=utf-8,/g)!.length,
    2,
  );
  assert.doesNotMatch(read(files, 'drawings/01-proposed-plan.svg'), /&nbsp;/);
  assert.match(html, /plan revision 7/);
  assert.doesNotMatch(html, /demolition and new work drawings are not included/);
  const scope = read(files, 'scope.csv');
  assert.match(scope, /Wall painting/);
  assert.match(scope, /Wall demolition/);
  assert.match(scope, /"'=HYPERLINK/);
  assert.match(scope, /"Toilet · 400 × 700 mm","Guest Bathroom, Master Bath",2,"pcs"/);
  assert.equal(scope.match(/"Toilet/g)!.length, 1);
  assert.match(read(files, 'services.csv'), /"E01"/);
  assert.equal(read(files, 'project.floorcery.json'), undefined);
});

test('the optional project file is a sanitised copy', () => {
  const project = renovated();
  const files = buildContractorPackage({ project, catalog, t, includeProject: true });
  const shared = JSON.parse(read(files, 'project.floorcery.json'));
  assert.equal(shared.site, undefined);
  assert.equal(shared.estimateSettings, undefined);
  assert.equal(shared.furniture[0].estimatePrice, undefined);
  assert.equal(shared.furniture[0].supplier, undefined);
  assert.equal(shared.rooms.living.underlay, undefined);
  assert.equal(shared.baseline.label, '');
  assert.equal(shared.furniture[0].procurement, undefined);
  assert.equal(JSON.stringify(shared).includes('Vendor'), false);
  assert.deepEqual(shared.rooms['owners-suite'], { name: 'Owners suite', mat: 'wood' });
  assert.equal(shared.furniture[0].cx, project.furniture[0].cx);
  assert.ok(shared.baseline);
  assert.deepEqual(shareableProject(project).architecture, project.architecture);
  assert.match(read(files, 'quote-request.html'), /not included/);
});

test('flooring in the work plan matches the counted floor area', async () => {
  const { createWorkPlan } = await import('../src/estimates/workPlan.ts');
  const { createProjectQuote } = await import('../src/estimates/quoteEngine.ts');
  const project = JSON.parse(
    readFileSync(new URL('../src/layouts/ThreeBedroom.json', import.meta.url), 'utf8'),
  ) as Project;
  const floor = createProjectQuote(project, { catalog })
    .rows.filter((row) => row.category === 'Flooring')
    .reduce((sum, row) => sum + row.netQuantity, 0);
  const flooring = createWorkPlan(project, { catalog }).packages.find((p) => p.id === 'flooring');
  assert.ok(Math.abs(flooring!.quantity.value - floor) < 0.01);
});
