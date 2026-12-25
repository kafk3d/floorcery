import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addWorkingDays, createWorkPlan, workPackageIds } from '../src/estimates/workPlan.ts';
import { createEditorApi, prepareBatch } from '../src/editor/editorApi.ts';
import { validateProject } from '../src/services/projectValidation.ts';
import { MATS } from '../src/services/catalogIndex.ts';
import type { Project, EstimateSettings } from '../src/types/project.ts';
import type { EditorApiOptions } from '../src/editor/editorApi.ts';
import type { WorkPlan } from '../src/estimates/workPlan.ts';
import type { CatalogItem } from '../src/types/catalog.ts';

const preset = (): Project =>
  JSON.parse(
    readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url), 'utf8'),
  ) as Project;
const batch = (
  project: Project,
  operations: Parameters<typeof prepareBatch>[0]['operations'],
): Project =>
  prepareBatch({ requestId: 'work', expectedRevision: 0, operations }, project, [], MATS).next;

test('packages follow trade order and run one after another in half days', () => {
  const plan = createWorkPlan(preset());
  const ids = plan.packages.map((item) => item.id);
  assert.deepEqual(
    ids,
    workPackageIds.filter((id) => ids.includes(id)),
  );
  assert.deepEqual(ids, ['services', 'tiling', 'painting', 'flooring', 'skirting', 'furnishing']);
  let end = 0;
  for (const item of plan.packages) {
    assert.equal(item.durationDays * 2, Math.round(item.durationDays * 2));
    assert.ok(item.startDay! >= Math.floor(end) + 1 - 1);
    end += item.durationDays;
  }
  assert.equal(plan.totalDays, end);
  const services = plan.packages.find((item) => item.id === 'services')!;
  assert.deepEqual(services.quantity, { value: 3, unit: 'rooms' });
  assert.deepEqual(services.rooms.sort(), ['bath', 'kitchen', 'mbath']);
});

test('an existing condition adds demolition and new walls near the affected rooms', () => {
  let project = batch(preset(), [{ type: 'captureBaseline' }]);
  project.demolished = ['w12'];
  project = batch(project, [
    {
      type: 'addWall',
      wall: {
        id: 'nw',
        start: { x: 1000, y: 7000 },
        end: { x: 3400, y: 7000 },
        thickness: 100,
        height: 2800,
        type: 'partition',
      },
    },
  ]);
  const plan = createWorkPlan(project);
  const [demolition, partitions] = plan.packages;
  assert.equal(demolition.id, 'demolition');
  assert.equal(demolition.quantity.value, 5.6);
  assert.ok(demolition.rooms.includes('bath') && demolition.rooms.includes('mbath'));
  assert.ok(!demolition.rooms.includes('master'));
  assert.equal(partitions.id, 'partitions');
  assert.deepEqual(partitions.rooms, ['living']);
  assert.ok(partitions.materials!.drywallSheets > 0);
});

test('excluded packages take no time and rooms outside the work stay usable', () => {
  const project = preset();
  project.workPlan = {
    excluded: ['services', 'painting', 'flooring', 'skirting', 'furnishing'],
    startDate: '2026-12-11',
  };
  const plan = createWorkPlan(project);
  const tiling = plan.packages.find((item) => item.id === 'tiling')!;
  assert.equal(tiling.startDay, 1);
  assert.equal(plan.totalDays, tiling.durationDays);
  assert.equal(plan.packages.find((item) => item.id === 'painting')!.durationDays, 0);
  const rooms = Object.fromEntries(plan.rooms.map((room) => [room.id, room]));
  assert.equal(rooms.bath.fromDay, 1);
  assert.equal(rooms.living.fromDay, null);
  assert.equal(tiling.startDate, '2026-12-11');
  assert.equal(plan.finishDate, addWorkingDays('2026-12-11', Math.ceil(plan.totalDays)));
});

test('working days skip weekends', () => {
  assert.equal(addWorkingDays('2026-12-11', 1), '2026-12-11');
  assert.equal(addWorkingDays('2026-12-11', 2), '2026-12-14');
  assert.equal(addWorkingDays('2026-12-12', 1), '2026-12-14');
  assert.equal(addWorkingDays('2026-12-14', 6), '2026-12-21');
});

test('package costs come from the estimate and stay partial until every line is priced', () => {
  const project = preset();
  project.estimateSettings = {
    currency: 'EUR',
    rates: [
      {
        targetId: 'renovation:wall-paint',
        money: { amountMinor: 1000, currency: 'EUR' },
        unit: 'm2',
        source: { kind: 'manual', label: 'Painter' },
      },
    ],
  } as EstimateSettings;
  const painting = createWorkPlan(project).packages.find((item) => item.id === 'painting')!;
  assert.ok(painting.cost.knownMinor > 0);
  assert.equal(painting.cost.complete, false);
  assert.equal(painting.cost.currency, 'EUR');
});

test('agents read the plan and update dates, exclusions and statuses through batches', () => {
  let project = preset();
  project = batch(project, [
    { type: 'updateWorkPlan', patch: { startDate: '2027-01-04', status: { tiling: 'doing' } } },
  ]);
  project = batch(project, [
    { type: 'updateWorkPlan', patch: { status: { painting: 'done' }, excluded: ['furnishing'] } },
  ]);
  assert.deepEqual(project.workPlan, {
    startDate: '2027-01-04',
    status: { tiling: 'doing', painting: 'done' },
    excluded: ['furnishing'],
  });
  project = batch(project, [{ type: 'updateWorkPlan', patch: { startDate: null } }]);
  assert.equal(project.workPlan!.startDate, undefined);
  assert.throws(() =>
    batch(project, [{ type: 'updateWorkPlan', patch: { excluded: ['plumbing'] as never } }]),
  );
  assert.throws(() => validateProject({ ...project, workPlan: { startDate: 'soon' } }));
  const api = createEditorApi({
    getState: () => project,
    getRevision: () => 7,
    getCatalog: (): CatalogItem[] => [],
    materials: MATS,
  } as EditorApiOptions);
  const plan = api.get_work_plan() as WorkPlan & { revision: number };
  assert.equal(plan.revision, 7);
  assert.equal(plan.packages.find((item) => item.id === 'tiling')!.status, 'doing');
  assert.equal(plan.packages.find((item) => item.id === 'furnishing')!.included, false);
});
