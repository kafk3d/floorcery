import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryManager } from '../src/editor/historyManager.ts';
import { area, perim, bbox, aabb, norm, ping } from '../src/editor/planMetrics.ts';
import type { Polygon } from '../src/types/project.ts';

type Document = { furniture: { id: string; cx: number }[]; rooms: Record<string, unknown> };
type Counter = { x: number };

test('Undo and redo restore edited state', () => {
  const history = createHistoryManager<Document>();
  const state = { furniture: [{ id: 'a', cx: 100 }], rooms: {} };
  const before = history.snapshot(state);
  state.furniture[0].cx = 200;
  assert.equal(history.record(before, state), true);
  const undone = history.undo(state);
  assert.equal(undone!.furniture[0].cx, 100);
  const redone = history.redo(undone!);
  assert.equal(redone!.furniture[0].cx, 200);
});

test('No-op edits preserve redo without adding history', () => {
  const history = createHistoryManager<Counter>();
  const state = { x: 1 };
  history.execute(state, (s) => s.x++);
  const old = history.undo(state)!;
  assert.equal(history.record(history.snapshot(old), old), false);
  assert.equal(history.canRedo, true);
});

test('New edits clear the redo branch', () => {
  const history = createHistoryManager<Counter>();
  const state = { x: 0 };
  history.execute(state, (s) => s.x++);
  const old = history.undo(state)!;
  history.execute(old, (s) => (s.x = 5));
  assert.equal(history.canRedo, false);
});

test('History limits discard the oldest entries', () => {
  const h = createHistoryManager<Counter>({ limit: 2 });
  const state = { x: 0 };
  for (let i = 0; i < 4; i++) h.execute(state, (s) => s.x++);
  assert.equal(h.undoCount, 2);
  assert.equal(h.undo(h.undo(state)!)!.x, 2);
});

test('Failed edits restore state without polluting history', () => {
  const h = createHistoryManager<Counter>();
  const original = { x: 1 };
  const r = h.execute(original, (s) => {
    s.x = 99;
    throw Error('failed');
  });
  assert.equal(r.value.x, 1);
  assert.equal(r.changed, false);
  assert.equal(h.undoCount, 0);
  assert.equal((r.error as Error).message, 'failed');
});

test('Empty history and clear behavior', () => {
  const h = createHistoryManager<Counter>();
  assert.equal(h.undo({} as never), null);
  assert.equal(h.redo({} as never), null);
  h.execute({ x: 1 }, (s) => (s.x = 2));
  h.clear();
  assert.equal(h.canUndo, false);
});

test('Area, perimeter and rotated bounds remain consistent', () => {
  const square: Polygon = [
    [0, 0],
    [2000, 0],
    [2000, 2000],
    [0, 2000],
  ];
  assert.equal(area(square), 4);
  assert.equal(perim(square), 8);
  assert.deepEqual(bbox(square), [0, 0, 2000, 2000]);
  assert.equal(aabb({ w: 200, d: 100, rot: 90 }).hw, 50.00000000000001);
  assert.equal(norm(-90), 270);
  assert.ok(Math.abs(ping(3.305785) - 1) < 1e-10);
});
