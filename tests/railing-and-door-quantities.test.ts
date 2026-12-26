import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareBatch } from '../src/editor/editorApi.ts';
import type { BatchInput } from '../src/editor/editorApi.ts';
import { renovationScope } from '../src/estimates/renovationScope.ts';
import { roomFacts } from '../src/insights/planFacts.ts';
import type { LegacyWallKind, Project } from '../src/types/project.ts';

const plan = (north: LegacyWallKind = 'n', doorHeight?: number): Project => ({
  layoutType: 'empty',
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [],
  architecture: {
    version: 2,
    ceilingHeight: 2700,
    walls: [
      [0, -100, 4000, 0, north],
      [0, 3000, 4000, 3100, 'n'],
      [-100, 0, 0, 3000, 'n'],
      [4000, 0, 4100, 3000, 'n'],
    ],
    angledWalls: [],
    windows: [],
    slides: [],
    doors: [
      {
        rect: [1000, 3000, 1900, 3100],
        h: [1000, 3000],
        c: [1, 0],
        o: [0, 1],
        len: 900,
        ...(doorHeight ? { height: doorHeight } : {}),
      },
    ],
    rooms: [
      {
        id: 'room',
        name: 'Room',
        mat: 'walnut',
        at: [2000, 1500],
        poly: [
          [0, 0],
          [4000, 0],
          [4000, 3000],
          [0, 3000],
        ],
      },
    ],
  },
});
const near = (actual: number, expected: number): void =>
  assert.ok(Math.abs(actual - expected) < 0.02, `${actual} differs from ${expected}`);
const apply = (project: Project, operation: Record<string, unknown>): Project =>
  prepareBatch(
    {
      requestId: 'railing',
      expectedRevision: 0,
      label: 'Railing',
      operations: [operation],
    } as unknown as BatchInput,
    project,
    [],
    { walnut: { name: 'Walnut' } } as never,
  ).next;

test('a taller door takes more wall out of the estimate and the room facts', () => {
  const usual = plan(),
    tall = plan('n', 2700);
  near(renovationScope(usual).rooms[0].wallPaintM2, 37.8 - 0.9 * 2.1);
  near(renovationScope(tall).rooms[0].wallPaintM2, 37.8 - 0.9 * 2.7);
  const [room] = roomFacts(tall);
  near(room.wallNetM2, renovationScope(tall).rooms[0].wallPaintM2);
  assert.equal(room.sides.flatMap((side) => side.openings)[0].heightMm, 2700);
});

test('a railing has no wall to paint and no skirting', () => {
  const project = plan('railing'),
    [scope] = renovationScope(project).rooms,
    [facts] = roomFacts(project);
  near(scope.wallPaintM2, 10 * 2.7 - 0.9 * 2.1);
  near(scope.skirtingM, 10 - 0.9);
  near(scope.perimeterM, 14);
  near(facts.wallNetM2, scope.wallPaintM2);
  near(facts.skirtingM, scope.skirtingM);
  assert.equal(facts.sides.filter((side) => side.grossM2 === 0).length, 1);
});

test('a demolished railing no longer reduces the wall area', () => {
  const project = { ...plan('railing'), demolished: ['w0'] };
  near(renovationScope(project).rooms[0].wallPaintM2, roomFacts(project)[0].wallNetM2);
});

test('doors and windows are refused on a railing', () => {
  const wall = {
    id: 'rail',
    start: { x: 0, y: 6000 },
    end: { x: 4000, y: 6000 },
    thickness: 100,
    height: 1100,
  };
  const opening = { id: 'gate', wallId: 'rail', offset: 2000, width: 900, type: 'door' };
  const refused = { code: 'INVALID_OPENING' };
  const railing = apply(plan(), { type: 'addWall', wall: { ...wall, type: 'railing' } });
  assert.throws(() => apply(railing, { type: 'addOpening', opening }), refused);
  const low = apply(apply(plan(), { type: 'addWall', wall: { ...wall, type: 'low' } }), {
    type: 'addOpening',
    opening,
  });
  assert.throws(
    () => apply(low, { type: 'updateWall', id: 'rail', patch: { type: 'railing' } }),
    refused,
  );
});
