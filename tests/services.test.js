import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog, MATS } from '../src/services/catalogIndex.js';
import { prepareBatch } from '../src/editor/editorApi.js';
import { collectInsights } from '../src/insights/insightEngine.js';
import { createProjectQuote } from '../src/estimates/quoteEngine.js';
import { createWorkPlan } from '../src/estimates/workPlan.js';
import { buildPrintSheet } from '../src/print/printSheet.js';
import { serviceTypes } from '../src/furniture/models/serviceTypes.js';

const preset = () =>
  JSON.parse(readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url)));
const variant = (type) => catalog.find((item) => item.type === type);
const place = (project, operations) =>
  prepareBatch({ requestId: 'services', expectedRevision: 0, operations }, project, catalog, MATS)
    .next;
const add = (type, cx, cy, extra = {}) => ({
  type: 'addFurniture',
  catalogId: variant(type).id,
  cx,
  cy,
  ...extra,
});
const rules = (project) =>
  collectInsights(project, { catalog }).insights.map((insight) => insight.rule);

test('service points are catalog items with mounting heights that never collide', () => {
  assert.equal(new Set(serviceTypes).size, 8);
  for (const type of serviceTypes) assert.ok(variant(type), type);
  const project = place(preset(), [add('socket', 5800, 150), add('ceilinglight', 5800, 1120)]);
  const [socket, light] = project.furniture.slice(-2);
  assert.deepEqual([socket.elev, socket.h], [300, 80]);
  assert.deepEqual([light.elev, light.h], [2650, 150]);
  assert.ok(!rules(project).includes('layout.overlap'));
});

test('service suggestions stay quiet until the plan has service points', () => {
  assert.ok(!rules(preset()).some((rule) => rule.startsWith('services.')));
  const project = place(preset(), [add('switch', 3000, 2500)]);
  const found = collectInsights(project, { catalog }).insights;
  const bed = found.find((insight) => insight.rule === 'services.bedSocket');
  assert.ok(bed.fix.operations[0].catalogId === variant('socket').id);
  assert.ok(found.some((insight) => insight.rule === 'services.kitchenSockets'));
  const fixed = place(project, bed.fix.operations);
  const remaining = collectInsights(fixed, { catalog }).insights.filter(
    (insight) => insight.rule === 'services.bedSocket',
  );
  assert.ok(!remaining.some((insight) => insight.id === bed.id));
});

test('windowless bathrooms are fixed by adding an extractor fan point', () => {
  const project = preset();
  const vent = collectInsights(project, { catalog }).insights.find(
    (insight) => insight.id === 'bathroom.ventilation:bath',
  );
  assert.equal(vent.fix.operations[0].catalogId, variant('extractorfan').id);
  assert.ok(
    !collectInsights(place(project, vent.fix.operations), { catalog }).insights.some(
      (insight) => insight.id === 'bathroom.ventilation:bath',
    ),
  );
});

test('estimates price service points per type and the work plan counts them', () => {
  const project = place(preset(), [
    add('socket', 5000, 150),
    add('socket', 6000, 150),
    add('socket', 7500, 150),
    add('waterpoint', 2200, 100),
  ]);
  project.estimateSettings = {
    currency: 'EUR',
    rates: [
      {
        targetId: 'services:socket',
        money: { amountMinor: 4500, currency: 'EUR' },
        unit: 'item',
        source: { kind: 'manual', label: 'Electrician' },
      },
    ],
  };
  const quote = createProjectQuote(project, { catalog });
  const sockets = quote.rows.find((row) => row.id === 'services:socket');
  assert.equal(sockets.purchaseQuantity, 3);
  assert.equal(sockets.amountMinor, 13500);
  assert.equal(sockets.labelKey, 'ui.catalog.services.socket');
  assert.ok(!quote.rows.some((row) => row.id.startsWith('furniture:') && row.name === 'Socket'));
  const services = createWorkPlan(project, { catalog }).packages.find(
    (item) => item.id === 'services',
  );
  assert.deepEqual(services.quantity, { value: 4, unit: 'points' });
  assert.equal(services.cost.knownMinor, 13500);
});

test('the electrical and plumbing sheet shows only service points and their schedule', () => {
  const source = {
    bounds: { x: 0, y: 0, width: 12000, height: 12000 },
    layers: { walls: '<rect class="wall"/>', furniture: '<g class="sofa"/>', rooms: '' },
    rooms: [['Living', '20 m²']],
    total: '20 m²',
    services: {
      markup: '<g class="service-point"/>',
      schedule: [['Socket', '3']],
      total: '3',
    },
  };
  const labels = {
    drawing: 'Drawing',
    services: 'Electrical and plumbing plan',
    servicesSchedule: 'Points schedule',
    schedule: 'Room schedule',
  };
  const sheet = buildPrintSheet(source, {
    paper: 'A4',
    orientation: 'auto',
    scale: 'auto',
    labels,
    phase: 'services',
    schedule: true,
    furniture: true,
    date: 'today',
  }).svg;
  assert.ok(sheet.includes('service-point') && sheet.includes('class="wall"'));
  assert.ok(!sheet.includes('class="sofa"'));
  assert.ok(sheet.includes('Points schedule') && sheet.includes('Electrical and plumbing plan'));
});
