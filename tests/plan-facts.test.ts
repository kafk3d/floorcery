import { test } from 'node:test';
import assert from 'node:assert/strict';
import template from '../src/templates/two-storey-townhouse.json' with { type: 'json' };
import { MATS } from '../src/data/catalog.ts';
import { createEditorApi } from '../src/editor/editorApi.ts';
import { catalog } from '../src/services/catalogIndex.ts';
import { levelProjects } from '../src/architecture/core/levels.ts';
import { renovationScope } from '../src/estimates/renovationScope.ts';
import { bearing, planFacts, roomFacts } from '../src/insights/planFacts.ts';
import type { Project } from '../src/types/project.ts';

const clone = (value: unknown): Project => JSON.parse(JSON.stringify(value));

test('the kitchen wall with the window is a north-facing exterior side with its openings deducted', () => {
  const kitchen = roomFacts(template.project as unknown as Project, { roomId: 'kitchen' })[0];
  assert.deepEqual(kitchen.sizeMm, [6000, 4200]);
  assert.equal(kitchen.floorM2, 25.2);
  const side = kitchen.sides.find((value) =>
    value.openings.some((opening) => opening.id === 'kitchen-window'),
  )!;
  assert.equal(side.facing, 'N');
  assert.equal(side.planSide, 'top');
  assert.equal(side.kind, 'exterior');
  assert.deepEqual(side.wallIds, ['north']);
  assert.equal(side.lengthMm, 6000);
  assert.equal(side.grossM2, 15.6);
  assert.equal(side.openingsM2, 6.86);
  assert.equal(side.netM2, 8.74);
  const shared = kitchen.sides.find((value) => value.facing === 'S')!;
  assert.equal(shared.kind, 'shared');
  assert.deepEqual(shared.neighbours, ['living']);
});

test('side areas add up to the renovation scope of every room on every level', () => {
  for (const floor of levelProjects(template.project as unknown as Project)) {
    const scope = renovationScope(floor.project).rooms;
    for (const room of roomFacts(template.project as unknown as Project, { levelId: floor.id })) {
      const match = scope.find((value) => value.id === room.id)!;
      assert.equal(room.wallGrossM2, Math.round(match.grossWallM2 * 100) / 100, room.id);
      assert.equal(room.openingsM2, Math.round(match.openingsM2 * 100) / 100, room.id);
      assert.equal(room.skirtingM, Math.round(match.skirtingM * 100) / 100, room.id);
      assert.equal(room.level, floor.id);
    }
  }
});

test('facing follows the plan north while the plan side stays on the drawing', () => {
  const project = clone(template.project);
  project.site = { ...project.site!, north: 90 };
  const side = roomFacts(project, { roomId: 'kitchen' })[0].sides.find((value) =>
    value.openings.some((opening) => opening.id === 'kitchen-window'),
  )!;
  assert.equal(side.planSide, 'top');
  assert.equal(side.facing, 'W');
  assert.equal(bearing({ x: 1, y: 0 }), 90);
  assert.equal(bearing({ x: 0, y: 1 }, 45), 135);
});

test('an opening on a corner is counted on one side only', () => {
  const project: Project = {
    furniture: [
      {
        id: 'corner',
        type: 'windowbuilt',
        cx: 0,
        cy: 100,
        w: 600,
        d: 200,
        rot: 90,
      },
    ],
    rooms: { box: { name: 'Box' } },
    architecture: {
      version: 2,
      ceilingHeight: 2500,
      walls: [],
      windows: [],
      doors: [],
      slides: [],
      rooms: [
        {
          id: 'box',
          poly: [
            [0, 0],
            [3000, 0],
            [3000, 3000],
            [0, 3000],
          ],
        },
      ],
    },
  } as never;
  const room = roomFacts(project)[0];
  assert.equal(room.sides.flatMap((side) => side.openings).length, 1);
  assert.equal(room.sides.filter((side) => side.kind === 'open').length, 4);
});

test('plan facts total each level and the editor API exposes them by room', () => {
  const facts = planFacts(template.project as unknown as Project);
  assert.equal(facts.levels.length, 2);
  assert.equal(
    facts.levels[0].floorM2,
    Math.round(
      facts.rooms
        .filter((room) => room.level === facts.levels[0].id)
        .reduce((sum, room) => sum + room.floorM2, 0) * 100,
    ) / 100,
  );
  const state = clone(template.project);
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => 3,
    getCatalog: () => catalog,
    materials: MATS,
    transact: () => true,
  } as never);
  const result = api.get_room_facts({ roomId: 'kitchen' }) as {
    revision: number;
    rooms: { id: string }[];
  };
  assert.equal(result.revision, 3);
  assert.deepEqual(
    result.rooms.map((room) => room.id),
    ['kitchen'],
  );
  assert.throws(() => api.get_room_facts({ roomId: 'nowhere' }), /Unknown room/);
  assert.ok(api.get_project_schema().capabilities.includes('roomFacts'));
});
