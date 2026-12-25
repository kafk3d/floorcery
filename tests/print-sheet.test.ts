import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrintSheet,
  layout,
  pickScale,
  printDocument,
  resolveSheet,
} from '../src/print/printSheet.ts';
import type { PrintLabels, PrintOptions, PrintSource } from '../src/print/printSheet.ts';

const bounds = { x: -1700, y: -1700, width: 15250, height: 13960 };
const labels = {
  project: 'Project',
  location: 'Location',
  scale: 'Scale',
  sheet: 'Sheet',
  date: 'Date',
  drawn: 'Drawn with',
  schedule: 'Room schedule',
  area: 'Total area',
  landscape: 'landscape',
  portrait: 'portrait',
} as PrintLabels;
const source = {
  bounds,
  layers: {
    rooms: '<polygon/>',
    walls: '<rect fill="#5c5750"/>',
    openings: '',
    furniture: '',
    labels: '',
    dimensions: '',
    measures: '',
  },
  rooms: [
    ['Kitchen', '6.04 m²'],
    ['Living Room', '21.53 m²'],
  ],
  total: '87.18 m²',
  site: { latitude: 50.45, longitude: 30.52, timeZone: 'Europe/Kyiv', north: 30 },
} as unknown as PrintSource;
const options = (extra: Partial<PrintOptions> = {}): PrintOptions =>
  ({
    paper: 'A3',
    orientation: 'auto',
    scale: 'auto',
    furniture: true,
    dimensions: true,
    roomLabels: true,
    schedule: true,
    north: true,
    title: '3 Bedrooms',
    subtitle: 'Kyiv, Ukraine',
    date: '2026-12-06',
    labels,
    ...extra,
  }) as PrintOptions;

test('auto scale picks the largest standard scale that fits the drawing area', () => {
  const frame = layout('A3', 'landscape');
  assert.equal(pickScale(bounds, frame.drawing), 75);
  assert.equal(pickScale(bounds, layout('A4', 'landscape').drawing), 100);
});

test('explicit scales report whether the plan fits and auto orientation prefers the larger drawing', () => {
  assert.equal(
    resolveSheet(bounds, { paper: 'A4', orientation: 'landscape', scale: 50 }).fits,
    false,
  );
  assert.equal(
    resolveSheet(bounds, { paper: 'A2', orientation: 'landscape', scale: 50 }).fits,
    true,
  );
  const tall = { ...bounds, width: 8000, height: 16000 };
  assert.equal(
    resolveSheet(tall, { paper: 'A4', orientation: 'auto', scale: 'auto' }).orientation,
    'portrait',
  );
});

test('the sheet is sized in real millimetres with the plan drawn at the exact scale', () => {
  const sheet = buildPrintSheet(source, options({ scale: 100, orientation: 'landscape' }));
  assert.equal(sheet.width, 420);
  assert.equal(sheet.height, 297);
  assert.match(sheet.svg, /width="420mm" height="297mm"/);
  assert.match(
    sheet.svg,
    new RegExp(
      `width="${bounds.width / 100}" height="${bounds.height / 100}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}"`,
    ),
  );
});

test('the sheet includes the title block, room schedule, north arrow, and scale bar', () => {
  const { svg } = buildPrintSheet(source, options());
  for (const text of [
    '3 Bedrooms',
    'Kyiv, Ukraine',
    '1:75',
    'Living Room',
    '21.53 m²',
    '87.18 m²',
    'floorcery.app',
    '2026-12-06',
  ])
    assert.ok(svg.includes(text), text);
  assert.match(svg, /rotate\(30\)/);
  assert.match(svg, /<text[^>]*>N<\/text>/);
});

test('optional content is left out and text is escaped', () => {
  const { svg } = buildPrintSheet(
    source,
    options({ schedule: false, north: false, furniture: false, title: '<A & B>' }),
  );
  assert.ok(!svg.includes('Living Room'));
  assert.ok(!svg.includes('rotate(30)'));
  assert.match(svg, /fc-plan no-furniture/);
  assert.ok(svg.includes('&lt;A &amp; B&gt;'));
});

test('the print document sets the exact page size with no margins', () => {
  const sheet = buildPrintSheet(source, options({ paper: 'A4', orientation: 'portrait' }));
  assert.match(printDocument(sheet, 'Plan'), /@page\{size:210mm 297mm;margin:0\}/);
});

test('the entry marker is drawn above furniture', () => {
  const { svg } = buildPrintSheet(
    {
      ...source,
      layers: {
        ...source.layers,
        openings: '<rect/><g class="entry-mark"><text>Entry</text></g>',
        furniture: '<g class="furn"></g>',
      },
    },
    options(),
  );
  assert.ok(svg.indexOf('class="l-marks"><g class="entry-mark">') > svg.indexOf('class="l-furn"'));
  assert.match(svg, /<g class="l-open"><rect\/><\/g>/);
});
