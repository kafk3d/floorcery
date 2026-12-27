import test from 'node:test';
import assert from 'node:assert/strict';
import { nextFrame } from '../src/scenes/framePace.ts';

const shown = (hertz: number, limit: number, seconds = 5): number => {
  let last = 0,
    count = 0;
  for (let i = 1; i <= hertz * seconds; i++) {
    const next = nextFrame(Math.floor((i * 10000) / hertz) / 10, last, 1000 / limit);
    if (next === null) continue;
    last = next;
    count++;
  }
  return count / seconds;
};

test('every screen shows the frame rate the loop asks for', () => {
  for (const hertz of [60, 75, 90, 120, 144, 165, 240])
    assert.ok(Math.abs(shown(hertz, 60) - 60) < 1, `${hertz} Hz: ${shown(hertz, 60)}`);
  for (const hertz of [60, 90, 120])
    assert.ok(Math.abs(shown(hertz, 30) - 30) < 1, `${hertz} Hz: ${shown(hertz, 30)}`);
});

test('a screen slower than the limit shows all its frames', () => {
  assert.ok(Math.abs(shown(50, 60) - 50) < 1);
});

test('a pause does not make the loop rush to catch up', () => {
  const last = nextFrame(60000, 100, 1000 / 60)!;
  assert.ok(60000 - last <= 1000 / 60);
});
