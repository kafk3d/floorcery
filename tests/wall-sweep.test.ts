import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createEditorApi } from '../src/editor/editorApi.ts';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import { catalog, MATS } from '../src/services/catalogIndex.ts';
import { levelProjects } from '../src/architecture/core/levels.ts';
import { projectWalls } from '../src/editor/projectGeometry.ts';
import { roomsOutOfStep } from '../src/architecture/core/roomDetection.ts';
import type { BatchResult, EditorApi, EditorApiOptions } from '../src/editor/editorApi.ts';
import type { Point, Polygon, Project, Room, Wall } from '../src/types/project.ts';

const templateNames = readdirSync(new URL('../src/templates/', import.meta.url)).filter((name) =>
  name.endsWith('.json'),
);
const templateProject = (name: string): Project =>
  JSON.parse(readFileSync(new URL(`../src/templates/${name}`, import.meta.url), 'utf8')).project;
const REFUSALS: Set<string> = new Set([
  'ROOM_WOULD_BE_LOST',
  'ROOM_OUT_OF_STEP',
  'INVALID_OPENING',
  'INVALID_WALL',
]);
const distancesFor = (index: number): number[] => (index % 3 === 0 ? [100, 300, 900] : [100]);

function open(project: Project): { api: EditorApi; state: () => Project; revision: () => number } {
  const history = createHistoryManager<Project>();
  let state: Project = structuredClone(project);
  let revision = 1;
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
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
  return { api, state: () => state, revision: () => revision };
}

const axisAligned = (wall: Wall): boolean =>
  Math.abs(wall.start.x - wall.end.x) < 0.5 || Math.abs(wall.start.y - wall.end.y) < 0.5;
const same = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 0.5;
const length = (wall: Wall): number =>
  Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
const polyArea = (poly: Polygon): number =>
  Math.abs(
    poly.reduce((sum, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) / 2;
const rooms = (project: Project): Room[] =>
  (project.architecture?.rooms || []).filter((room) => Array.isArray(room.poly));
function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
const touches = (room: Room, walls: Wall[]): boolean =>
  room.poly.some(([x, y]) =>
    walls.some((w) => segmentDistance({ x, y }, w.start, w.end) <= w.thickness / 2 + 30),
  );

for (const name of templateNames) {
  test(`every wall of ${name} moves both ways without breaking the plan`, async () => {
    const project = templateProject(name);
    const levels = levelProjects(project);
    const baseline = new Map<string, string[]>(
      levels.map((level): [string, string[]] => [
        level.id,
        roomsOutOfStep(level.project).map((r) => r.id),
      ]),
    );
    for (const level of levels)
      for (const [index, wall] of projectWalls(level.project).entries())
        for (const distance of distancesFor(index))
          for (const sign of [1, -1]) {
            const moveBy = sign * distance;
            const label = `${name} ${level.id} ${wall.id} ${moveBy}`;
            const session = open(project);
            const before = JSON.stringify(session.state());
            const revision = session.revision();
            let result: BatchResult;
            try {
              result = await session.api.apply_batch({
                requestId: `sweep-${level.id}-${wall.id}-${moveBy}-${name}`.replace(
                  /[^a-zA-Z0-9:_-]/g,
                  'x',
                ),
                expectedRevision: 1,
                operations: [
                  {
                    type: 'moveWall',
                    id: wall.id,
                    distance: moveBy,
                    ...(levels.length > 1 ? { levelId: level.id } : {}),
                  },
                ],
              });
            } catch (error) {
              if (distance === 100 || !REFUSALS.has((error as { code: string }).code)) throw error;
              assert.equal(
                JSON.stringify(session.state()),
                before,
                `${label}: refused move changed the project`,
              );
              assert.equal(
                session.revision(),
                revision,
                `${label}: refused move advanced the revision`,
              );
              continue;
            }
            assert.equal(result.changed, true, label);
            assert.ok(
              (result.movedWalls || []).includes(wall.id) ||
                (result.stretchedWalls || []).includes(wall.id),
              `${label} reports the wall`,
            );
            const after = session.state();
            const afterLevel = levelProjects(after).find((l) => l.id === level.id)!.project;
            const oldWalls = new Map<string, Wall>(
              projectWalls(level.project).map((w): [string, Wall] => [w.id, w]),
            );
            const newWalls = projectWalls(afterLevel);
            const changedWalls = newWalls.filter((w) => {
              const old = oldWalls.get(w.id);
              return old && !(same(old.start, w.start) && same(old.end, w.end));
            });
            for (const w of newWalls) {
              const old = oldWalls.get(w.id);
              if (old && axisAligned(old))
                assert.ok(axisAligned(w), `${label}: wall ${w.id} turned slanted`);
            }
            assert.deepEqual(
              rooms(afterLevel)
                .map((room) => room.id)
                .sort(),
              rooms(level.project)
                .map((room) => room.id)
                .sort(),
              `${label}: room IDs changed`,
            );
            const newlyOut = roomsOutOfStep(afterLevel)
              .map((r) => r.id)
              .filter((id) => !baseline.get(level.id)!.includes(id));
            assert.deepEqual(newlyOut, [], `${label}: rooms out of step`);
            const oldRooms = new Map<string, Room>(
              rooms(level.project).map((r): [string, Room] => [r.id, r]),
            );
            const newRooms = rooms(afterLevel);
            for (const room of newRooms) {
              const old = oldRooms.get(room.id);
              if (!old) continue;
              const unchanged = JSON.stringify(old.poly) === JSON.stringify(room.poly);
              const beforeWalls = changedWalls.map((w) => oldWalls.get(w.id)!);
              assert.ok(
                unchanged || touches(old, beforeWalls),
                `${label}: room ${room.id} changed without touching the moved run`,
              );
            }
            const floorAndWalls = (project: Project): number =>
              rooms(project).reduce((sum, r) => sum + polyArea(r.poly), 0) +
              projectWalls(project).reduce((sum, w) => sum + length(w) * w.thickness, 0);
            const swept =
              (Math.abs(moveBy) / 1000) *
              (changedWalls.reduce((sum, w) => sum + length(w), 0) / 1000 + 0.5);
            const delta = Math.abs(floorAndWalls(afterLevel) - floorAndWalls(level.project)) / 1e6;
            assert.ok(delta <= swept + 0.01, `${label}: floor and wall area moved ${delta} m2`);
            await session.api.undo_agent_batch({ expectedRevision: session.revision() });
            assert.equal(
              JSON.stringify(session.state()),
              before,
              `${label}: undo restores the project`,
            );
          }
  });
}

test('moving a balcony side wall by 300 mm keeps the living room', async () => {
  const session = open(templateProject('walk-through-flat.json'));
  const living = levelProjects(
    templateProject('walk-through-flat.json'),
  )[0].project.architecture!.rooms!.find((room) => room.id === 'living');
  const result = await session.api.apply_batch({
    requestId: 'balcony-west-300',
    expectedRevision: 1,
    operations: [{ type: 'moveWall', id: 'balcony-west', distance: 300 }],
  });
  assert.equal(result.changed, true);
  const rooms = session.state().architecture!.rooms!;
  assert.deepEqual(rooms.map((room) => room.id).sort(), [
    'balcony',
    'bathroom',
    'bedroom',
    'hall',
    'kitchen',
    'living',
  ]);
  assert.deepEqual(rooms.find((room) => room.id === 'living')!.poly, living!.poly);
});

test('a balcony wall moved -900 mm across its room is refused and nothing changes', async () => {
  const session = open(templateProject('walk-through-flat.json'));
  const before = JSON.stringify(session.state());
  await assert.rejects(
    async () =>
      session.api.apply_batch({
        requestId: 'balcony-front-minus-900',
        expectedRevision: 1,
        operations: [{ type: 'moveWall', id: 'balcony-front', distance: -900 }],
      }),
    (error: { code: string; message: string }) => {
      assert.equal(error.code, 'ROOM_WOULD_BE_LOST');
      assert.match(error.message, /Balcony \(balcony\)/);
      assert.match(error.message, /removeRoom/);
      return true;
    },
  );
  assert.equal(JSON.stringify(session.state()), before);
  assert.equal(session.revision(), 1);
});
