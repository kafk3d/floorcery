import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSeparateFixtures, showsCounterFixtures } from '../src/models/counterFixtures.ts';
import { readdirSync, readFileSync } from 'node:fs';
import type { Furniture } from '../src/types/project.ts';

const counter = { type: 'counter', cx: 300, cy: 6575, w: 2770, d: 600, rot: 270 };

test('a separate stove or sink on a counter hides its built-in fixtures', () => {
  const stove = { type: 'stove', cx: 300, cy: 6200, w: 750, d: 450, rot: 270 };
  assert.equal(hasSeparateFixtures(counter, [counter, stove]), true);
  assert.equal(showsCounterFixtures(counter, [counter, stove]), false);
  assert.equal(showsCounterFixtures(counter, [counter, { ...stove, cx: 1200 }]), true);
  assert.equal(showsCounterFixtures(counter, [counter, { ...stove, type: 'chair' }]), true);
  assert.equal(showsCounterFixtures({ ...counter, fixtures: false }, [counter]), false);
  assert.equal(showsCounterFixtures(null as never, []), true);
});

test('sample layouts never draw two hobs or two sinks in one place', () => {
  const folder = new URL('../src/layouts/', import.meta.url);
  for (const id of readdirSync(folder).filter((name) => name.endsWith('.json'))) {
    const furniture: Furniture[] =
      JSON.parse(readFileSync(new URL(id, folder), 'utf8')).furniture || [];
    for (const item of furniture.filter((entry) => entry.type === 'counter'))
      assert.ok(
        item.fixtures === false || !hasSeparateFixtures(item, furniture),
        `${id} ${item.id}`,
      );
  }
});
