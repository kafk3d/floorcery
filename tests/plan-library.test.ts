import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanLibrary, type PlanLibrary } from '../src/services/planLibrary.ts';
import type { Project } from '../src/types/project.ts';

function memory(): PlanLibrary {
  const documents = new Map<string, Project>(),
    values = new Map<string, string>();
  let id = 0,
    clock = 0;
  return createPlanLibrary({
    storage: {
      read: async (key) => structuredClone(documents.get(key)),
      write: async (key, value) => documents.set(key, structuredClone(value)),
      remove: async (key) => documents.delete(key),
    },
    local: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++clock)).toISOString(),
    makeId: () => `plan-${++id}`,
  });
}

test('plans are created, listed newest first, renamed, duplicated and deleted', async () => {
  const plans = memory();
  const first = await plans.create({
    name: '  Home  ',
    project: { furniture: [1] } as never,
    area: 52,
  });
  const second = await plans.create({ name: '', project: { furniture: [2] } as never });
  assert.equal(first.name, 'Home');
  assert.equal(second.name, 'Plan');
  assert.deepEqual(
    plans.list().map((plan) => plan.id),
    ['plan-2', 'plan-1'],
  );
  await plans.save('plan-1', { furniture: [1, 3] } as never, { area: 60 });
  assert.equal(plans.list()[0].id, 'plan-1');
  assert.equal(plans.get('plan-1')!.area, 60);
  assert.deepEqual(await plans.load('plan-1'), { furniture: [1, 3] });
  plans.rename('plan-1', 'Flat');
  assert.equal(plans.get('plan-1')!.name, 'Flat');
  const copy = await plans.duplicate('plan-1', 'Flat (copy)');
  assert.deepEqual(await plans.load(copy!.id), { furniture: [1, 3] });
  plans.setCurrent('plan-1');
  assert.equal(plans.current(), 'plan-1');
  assert.equal(await plans.remove('plan-1'), true);
  assert.equal(plans.current(), null);
  assert.equal(await plans.load('plan-1'), null);
  assert.equal(plans.list().length, 2);
});
