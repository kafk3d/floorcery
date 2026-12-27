import test from 'node:test';
import assert from 'node:assert/strict';
import { netFloorArea } from '../src/insights/netFloorArea.ts';
import type { Room } from '../src/types/project.ts';

const room = (id: string, name: string, width: number, extra: Partial<Room> = {}): Room => ({
  id,
  name,
  mat: 'wood',
  poly: [
    [0, 0],
    [width, 0],
    [width, 2000],
    [0, 2000],
  ],
  ...extra,
});

test('the net floor area is also given without balconies when the plan has one', () => {
  const home = [room('living', 'Living', 10000), room('bed', 'Bedroom', 5000)];
  assert.deepEqual(netFloorArea(home), { total: 30, withoutBalconies: null });
  assert.deepEqual(netFloorArea([]), { total: 0, withoutBalconies: null });
  assert.deepEqual(
    netFloorArea([...home, room('r1', 'Balcony', 2000), room('r2', 'Terrace', 3000)]),
    { total: 40, withoutBalconies: 30 },
  );
});

test('the use chosen for a room decides whether it is a balcony', () => {
  const rooms = [room('living', 'Living', 10000), room('r1', 'Balcon', 2000)];
  assert.equal(netFloorArea(rooms).withoutBalconies, null);
  assert.equal(netFloorArea(rooms, { r1: { use: 'balcony' } }).withoutBalconies, 20);
  const named = [rooms[0], room('r1', 'Balcony', 2000)];
  assert.equal(netFloorArea(named, { r1: { use: 'office' } }).withoutBalconies, null);
  assert.equal(netFloorArea(named, { r1: { name: 'Winter garden' } }).withoutBalconies, null);
});

test('rooms left out of the total stay out of both figures', () => {
  const rooms = [
    room('living', 'Living', 10000),
    room('bay', 'Bay window', 500, { counted: false }),
    room('r1', 'Balcony', 2000, { counted: false }),
  ];
  assert.deepEqual(netFloorArea(rooms), { total: 20, withoutBalconies: null });
});
