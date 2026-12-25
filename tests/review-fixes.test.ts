import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeProjectStrings, validateProject } from '../src/services/projectValidation.ts';
import { createEditorApi, prepareBatch, proposalFootprint } from '../src/editor/editorApi.ts';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import { createWorkPlan } from '../src/estimates/workPlan.ts';
import { phaseChanges } from '../src/architecture/core/phases.ts';
import { renovationScope } from '../src/estimates/renovationScope.ts';
import { summarizeOperations } from '../src/insights/proposalSummary.ts';
import { collectInsights } from '../src/insights/insightEngine.ts';
import { MATS } from '../src/services/catalogIndex.ts';
import type { BatchOperation, EditorApiOptions } from '../src/editor/editorApi.ts';
import type { CatalogItem, Materials } from '../src/types/catalog.ts';
import type { EstimateSettings, Project, Wall } from '../src/types/project.ts';

const preset = (): Project =>
  JSON.parse(readFileSync(new URL('../src/layouts/TwoBedroom.json', import.meta.url), 'utf8'));
const sofa = { id: 'sofa', type: 'sofa', cx: 1000, cy: 1000, w: 2000, d: 900, rot: 0 };

test('project strings that reach SVG markup are rejected at the boundary and repaired on load', () => {
  const base = { furniture: [sofa], rooms: { living: { name: 'Living', mat: 'wood' } } };
  for (const bad of [
    { furniture: [{ ...sofa, id: 'x"><img src=x onerror=alert(1)>' }] },
    { furniture: [{ ...sofa, color: 'red" onload="alert(1)' }] },
    { furniture: [{ ...sofa, frameColor: 'url(javascript:alert(1))' }] },
    { rooms: { living: { name: 'Living', mat: 'wood)"/><script>' } } },
    { measures: [{ a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, label: '<b>1</b>' }] },
  ])
    assert.throws(() => validateProject({ ...base, ...bad }));
  assert.ok(validateProject({ ...base, furniture: [{ ...sofa, color: '#b8c3ab' }] }));
  const loaded = sanitizeProjectStrings({
    furniture: [{ ...sofa, id: 'a"b<c', color: 'red"x', topColor: '#fff' }],
    rooms: { living: { mat: 'x"y' } },
    measures: [{ a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, label: '<b>' }] as never,
  });
  assert.equal(loaded.furniture![0].id, 'a_b_c');
  assert.equal(loaded.furniture![0].color, undefined);
  assert.equal(loaded.furniture![0].topColor, '#fff');
  assert.equal(loaded.rooms!.living.mat, 'wood');
  assert.equal('label' in loaded.measures![0], false);
});

function fixture() {
  let state: Project = { furniture: [], rooms: { living: { name: 'Living', mat: 'wood' } } },
    revision = 0;
  const history = createHistoryManager<Project>();
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => [
      { id: 'builtin:1:0', type: 'sofa', name: 'Sofa', w: 2200, d: 900 } as CatalogItem,
    ],
    materials: { wood: {}, tile: {} } as unknown as Materials,
    transact(next: Project) {
      const before = history.snapshot(state);
      state = next;
      const changed = history.record(before, state);
      if (changed) revision++;
      return changed;
    },
    undo() {
      state = history.undo(state)!;
      revision++;
    },
  } as unknown as EditorApiOptions);
  const batch = (operations: BatchOperation[], requestId: string) => ({
    requestId,
    expectedRevision: revision,
    operations,
  });
  return { api, batch, state: () => state };
}
const add = (id: string) =>
  ({ type: 'addFurniture', catalogId: 'builtin:1:0', id, cx: 2000, cy: 1800 }) as BatchOperation;

test('proposal request IDs stay reserved and user batches cannot be undone by agents', async () => {
  const c = fixture();
  c.api.propose_batch({ ...c.batch([add('a')], 'reserved'), rationale: 'Seating' });
  assert.throws(() => c.api.apply_batch(c.batch([add('b')], 'reserved')), {
    code: 'REQUEST_ID_REUSED',
  });
  const own = await c.api.apply_batch(c.batch([add('c')], 'user-edit'), { origin: 'user' });
  await assert.rejects(c.api.undo_agent_batch({ expectedRevision: own.revision }), {
    code: 'UNDO_CONFLICT',
  });
});

test('hosts can review proposals externally and withdraw them without a decision', async () => {
  const c = fixture();
  const decisions: string[] = [];
  const external = c.api.propose_batch(
    { ...c.batch([add('remote')], 'remote'), rationale: 'From a connector' },
    {
      author: 'Connector',
      review: async (decision: 'approve' | 'reject') => {
        decisions.push(decision);
        return { revision: 42 };
      },
    },
  );
  const approved = await c.api.review_proposal({ id: external.id, decision: 'approve' });
  assert.deepEqual(decisions, ['approve']);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.resultRevision, 42);
  assert.equal(c.state().furniture.length, 0);
  assert.equal((approved as Record<string, unknown>).review, undefined);
  const other = c.api.propose_batch({ ...c.batch([add('w')], 'withdrawn'), rationale: 'Later' });
  assert.equal(c.api.withdraw_proposal({ id: other.id })!.status, 'withdrawn');
  await assert.rejects(c.api.review_proposal({ id: other.id, decision: 'approve' }), {
    code: 'PROPOSAL_CLOSED',
  });
});

test('whole-plan proposals go stale when anything they would replace changes', () => {
  const project = preset();
  const replace = [
    {
      type: 'setFloorPlan',
      floorPlan: { walls: [], rooms: [], openings: [] },
      preserveFurniture: false,
    },
  ] as unknown as BatchOperation[];
  const before = proposalFootprint(project, replace);
  project.furniture.push({ ...sofa, id: 'new-sofa' });
  assert.notEqual(proposalFootprint(project, replace), before);
  assert.deepEqual(
    summarizeOperations([
      ...replace,
      add('x'),
      { type: 'removeFurniture', id: 'y' } as BatchOperation,
    ]).map((line) => [line.key, line.destructive]),
    [
      ['floorplan', true],
      ['clear', true],
      ['remove', true],
      ['add', false],
    ],
  );
});

test('work plans reject impossible dates and keep the project currency', () => {
  assert.throws(() => validateProject({ ...preset(), workPlan: { startDate: '2027-02-30' } }));
  const legacy = preset();
  legacy.furniture[0].estimatePrice = 100;
  assert.equal(createWorkPlan(legacy).cost.currency, 'TWD');
  assert.equal(legacy.estimateSettings, undefined);
});

test('phase matching notices height changes and pairs walls one to one', () => {
  let project = prepareBatch(
    { requestId: 'cap', expectedRevision: 0, operations: [{ type: 'captureBaseline' }] },
    preset(),
    [],
    MATS,
  ).next;
  project.baseline!.walls[5].height -= 600;
  const changes = phaseChanges(project)!;
  assert.equal(changes.totals.removedWalls, 1);
  assert.equal(changes.totals.newWalls, 1);
  project = structuredClone(project);
  project.baseline!.walls.push({ ...project.baseline!.walls[0] });
  assert.equal(phaseChanges(project)!.totals.removedWalls, 2);
});

test('openings away from a room boundary do not reduce its paint area', () => {
  const project = preset();
  const before = renovationScope(project).rooms.find((room) => room.id === 'living');
  project.furniture.push({ id: 'stray', type: 'window', cx: 2500, cy: 8000, w: 1200, d: 240 });
  const after = renovationScope(project).rooms.find((room) => room.id === 'living');
  assert.equal(after!.openingsM2, before!.openingsM2);
});

test('doors placed from the library block furniture in their swing', () => {
  const project = preset();
  project.furniture.push(
    { id: 'lib-door', type: 'dooropen', cx: 2500, cy: 9000, w: 900, d: 120, rot: 0 },
    { id: 'chair', type: 'armchair', cx: 2400, cy: 8600, w: 600, d: 600, rot: 0 },
  );
  const swing = collectInsights(project).insights.find(
    (insight) => insight.rule === 'access.doorSwing' && insight.furnitureIds.includes('chair'),
  );
  assert.ok(swing);
  assert.match(swing.id, /lib-door/);
});

test('second review round: imports, staleness, races, dates and mounting', async () => {
  assert.throws(() => validateProject({ ...preset(), layoutType: '"><img>' }));
  const project = preset();
  const wallId = 'host-wall';
  project.architecture!.wallSegments = [
    {
      id: wallId,
      start: { x: 0, y: 0 },
      end: { x: 3000, y: 0 },
      thickness: 100,
      height: 2800,
    } as Wall,
  ];
  const removal: BatchOperation[] = [{ type: 'removeWall', id: wallId, removeOpenings: true }];
  const before = proposalFootprint(project, removal);
  project.furniture.push({
    id: 'late-door',
    type: 'door',
    wallId,
    cx: 1500,
    cy: 0,
    w: 800,
    d: 100,
  });
  assert.notEqual(proposalFootprint(project, removal), before);
  assert.throws(() => validateProject({ ...preset(), workPlan: { startDate: '2027-99-99' } }));
  const c = fixture();
  let release: ((value: { revision: number }) => void) | undefined;
  const slow = c.api.propose_batch(
    { ...c.batch([add('slow')], 'slow'), rationale: 'Slow review' },
    { review: () => new Promise((resolve) => (release = resolve)) },
  );
  const approving = c.api.review_proposal({ id: slow.id, decision: 'approve' });
  await assert.rejects(c.api.review_proposal({ id: slow.id, decision: 'reject' }), {
    code: 'BUSY',
  });
  release!({ revision: 3 });
  assert.equal((await approving).status, 'approved');
  const low = preset();
  low.architecture!.ceilingHeight = 2400;
  const { catalog } = await import('../src/services/catalogIndex.ts');
  const light = catalog.find((item) => item.type === 'ceilinglight')!;
  const lit = prepareBatch(
    {
      requestId: 'light',
      expectedRevision: 0,
      operations: [{ type: 'addFurniture', catalogId: light.id, cx: 3000, cy: 2000 }],
    },
    low,
    catalog,
    MATS,
  ).next;
  assert.equal(lit.furniture.at(-1)!.elev, 2400 - 150);
});

test('wall type changes count as phase changes and double sockets get their own line', async () => {
  let project = prepareBatch(
    { requestId: 'cap', expectedRevision: 0, operations: [{ type: 'captureBaseline' }] },
    preset(),
    [],
    MATS,
  ).next;
  project.baseline!.walls[3].type = 'structural';
  assert.equal(phaseChanges(project)!.totals.removedWalls, 1);
  const { catalog } = await import('../src/services/catalogIndex.ts');
  const { createProjectQuote } = await import('../src/estimates/quoteEngine.ts');
  const [single, twin] = catalog.filter((item) => item.type === 'socket');
  project = prepareBatch(
    {
      requestId: 'sockets',
      expectedRevision: 0,
      operations: [
        { type: 'addFurniture', catalogId: single.id, cx: 5000, cy: 150 },
        { type: 'addFurniture', catalogId: twin.id, cx: 6000, cy: 150 },
      ],
    },
    preset(),
    catalog,
    MATS,
  ).next;
  const ids = createProjectQuote(project, { catalog })
    .rows.filter((row) => row.category === 'Services')
    .map((row) => row.id)
    .sort();
  assert.deepEqual(ids, ['services:socket', 'services:socket:2-gang']);
  project.estimateSettings = {
    currency: 'EUR',
    rates: [
      {
        targetId: 'services:socket-double',
        money: { amountMinor: 6000, currency: 'EUR' },
        unit: 'item',
        source: { kind: 'manual', label: 'Legacy double socket rate' },
      },
    ],
  } as EstimateSettings;
  const double = createProjectQuote(project, { catalog }).rows.find(
    (row) => row.id === 'services:socket:2-gang',
  );
  assert.equal(double!.amountMinor, 6000);
});
