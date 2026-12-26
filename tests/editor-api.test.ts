import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorApi, type BatchInput } from '../src/editor/editorApi.ts';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import { readFileSync } from 'node:fs';
import type { CatalogItem } from '../src/types/catalog.ts';
import type { Project } from '../src/types/project.ts';

type Operation = BatchInput['operations'][number];
type CodedError = { code?: string; name?: string };
type CatalogEntry = { properties: { key: string; min?: number }[] };
type Proposal = { id: string; status: string; author: string | null; rationale: string };
type Insights = { revision: number; advisory: string[]; proposals: Proposal[] };
type FloorPlanFixture = {
  walls: unknown[];
  rooms: { poly: number[][] }[];
  openings: { wallId: string; offset: number }[];
  [key: string]: unknown;
};

const floorPlan = JSON.parse(
  readFileSync(new URL('./fixtures/agent-floor-plan.json', import.meta.url), 'utf8'),
) as FloorPlanFixture;

function fixture({ flush = async () => {} }: { flush?: () => Promise<void> } = {}) {
  let state = {
      furniture: [],
      rooms: { living: { name: 'Living', mat: 'wood' } },
      architecture: { wallSegments: [] },
    } as Project,
    revision = 0,
    busy = false,
    held = false;
  const history = createHistoryManager();
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () =>
      [
        { id: 'builtin:1:0', type: 'sofa', name: 'Sofa', w: 2200, d: 900, color: '#eeeeee' },
        { id: 'builtin:2:0', type: 'counter', name: 'Counter', w: 1800, d: 600, color: '#eeeeee' },
      ] as CatalogItem[],
    materials: { wood: {}, tile: {} } as never,
    transact(next: Project) {
      const before = history.snapshot(state);
      state = next;
      const changed = history.record(before, state);
      if (changed) revision++;
      return changed;
    },
    undo() {
      state = history.undo(state) as Project;
      revision++;
    },
    isBusy: (origin?: string) => busy || (held && origin !== 'user'),
    flush,
  } as never);
  const batch = (operations: Operation[], requestId = 'batch-1') => ({
    requestId,
    expectedRevision: revision,
    operations,
  });
  return {
    api,
    batch,
    history,
    state: (): Project => state,
    manualEdit() {
      state.rooms!.living!.name = 'Manual';
      revision++;
    },
    setBusy(value: boolean) {
      busy = value;
    },
    holdPointer(value: boolean) {
      held = value;
    },
  };
}
const add = {
  type: 'addFurniture',
  catalogId: 'builtin:1:0',
  id: 'sofa-1',
  cx: 2000,
  cy: 1800,
} as Operation;

test('agent catalog exposes property limits and applies detailed furniture options atomically', async () => {
  const c = fixture();
  const [counter] = c.api.search_catalog({ query: 'counter' }) as CatalogEntry[];
  assert.equal(counter!.properties.find((field) => field.key === 'h')!.min, 400);
  await c.api.apply_batch(
    c.batch([
      { ...add, catalogId: 'builtin:2:0', id: 'counter-1' } as Operation,
      {
        type: 'updateFurniture',
        id: 'counter-1',
        patch: { h: 900, uppers: false, fixtures: false, topColor: '#fffafa' },
      } as Operation,
    ]),
  );
  assert.equal(c.state().furniture![0]!.h, 900);
  assert.equal(c.state().furniture![0]!.fixtures, false);
  const before = structuredClone(c.state());
  assert.throws(
    () =>
      c.api.apply_batch(
        c.batch(
          [{ type: 'updateFurniture', id: 'counter-1', patch: { h: 50 } } as Operation],
          'bad-height',
        ),
      ),
    (error) => (error as CodedError).code === 'INVALID_PROPERTY',
  );
  assert.deepEqual(c.state(), before);
  assert.equal(c.history.undoCount, 1);
});
test('agent batch creates and edits furniture and finishes atomically as one undo step', async () => {
  const c = fixture(),
    before = structuredClone(c.state());
  const result = await c.api.apply_batch(
    c.batch([
      add,
      { type: 'updateFurniture', id: 'sofa-1', patch: { rot: 90 } } as Operation,
      { type: 'updateRoom', id: 'living', patch: { mat: 'tile' } } as Operation,
    ]),
  );
  assert.equal(result.persistence, 'saved');
  assert.deepEqual(result.created, ['sofa-1']);
  assert.equal(c.state().furniture![0]!.rot, 90);
  assert.equal(c.state().rooms!.living!.mat, 'tile');
  assert.equal(c.history.undoCount, 1);
  await c.api.undo_agent_batch({ expectedRevision: result.revision });
  assert.deepEqual(c.state(), before);
});
test('a later invalid operation leaves state, history and revision untouched', () => {
  const c = fixture(),
    before = c.api.get_project();
  assert.throws(
    () =>
      c.api.apply_batch(c.batch([add, { type: 'removeFurniture', id: 'missing' } as Operation])),
    { code: 'NOT_FOUND' },
  );
  assert.deepEqual(c.api.get_project(), before);
  assert.equal(c.history.undoCount, 0);
});
test('stale revisions and manual interactions are rejected before mutating', () => {
  const c = fixture(),
    batch = c.batch([add]);
  c.manualEdit();
  assert.throws(() => c.api.apply_batch(batch), { code: 'REVISION_CONFLICT' });
  c.setBusy(true);
  assert.throws(() => c.api.apply_batch(c.batch([add])), { code: 'BUSY' });
  assert.equal(c.state().furniture!.length, 0);
});
test('identical retries create furniture once and return the original result', async () => {
  const c = fixture(),
    batch = c.batch([add]);
  const first = await c.api.apply_batch(batch);
  c.manualEdit();
  assert.deepEqual(await c.api.apply_batch(batch), first);
  assert.equal(c.state().furniture!.length, 1);
  assert.equal(c.history.undoCount, 1);
  assert.throws(() => c.api.apply_batch({ ...batch, label: 'different' } as never), {
    code: 'REQUEST_ID_REUSED',
  });
});
test('invalid dimensions, unknown fields and materials cannot change the document', () => {
  const c = fixture();
  for (const operation of [
    { type: 'updateFurniture', id: 'x', patch: { w: -1 } },
    { ...add, url: 'https://example.com' },
    { type: 'updateRoom', id: 'living', patch: { mat: 'missing' } },
  ] as Operation[])
    assert.throws(() => c.api.apply_batch(c.batch([operation])));
  assert.equal(c.history.undoCount, 0);
  assert.equal(c.state().furniture!.length, 0);
});
test('agent undo cannot erase an intervening manual edit', async () => {
  const c = fixture();
  await c.api.apply_batch(c.batch([add]));
  c.manualEdit();
  await assert.rejects(
    c.api.undo_agent_batch({ expectedRevision: c.api.get_project().revision as number }),
    {
      code: 'UNDO_CONFLICT',
    },
  );
  assert.equal(c.state().rooms!.living!.name, 'Manual');
});
test('persistence failure reports committed edits without replaying them', async () => {
  const c = fixture({
      flush: async () => {
        throw Error('quota');
      },
    }),
    batch = c.batch([add]);
  const result = await c.api.apply_batch(batch);
  assert.equal(result.changed, true);
  assert.equal(result.persistence, 'failed');
  assert.deepEqual(await c.api.apply_batch(batch), result);
  assert.equal(c.history.undoCount, 1);
});
test('agents build a complete floor plan and discover its full schema with a single undo step', async () => {
  const c = fixture();
  c.state().areaMeasurements = [
    [
      [0, 0],
      [1000, 0],
      [0, 1000],
    ],
  ];
  const before = structuredClone(c.state());
  const schema = c.api.get_project_schema();
  assert.ok(schema.floorPlan.properties!.walls);
  assert.ok(schema.batch.properties!.operations);
  const command = {
    requestId: 'build-apartment',
    expectedRevision: 0,
    floorPlan,
    preserveFurniture: false,
  };
  const result = await c.api.set_floor_plan(command);
  assert.equal(result.persistence, 'saved');
  assert.equal(c.state().areaMeasurements, undefined);
  assert.equal(c.state().architecture!.wallSegments!.length, 5);
  assert.equal(c.state().architecture!.rooms!.length, 2);
  assert.equal(c.state().architecture!.ceilingHeight, 2500);
  assert.equal(c.state().furniture!.find((f) => f.id === 'bedroom-door')!.cx, 4000);
  assert.equal(c.state().furniture!.find((f) => f.id === 'living-window')!.sections, 3);
  assert.deepEqual(await c.api.set_floor_plan(command), result);
  assert.equal(c.history.undoCount, 1);
  await c.api.undo_agent_batch({ expectedRevision: result.revision });
  assert.deepEqual(c.state(), before);
});
test('architecture batches edit rooms, angled walls, openings and measurements atomically', async () => {
  const c = fixture();
  const areas = [
    [
      [0, 0],
      [1000, 0],
      [1000, 1000],
      [0, 1000],
    ],
  ];
  await c.api.set_floor_plan({ requestId: 'start', expectedRevision: 0, floorPlan });
  await c.api.apply_batch(
    c.batch(
      [
        {
          type: 'updateWall',
          id: 'partition',
          patch: { start: { x: 4200, y: 0 }, end: { x: 4200, y: 6000 } },
        },
        { type: 'updateOpening', id: 'bedroom-door', patch: { offset: 3500, width: 1000 } },
        {
          type: 'updateRoom',
          id: 'bedroom',
          patch: {
            poly: [
              [4300, 100],
              [7900, 100],
              [7900, 5900],
              [4300, 5900],
            ],
            mat: 'tile',
          },
        },
        {
          type: 'addWall',
          wall: {
            id: 'angled',
            start: { x: 1000, y: 1000 },
            end: { x: 2000, y: 2000 },
            thickness: 100,
            height: 2500,
          },
        },
        { type: 'updateArchitecture', patch: { ceilingHeight: 2600 } },
        { type: 'setMeasurements', measurements: [{ a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } }] },
        { type: 'setAreaMeasurements', areas },
      ] as Operation[],
      'edit-architecture',
    ),
  );
  const door = c.state().furniture!.find((f) => f.id === 'bedroom-door')!;
  assert.equal(door.cx, 4200);
  assert.equal(door.cy, 3500);
  assert.equal(door.w, 1000);
  assert.equal(c.state().architecture!.rooms!.find((r) => r.id === 'bedroom')!.poly![0]![0], 4300);
  assert.equal(c.state().architecture!.rooms!.find((r) => r.id === 'bedroom')!.mat, 'tile');
  assert.ok(c.state().architecture!.angledWalls!.some((w) => w.id === 'angled'));
  assert.equal(c.state().measures!.length, 1);
  assert.deepEqual((c.api.get_project() as { project: Project }).project.areaMeasurements, areas);
  const before = structuredClone(c.state());
  assert.throws(
    () =>
      c.api.apply_batch(
        c.batch([{ type: 'removeWall', id: 'partition' } as Operation], 'bad-remove'),
      ),
    /attached openings/,
  );
  assert.throws(
    () =>
      c.api.apply_batch(
        c.batch(
          [{ type: 'updateWall', id: 'north', patch: { end: { x: 100, y: 0 } } } as Operation],
          'bad-short',
        ),
      ),
    /extends beyond/,
  );
  assert.deepEqual(c.state(), before);
  await c.api.apply_batch(
    c.batch(
      [
        { type: 'removeWall', id: 'partition', removeOpenings: true },
        { type: 'removeRoom', id: 'bedroom' },
      ] as Operation[],
      'remove-architecture',
    ),
  );
  assert.ok(!c.state().furniture!.some((f) => f.id === 'bedroom-door'));
  assert.ok(!Object.hasOwn(c.state().rooms!, 'bedroom'));
});
test('project replacement preserves native content, rejects malformed geometry and respects conflicts', async () => {
  const c = fixture();
  await c.api.set_floor_plan({ requestId: 'start', expectedRevision: 0, floorPlan });
  const project = structuredClone(c.state());
  project.furniture = [];
  const request = { requestId: 'replace', expectedRevision: 1, project };
  const result = await c.api.replace_project(request);
  assert.equal(c.state().furniture!.length, 0);
  assert.deepEqual(await c.api.replace_project(request), result);
  const invalid = structuredClone(project);
  invalid.architecture!.wallSegments![0]!.start.x = 'bad' as never;
  assert.throws(() =>
    c.api.replace_project({
      ...request,
      requestId: 'invalid',
      expectedRevision: result.revision,
      project: invalid,
    }),
  );
  assert.throws(() => c.api.replace_project({ ...request, requestId: 'stale' }), {
    code: 'REVISION_CONFLICT',
  });
  await c.api.undo_agent_batch({ expectedRevision: result.revision });
  assert.equal(c.state().furniture!.length, 2);
});
test('invalid polygons, duplicate IDs and invalid openings leave the entire floor plan unchanged', () => {
  const c = fixture(),
    before = structuredClone(c.state());
  for (const plan of [
    { ...floorPlan, walls: [floorPlan.walls[0], floorPlan.walls[0]] },
    {
      ...floorPlan,
      rooms: [
        {
          ...floorPlan.rooms[0],
          poly: [
            [0, 0],
            [100, 0],
            [200, 0],
          ],
        },
      ],
    },
    { ...floorPlan, openings: [{ ...floorPlan.openings[0], wallId: 'missing' }] },
    { ...floorPlan, openings: [{ ...floorPlan.openings[0], offset: 50 }] },
  ] as FloorPlanFixture[])
    assert.throws(() =>
      c.api.set_floor_plan({ requestId: 'invalid-plan', expectedRevision: 0, floorPlan: plan }),
    );
  assert.deepEqual(c.state(), before);
});
test('agent proposals are validated, wait for approval and commit as one undoable step', async () => {
  const c = fixture();
  assert.throws(
    () =>
      c.api.propose_batch({
        ...c.batch([{ type: 'removeFurniture', id: 'missing' } as Operation], 'bad-proposal'),
        rationale: 'Remove clutter',
      }),
    { code: 'NOT_FOUND' },
  );
  const input = { ...c.batch([add], 'proposal-1'), rationale: 'Adds seating for guests' };
  const proposal = c.api.propose_batch(input) as Proposal;
  assert.equal(proposal.status, 'pending');
  assert.equal(proposal.author, null);
  const authored = c.api.propose_batch(
    { ...c.batch([add], 'proposal-authored'), rationale: 'Adds seating' },
    { author: 'Studio assistant' },
  ) as Proposal;
  assert.equal(authored.author, 'Studio assistant');
  await c.api.review_proposal({ id: authored.id, decision: 'reject' });
  assert.deepEqual(c.api.propose_batch(input), proposal);
  assert.equal(c.state().furniture!.length, 0);
  assert.equal(c.history.undoCount, 0);
  assert.deepEqual(
    (c.api.get_insights() as Insights).proposals
      .filter((value) => value.status === 'pending')
      .map((value) => [value.id, value.rationale]),
    [[proposal.id, 'Adds seating for guests']],
  );
  const approved = await c.api.review_proposal({ id: proposal.id, decision: 'approve' });
  assert.equal(approved.status, 'approved');
  assert.equal(approved.persistence, 'saved');
  assert.equal(c.state().furniture!.length, 1);
  assert.equal(c.history.undoCount, 1);
  await assert.rejects(c.api.review_proposal({ id: proposal.id, decision: 'approve' }), {
    code: 'PROPOSAL_CLOSED',
  });
  await c.api.undo_agent_batch({ expectedRevision: approved.revision! });
  assert.equal(c.state().furniture!.length, 0);
});
test('stale, rejected and excess proposals never change the project', async () => {
  const c = fixture();
  const rename = { type: 'updateRoom', id: 'living', patch: { name: 'Lounge' } } as Operation;
  const stale = c.api.propose_batch({
    ...c.batch([rename], 'stale'),
    rationale: 'Clearer name',
  }) as Proposal;
  const independent = c.api.propose_batch({
    ...c.batch([add], 'independent'),
    rationale: 'Adds seating',
  }) as Proposal;
  c.manualEdit();
  const statuses = Object.fromEntries(
    (c.api.get_insights() as Insights).proposals.map((value) => [value.id, value.status]),
  );
  assert.equal(statuses[stale.id], 'stale');
  assert.equal(statuses[independent.id], 'pending');
  await c.api.review_proposal({ id: independent.id, decision: 'reject' });
  await assert.rejects(c.api.review_proposal({ id: stale.id, decision: 'approve' }), {
    code: 'PROPOSAL_CLOSED',
  });
  assert.throws(
    () =>
      c.api.propose_batch({
        ...c.batch([rename], 'stale'),
        rationale: 'Different reason',
      }),
    { code: 'REQUEST_ID_REUSED' },
  );
  const open = Array.from(
    { length: 5 },
    (_, index) =>
      c.api.propose_batch({
        ...c.batch([add], `open-${index}`),
        rationale: 'Adds seating',
      }) as Proposal,
  );
  assert.throws(
    () => c.api.propose_batch({ ...c.batch([add], 'open-5'), rationale: 'Adds seating' }),
    { code: 'PROPOSAL_LIMIT' },
  );
  const rejected = await c.api.review_proposal({ id: open[0]!.id, decision: 'reject' });
  assert.equal(rejected.status, 'rejected');
  c.api.propose_batch({ ...c.batch([add], 'open-5'), rationale: 'Adds seating' });
  assert.equal(c.state().furniture!.length, 0);
  assert.equal(c.history.undoCount, 0);
});
test('room types and dismissed suggestions are validated project edits', async () => {
  const c = fixture();
  await c.api.apply_batch(
    c.batch(
      [{ type: 'updateRoom', id: 'living', patch: { use: 'office' } } as Operation],
      'room-use',
    ),
  );
  assert.equal(c.state().rooms!.living!.use, 'office');
  assert.throws(
    () =>
      c.api.apply_batch(
        c.batch(
          [{ type: 'updateRoom', id: 'living', patch: { use: 'garage' } } as never],
          'bad-use',
        ),
      ),
    (error) => (error as CodedError).name === 'ZodError',
  );
  await c.api.apply_batch(
    c.batch([{ type: 'updateRoom', id: 'living', patch: { use: null } } as Operation], 'auto-use'),
  );
  assert.equal(Object.hasOwn(c.state().rooms!.living!, 'use'), false);
  await c.api.apply_batch(
    c.batch(
      [{ type: 'setDismissedInsights', ids: ['bathroom.ventilation:bath'] } as Operation],
      'dismiss',
    ),
  );
  assert.deepEqual(c.state().insights!.dismissed, ['bathroom.ventilation:bath']);
  const insights = c.api.get_insights() as Insights;
  assert.equal(insights.revision, 3);
  assert.equal(insights.advisory.includes('building-code'), true);
});
test('approving one proposal leaves proposals that touch other objects approvable', async () => {
  const c = fixture();
  const seating = c.api.propose_batch({
    ...c.batch([add], 'seating'),
    rationale: 'Adds seating',
  }) as Proposal;
  const floor = c.api.propose_batch({
    ...c.batch(
      [{ type: 'updateRoom', id: 'living', patch: { mat: 'tile' } } as Operation],
      'floor',
    ),
    rationale: 'Easier to clean',
  }) as Proposal;
  const rename = c.api.propose_batch({
    ...c.batch(
      [{ type: 'updateRoom', id: 'living', patch: { name: 'Lounge' } } as Operation],
      'rename',
    ),
    rationale: 'Clearer name',
  }) as Proposal;
  await c.api.review_proposal({ id: seating.id, decision: 'approve' });
  const approved = await c.api.review_proposal({ id: floor.id, decision: 'approve' });
  assert.equal(approved.status, 'approved');
  assert.equal(c.state().furniture!.length, 1);
  assert.equal(c.state().rooms!.living!.mat, 'tile');
  assert.equal(c.history.undoCount, 2);
  assert.equal(
    (c.api.get_insights() as Insights).proposals.find((value) => value.id === rename.id)!.status,
    'stale',
  );
});

test('a held pointer blocks agent edits but not the edit the user is committing', async () => {
  const { api, batch, holdPointer, setBusy } = fixture();
  const edit = (id: string) =>
    batch([{ type: 'updateRoom', id: 'living', patch: { name: id } }], id);
  holdPointer(true);
  await assert.rejects(async () => api.apply_batch(edit('agent')), { code: 'BUSY' });
  assert.equal((await api.apply_batch(edit('user'), { origin: 'user' })).revision, 1);
  setBusy(true);
  await assert.rejects(async () => api.apply_batch(edit('drag'), { origin: 'user' }), {
    code: 'BUSY',
  });
});
