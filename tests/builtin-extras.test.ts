import test from 'node:test';
import assert from 'node:assert/strict';
import { builtinExtras, builtinExtrasKey, edgeDistance } from '../src/models/builtinExtras.ts';
import type { Furniture } from '../src/types/project.ts';

const table = { id: 't', type: 'table', cx: 3000, cy: 2000, w: 1400, d: 800, rot: 0 };
const chair = (
  id: string,
  cx: number,
  cy: number,
  rot: number = 0,
): Pick<Furniture, 'id' | 'type' | 'cx' | 'cy' | 'w' | 'd' | 'rot'> => ({
  id,
  type: 'chair',
  cx,
  cy,
  w: 500,
  d: 500,
  rot,
});
const stand = { id: 's', type: 'tvstand', cx: 3600, cy: 1600, w: 1800, d: 400, rot: 270 };
const tv = { id: 'tv', type: 'tv', cx: 3460, cy: 1600, w: 1230, d: 80, rot: 270 };

test('a bare table keeps its built-in seats', () => {
  assert.deepEqual(builtinExtras(table, [table]), { seats: true });
});

test('a chair within about 700 mm of the table edge replaces the built-in seats', () => {
  assert.deepEqual(builtinExtras(table, [table, chair('c', 3000, 2000 + 400 + 250 + 650)]), {
    seats: false,
  });
  assert.deepEqual(builtinExtras(table, [table, chair('c', 3000, 2000 + 400 + 250 + 750)]), {
    seats: true,
  });
});

test('moving a chair away from the table restores the built-in seats', () => {
  const near = chair('c', 3000, 3000);
  assert.equal(builtinExtras(table, [table, near]).seats, false);
  assert.equal(builtinExtras(table, [table, { ...near, cy: 4500 }]).seats, true);
});

test('stools and benches count as seating, other types do not', () => {
  const near = { ...chair('x', 3000, 2000 + 400 + 250 + 300), type: 'stool' };
  assert.equal(builtinExtras(table, [table, near]).seats, false);
  assert.equal(builtinExtras(table, [table, { ...near, type: 'bench' }]).seats, false);
  assert.equal(builtinExtras(table, [table, { ...near, type: 'sofa' }]).seats, true);
});

test('edge distance follows the rotation of the host', () => {
  const rotated = { ...table, rot: 90 };
  const beside = chair('c', 3000 + 400 + 250 + 200, 2000);
  assert.ok(Math.abs(edgeDistance(rotated, beside) - 200) < 1e-6);
  assert.equal(edgeDistance(table, chair('c', 3000, 2000)), 0);
  assert.equal(edgeDistance(table, chair('c', 3000 + 700 + 250 + 100, 2000)), 100);
});

test('a separate TV inside 900 mm removes the built-in screen of a TV stand', () => {
  assert.deepEqual(builtinExtras(stand, [stand, tv]), { screen: false });
  assert.deepEqual(builtinExtras(stand, [stand]), { screen: true });
  assert.deepEqual(builtinExtras(stand, [stand, { ...tv, cx: 3600 - 1200 }]), { screen: true });
});

test('a dresser loses its built-in stool only when a seat stands in front of it', () => {
  const dresser = { id: 'd', type: 'dresser', cx: 1000, cy: 1000, w: 1000, d: 450, rot: 0 };
  assert.deepEqual(builtinExtras(dresser, [dresser, chair('c', 1000, 1000 + 225 + 250 + 200)]), {
    seat: false,
  });
  assert.deepEqual(builtinExtras(dresser, [dresser]), { seat: true });
});

test('other item types have no built-in extras to decide', () => {
  assert.deepEqual(builtinExtras({ type: 'desk', w: 1, d: 1, cx: 0, cy: 0 }, []), {});
  assert.deepEqual(builtinExtras(null as never, []), {});
});

test('the extras key changes only when a decision flips', () => {
  const before = builtinExtrasKey([table, stand, tv]);
  assert.notEqual(builtinExtrasKey([table, chair('c', 3000, 3000), stand, tv]), before);
  assert.equal(
    builtinExtrasKey([table, chair('c', 3000, 4000), stand, tv]),
    builtinExtrasKey([table, chair('c', 3000, 4100), stand, tv]),
  );
});
