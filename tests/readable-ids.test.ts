import { test } from 'node:test';
import assert from 'node:assert/strict';
import template from '../src/templates/two-storey-townhouse.json' with { type: 'json' };
import { MATS } from '../src/data/catalog.ts';
import { catalog } from '../src/services/catalogIndex.ts';
import { createEditorApi, prepareBatch, type EditorApiOptions } from '../src/editor/editorApi.ts';
import { validateProject } from '../src/services/projectValidation.ts';
import { levelObjectIds } from '../src/architecture/core/levels.ts';
import { roomUses } from '../src/insights/roomUses.ts';
import { tidyIds } from '../src/editor/tidyIds.ts';
import { idPrefix, idWords, isOpaqueId, readableId, usedIds } from '../src/models/readableIds.ts';
import type { LegacyWall, Project } from '../src/types/project.ts';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const colours = [
  'amber',
  'coral',
  'ruby',
  'ivory',
  'olive',
  'plum',
  'sage',
  'teal',
  'indigo',
  'crimson',
  'mint',
  'fawn',
  'salmon',
  'cream',
  'sand',
  'charcoal',
  'white',
  'black',
  'grey',
  'gray',
  'brown',
];
const woods = ['oak', 'ash', 'pine', 'maple', 'cedar', 'birch', 'walnut', 'cherry', 'teak', 'elm'];
const stones = ['marble', 'granite', 'slate', 'onyx', 'quartz', 'jade', 'stone', 'bamboo'];

test('id words are short, unique and never clash with types, materials, rooms or colours', () => {
  assert.ok(idWords.length >= 200);
  assert.equal(new Set(idWords).size, idWords.length);
  const banned = new Set([
    ...colours,
    ...woods,
    ...stones,
    ...roomUses,
    ...catalog.map((item) => item.type),
    ...Object.keys(MATS),
    ...Object.values(MATS).flatMap((material) =>
      String(material.name || '')
        .toLowerCase()
        .split(/[^a-z]+/),
    ),
  ]);
  for (const word of idWords) {
    assert.match(word, /^[a-z]{3,9}$/, word);
    assert.ok(!banned.has(word), word);
  }
});

test('readable ids join a type prefix and a word without repeating a used id', () => {
  assert.equal(idPrefix('windowbuilt'), 'window');
  assert.equal(idPrefix('doorentry'), 'door');
  assert.equal(idPrefix('stair-spiral'), 'stair');
  assert.equal(idPrefix('coffeetable'), 'coffeetable');
  assert.equal(idPrefix(''), 'item');
  const used = new Set<string>();
  for (let i = 0; i < idWords.length + 5; i++) {
    const id = readableId('sofa', used, () => 0);
    assert.ok(!used.has(id));
    assert.match(id, /^sofa-[a-z]+(-\d+)?$/);
    used.add(id);
  }
  assert.ok(used.has(`sofa-${idWords[0]}-2`));
  assert.equal(isOpaqueId('fmjx3k2pq7'), true);
  assert.equal(isOpaqueId('f-0d5e8f7a-1b2c-4d3e-8f9a-0b1c2d3e4f5a'), true);
  assert.equal(isOpaqueId('wall-0d5e8f7a-1b2c-4d3e-8f9a-0b1c2d3e4f5a'), true);
  assert.equal(isOpaqueId('f-kz7-washer'), true);
  assert.equal(isOpaqueId('wall-19aeaddd01cd872d'), true);
  assert.equal(isOpaqueId('39928b9d-ea03-5137-991b-c7c7046e2a43'), true);
  assert.equal(isOpaqueId('room-39928b9d-ea03-5137-991b-c7c7046e2a43'), true);
  assert.equal(isOpaqueId('sofa-otter'), false);
  assert.equal(isOpaqueId('kitchen-window'), false);
});

test('furniture added without an id gets a readable id unique across levels and references', () => {
  const project = clone(template.project) as unknown as Project;
  project.notes = [
    {
      id: 'note-1',
      target: { kind: 'furniture', id: 'sofa-otter' },
      kind: 'note',
      text: 'Old sofa',
      source: 'occupant',
      attachments: [],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
  ];
  const used = usedIds(project);
  assert.ok(used.has('sofa-otter'));
  assert.ok(used.has('kitchen-window'));
  const sofa = catalog.find((item) => item.type === 'sofa' && item.identity === 'generic')!;
  const { next, created } = prepareBatch(
    {
      requestId: 'readable',
      expectedRevision: 0,
      operations: Array.from({ length: 6 }, (_, index) => ({
        type: 'addFurniture',
        catalogId: sofa.id,
        cx: 1000 + index * 10,
        cy: 1000,
      })),
    },
    project,
    catalog,
    MATS,
  );
  assert.equal(new Set(created).size, 6);
  for (const id of created) {
    assert.match(id, /^sofa-[a-z]+(-\d+)?$/);
    assert.notEqual(id, 'sofa-otter');
  }
  assert.doesNotThrow(() => validateProject(next));
});

test('tidy ids renames opaque ids on every level and remaps every reference', async () => {
  const opaque = {
    'kitchen-window': 'fmjx3k2pq7',
    north: 'wall-0d5e8f7a-1b2c-4d3e-8f9a-0b1c2d3e4f5a',
    staircase: 'f-1a2b3c4d-1b2c-4d3e-8f9a-0b1c2d3e4f5a',
  };
  let text = JSON.stringify(template.project);
  for (const [from, to] of Object.entries(opaque)) text = text.replaceAll(`"${from}"`, `"${to}"`);
  let state = JSON.parse(text) as Project,
    revision = 0;
  state.notes = [
    {
      id: 'note-window',
      target: { kind: 'furniture', id: opaque['kitchen-window'] },
      kind: 'measurement',
      text: 'Opening 1400 mm',
      source: 'measured',
      attachments: [],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'note-wall',
      target: { kind: 'wall', id: opaque.north },
      kind: 'finish',
      text: 'Paint code',
      source: 'document',
      attachments: [],
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
  ];
  state.insights = { dismissed: [`clearance:${opaque.staircase}:sofa`] };
  const upper = state.levels!.find((level) => level.content)!;
  const upperItem = upper.content!.furniture![0]!;
  upperItem.id = 'fmjx3k2pq9';
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    transact(next: Project) {
      state = next;
      revision++;
      return true as boolean;
    },
  } as unknown as EditorApiOptions);
  await api.apply_batch({
    requestId: 'tidy',
    expectedRevision: 0,
    operations: [{ type: 'tidyIds' }],
  });
  const ids = [...levelObjectIds(state).keys()];
  assert.ok(
    ids.every((id) => !isOpaqueId(id)),
    ids.filter(isOpaqueId).join(),
  );
  const window = state.furniture!.find(
    (item) => item.type === 'windowbuilt' && item.name === 'Kitchen window',
  )!;
  assert.match(window.id, /^window-[a-z]+$/);
  const wall = state.architecture!.wallSegments!.find(
    (value) => value.start.y === -125 && value.end.y === -125,
  )!;
  assert.match(wall.id, /^wall-[a-z]+$/);
  assert.equal(window.wallId, wall.id);
  assert.equal((state.notes![0]!.target as { id: string }).id, window.id);
  assert.equal((state.notes![1]!.target as { id: string }).id, wall.id);
  const stair = state.furniture!.find(
    (item) => item.type === 'stair-u' || item.type === 'stair-l' || item.type === 'stair-straight',
  )!;
  assert.match(stair.id, /^stair-[a-z]+$/);
  assert.deepEqual(state.insights!.dismissed, [`clearance:${stair.id}:sofa`]);
  const moved = state.levels!.find((level) => level.content)!.content!.furniture![0]!;
  assert.ok(!isOpaqueId(moved.id));
  assert.doesNotThrow(() => validateProject(state));
  assert.ok(api.get_project_schema().capabilities.includes('readableIds'));
});

test('tidy ids leaves saved quotes and contractor bids as recorded', () => {
  const project = {
    furniture: [{ id: 'fmjx3k2pq7', type: 'sofa', cx: 0, cy: 0, w: 2000, d: 900 }],
    rooms: {},
    quoteSnapshots: [{ id: 'q1', rows: [{ id: 'fmjx3k2pq7' }] }],
    bids: [{ id: 'b1', lines: [{ id: 'fmjx3k2pq7' }] }],
  };
  const renamed = tidyIds(project as unknown as Project);
  assert.equal(renamed.length, 1);
  assert.match(project.furniture[0].id, /^sofa-[a-z]+$/);
  assert.equal(project.quoteSnapshots[0].rows[0].id, 'fmjx3k2pq7');
  assert.equal(project.bids[0].lines[0].id, 'fmjx3k2pq7');
  assert.deepEqual(tidyIds(project as unknown as Project), []);
});

test('new straight walls get readable ids that avoid taken ids and keep existing ones', async () => {
  const { synchronizeWallSegments } =
    await import('../src/architecture/adapters/legacyLayoutAdapter.ts');
  const walls = [
    [0, 0, 4000, 200, 'e'],
    [0, 0, 200, 3000, 'n'],
  ] as LegacyWall[];
  const first = synchronizeWallSegments(walls, [], () => ['wall-otter']);
  for (const wall of first) {
    assert.match(wall.id, /^wall-[a-z]+(-\d+)?$/);
    assert.notEqual(wall.id, 'wall-otter');
  }
  assert.notEqual(first[0].id, first[1].id);
  const next = synchronizeWallSegments([...walls, [3800, 0, 4000, 3000, 'n'] as LegacyWall], first);
  assert.deepEqual(
    next.slice(0, 2).map((wall) => wall.id),
    first.map((wall) => wall.id),
  );
  assert.ok(!first.some((wall) => wall.id === next[2].id));
});
