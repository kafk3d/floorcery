import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { captureBaseline, phaseChanges, phaseMarkup } from '../src/architecture/core/phases.ts';
import { type BatchInput, prepareBatch, proposalFootprint } from '../src/editor/editorApi.ts';
import { createProjectQuote } from '../src/estimates/quoteEngine.ts';
import { validateProject } from '../src/services/projectValidation.ts';
import { buildPrintSheet, type PrintOptions, type PrintSource } from '../src/print/printSheet.ts';
import { MATS } from '../src/services/catalogIndex.ts';
import type { EstimateSettings, Project } from '../src/types/project.ts';

const preset = (): Project =>
  JSON.parse(
    readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url)) as unknown as string,
  );
const batch = (project: Project, operations: BatchInput['operations']): Project =>
  prepareBatch({ requestId: 'phase', expectedRevision: 0, operations }, project, [], MATS).next;
const newWall: BatchInput['operations'][number] = {
  type: 'addWall',
  wall: {
    id: 'new-wall',
    start: { x: 1000, y: 7000 },
    end: { x: 3400, y: 7000 },
    thickness: 100,
    height: 2800,
    type: 'partition',
  },
};

test('a captured existing condition matches the plan it was taken from', () => {
  const project = batch(preset(), [{ type: 'captureBaseline', label: 'Before' }]);
  assert.equal(project.baseline!.label, 'Before');
  assert.equal(project.baseline!.walls.length, 16);
  assert.ok(project.baseline!.openings.length > 0);
  assert.ok(JSON.stringify(project.baseline).length < 10000);
  const changes = phaseChanges(project)!;
  assert.deepEqual(
    [changes.totals.removedWalls, changes.totals.newWalls, changes.totals.newOpenings],
    [0, 0, 0],
  );
  assert.equal(phaseChanges(preset()), null);
  assert.equal(batch(project, [{ type: 'clearBaseline' }]).baseline, undefined);
});

test('removed and new walls are found by geometry, with partition materials', () => {
  let project = batch(preset(), [{ type: 'captureBaseline' }]);
  project.demolished = ['w12'];
  project = batch(project, [newWall]);
  project.architecture!.doors = project.architecture!.doors!.slice(1);
  const { totals, removedWalls, newWalls } = phaseChanges(project)!;
  assert.equal(removedWalls.length, 1);
  assert.equal(newWalls.length, 1);
  assert.equal(totals.removedLengthM, 2);
  assert.equal(totals.newLengthM, 2.4);
  assert.equal(totals.newAreaM2, 6.72);
  assert.equal(totals.drywallSheets, Math.ceil((6.72 / 2.88) * 2));
  assert.equal(totals.studs, 5);
  assert.equal(totals.removedOpenings, 1);
});

test('the estimate prices partitions and takes demolition from the existing condition', () => {
  let project = batch(preset(), [{ type: 'captureBaseline' }]);
  project.demolished = ['w12'];
  project = batch(project, [newWall]);
  project.estimateSettings = { renovation: true } as EstimateSettings;
  const quote = createProjectQuote(project);
  const rows = Object.fromEntries(quote.rows.map((row) => [row.id, row]));
  assert.equal(rows['renovation:partitions'].netQuantity, 6.72);
  assert.equal(rows['renovation:partitions'].category, 'Construction');
  assert.equal(rows['renovation:partitions'].studs, 5);
  assert.equal(rows['renovation:demolition'].netQuantity, 5.6);
  assert.equal(quote.renovation!.phases!.newWalls, 1);
});

test('baselines are validated and proposals that recapture them track the snapshot', () => {
  const project = batch(preset(), [{ type: 'captureBaseline' }]);
  assert.throws(() => validateProject({ ...project, baseline: { version: 2 } }));
  const footprint = proposalFootprint(project, [{ type: 'clearBaseline' }]);
  assert.notEqual(footprint, proposalFootprint(preset(), [{ type: 'clearBaseline' }]));
  assert.equal(captureBaseline(project).walls.length, project.baseline!.walls.length);
});

test('demolition and new work drawings use the right layers and legends', () => {
  let project = batch(preset(), [{ type: 'captureBaseline' }]);
  project.demolished = ['w12'];
  project = batch(project, [newWall]);
  const changes = phaseChanges(project)!;
  const demolition = phaseMarkup(changes, 'demolition', { dash: '1 1' });
  assert.equal((demolition.match(/phase-remove/g) || []).length, 1);
  assert.ok(demolition.includes('fill="#111"'));
  assert.equal(phaseMarkup(changes, 'removals').match(/<polygon/g)!.length, 1);
  assert.equal((phaseMarkup(changes, 'construction').match(/phase-new/g) || []).length, 1);
  const source: PrintSource = {
    bounds: { x: 0, y: 0, width: 12000, height: 12000 },
    layers: { walls: '<rect class="current-wall"/>', openings: '', rooms: '', furniture: '' },
    rooms: [],
    total: '',
    phase: { demolition, construction: phaseMarkup(changes, 'construction') },
  } as never;
  const labels = {
    drawing: 'Drawing',
    demolition: 'Demolition plan',
    construction: 'New work plan',
    legendRemove: 'Existing to remove',
    legendNew: 'New construction',
  };
  const options = {
    paper: 'A4',
    orientation: 'auto',
    scale: 'auto',
    labels,
    date: 'today',
  } as PrintOptions;
  const demolitionSheet = buildPrintSheet(source, { ...options, phase: 'demolition' }).svg;
  assert.ok(!demolitionSheet.includes('current-wall'));
  assert.ok(demolitionSheet.includes('Existing to remove'));
  assert.ok(demolitionSheet.includes('Demolition plan'));
  const workSheet = buildPrintSheet(source, { ...options, phase: 'construction' }).svg;
  assert.ok(workSheet.includes('current-wall') && workSheet.includes('phase-new'));
  assert.ok(workSheet.includes('New construction'));
  const proposed = buildPrintSheet(source, options).svg;
  assert.ok(!proposed.includes('phase-new') && !proposed.includes('Existing to remove'));
});
