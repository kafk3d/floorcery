import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectInsights } from '../src/insights/insightEngine.ts';
import type { Furniture, Point, Project, Room, RoomSettings, Wall } from '../src/types/project.ts';

const wall = (id: string, start: Point, end: Point) =>
  ({
    id,
    start,
    end,
    thickness: 100,
    height: 2800,
    type: 'partition',
  }) as Wall;
const box = (skip: string[] = []): Wall[] =>
  (
    [
      ['north', { x: 0, y: 0 }, { x: 4000, y: 0 }],
      ['east', { x: 4000, y: 0 }, { x: 4000, y: 3000 }],
      ['south', { x: 4000, y: 3000 }, { x: 0, y: 3000 }],
      ['west', { x: 0, y: 3000 }, { x: 0, y: 0 }],
    ] as [string, Point, Point][]
  )
    .filter(([id]) => !skip.includes(id))
    .map(([id, start, end]) => wall(id, start, end));
const room = {
  id: 'kitchen',
  name: 'Kitchen',
  poly: [
    [50, 50],
    [3950, 50],
    [3950, 2950],
    [50, 2950],
  ],
} as Room;
const plan = ({
  walls = box(),
  furniture = [],
  roomSettings = {},
}: {
  walls?: Wall[];
  furniture?: Furniture[];
  roomSettings?: Partial<RoomSettings>;
} = {}) =>
  ({
    furniture,
    rooms: { kitchen: { name: 'Kitchen', mat: 'wood', ...roomSettings } },
    architecture: { walls: [], angledWalls: walls, rooms: [room] },
  }) as Project;
const enclosed = (project: Project) =>
  collectInsights(project).insights.filter((insight) => insight.rule === 'rooms.enclosed');

test('a room closed by walls with no door or opening is named', () => {
  const found = enclosed(plan());
  assert.equal(found.length, 1);
  assert.equal(found[0].roomId, 'kitchen');
  assert.equal(found[0].severity, 'warning');
});
test('a door in the room wall lets people in', () =>
  assert.deepEqual(
    enclosed(
      plan({
        furniture: [{ id: 'door', type: 'dooropen', cx: 2000, cy: 3000, w: 900, d: 100, rot: 0 }],
      }),
    ),
    [],
  ));
test('a doorway without a door leaf counts as an opening', () =>
  assert.deepEqual(
    enclosed(
      plan({
        furniture: [{ id: 'doorway', type: 'doorway', cx: 0, cy: 1500, w: 900, d: 100, rot: 90 }],
      }),
    ),
    [],
  ));
test('an open side with no wall is an open-plan boundary', () =>
  assert.deepEqual(enclosed(plan({ walls: box(['east']) })), []));
test('a balcony is not expected to have a door', () =>
  assert.deepEqual(enclosed(plan({ roomSettings: { use: 'balcony' } })), []));
