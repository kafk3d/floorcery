import test from 'node:test';
import assert from 'node:assert/strict';
import { isWalkThrough, openingLeaves, solidSpans } from '../src/architecture/core/walkOpenings.ts';

test('doors and floor-level windows are walk-through, windows with a parapet are not', () => {
  assert.equal(isWalkThrough({ type: 'door', w: 900 }), true);
  assert.equal(
    isWalkThrough({ type: 'windowslide', w: 2400, sillHeight: 0, windowHeight: 2150 }),
    true,
  );
  assert.equal(isWalkThrough({ type: 'windowwide', w: 1800 }), true);
  assert.equal(isWalkThrough({ type: 'windowslide', w: 2400 }), false);
  assert.equal(isWalkThrough({ type: 'window', w: 1200, sillHeight: 0, windowHeight: 900 }), false);
  assert.equal(isWalkThrough({ type: 'window', w: 400, sillHeight: 0, windowHeight: 2150 }), false);
});

test('a wall stays solid except at its openings, with jambs that end flush', () => {
  assert.deepEqual(solidSpans(5000, 300, []), [{ start: 0, end: 5000, thickness: 300 }]);
  assert.deepEqual(solidSpans(5000, 300, [{ start: 3000, end: 4000 }]), [
    { start: 0, end: 2850, thickness: 300 },
    { start: 4150, end: 5000, thickness: 300 },
  ]);
  assert.deepEqual(solidSpans(5000, 300, [{ start: -100, end: 5100 }]), []);
});

test('a pier narrower than the wall never reaches into the openings beside it', () => {
  const [, pier] = solidSpans(5000, 300, [
    { start: 1000, end: 2000 },
    { start: 2100, end: 3000 },
  ]);
  assert.deepEqual(pier, { start: 2050, end: 2050, thickness: 100 });
});

test('every sliding panel moves over a neighbour on the other track', () => {
  for (const sections of [2, 3, 4]) {
    const leaves = openingLeaves({ type: 'windowslide', w: 2400, sections });
    leaves.forEach((leaf) => {
      const over = leaves.find((other) => Math.abs(other.from - (leaf.from + leaf.shift)) < 1e-6);
      assert.ok(over && over !== leaf);
      assert.notEqual(over.layer, leaf.layer);
    });
  }
});

test('French windows open indoors unless the sash side says otherwise', () => {
  const window = { type: 'window', w: 1200, sections: 2 };
  const [left, right] = openingLeaves(window, 1);
  assert.ok(left.turn < 0 && right.turn > 0);
  assert.ok(openingLeaves(window, -1)[0].turn > 0);
  assert.ok(openingLeaves({ ...window, sashSide: 'back' }, 1)[0].turn > 0);
  assert.equal(openingLeaves({ type: 'window', w: 800, sashHinge: 'right' })[0].hinge, 400);
});
