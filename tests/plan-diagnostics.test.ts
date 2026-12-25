import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectPlanIssues,
  chooseIssueSummary,
  makeDimensionLabel,
} from '../src/editor/planDiagnostics.ts';
import type { PlanWall } from '../src/furniture/core/collisionEngine.ts';
import type { Furniture } from '../src/types/project.ts';
const f = (id: string, cx: number, cy: number, w = 400, d = 400): Furniture => ({
  id,
  type: 'chair',
  name: `Chair ${id}`,
  cx,
  cy,
  w,
  d,
  rot: 0,
});
test('overlapping furniture is counted only once', () => {
  const issues = collectPlanIssues([f('a', 0, 0), f('b', 100, 0)]);
  assert.equal(issues.filter((x) => x.severity === 'collision').length, 1);
  assert.equal(chooseIssueSummary(issues).collisions, 1);
});
test('clearance warnings distinguish from collisions', () => {
  const issues = collectPlanIssues([f('a', 0, 0), f('b', 750, 0)]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].severity, 'clearance');
});
test('narrow passage advisory is distinguished from clearance', () => {
  const issues = collectPlanIssues([f('a', 0, 0), f('b', 1100, 0)]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, 'walkway');
});
test('distant furniture is not reported', () =>
  assert.deepEqual(collectPlanIssues([f('a', 0, 0), f('b', 5000, 0)]), []));
test('wall overlaps are reported', () => {
  const issues = collectPlanIssues([f('a', 0, 0)], [[-60, -900, 60, 900, 'n']]);
  assert.ok(issues.some((x) => x.kind === 'wall' && x.severity === 'collision'));
});
test('dimensions convert correctly', () => {
  assert.equal(makeDimensionLabel(1250), '1,250 mm');
  assert.equal(makeDimensionLabel(1250, 'm'), '1.25 m');
  assert.equal(makeDimensionLabel(-1), '—');
});

test('narrow passage is not reported across a wall', () => {
  const wall = {
    start: { x: 550, y: -1000 },
    end: { x: 550, y: 1000 },
    thickness: 100,
  } as PlanWall;
  assert.equal(
    collectPlanIssues([f('a', 0, 0), f('b', 1100, 0)], [wall]).filter((x) => x.kind === 'walkway')
      .length,
    0,
  );
});
test('wardrobe and sofa either side of a partition raise no clearance issue', () => {
  const partition = {
    start: { x: -2000, y: 0 },
    end: { x: 2000, y: 0 },
    thickness: 100,
  } as PlanWall;
  const wardrobe: Furniture = {
    id: 'w',
    type: 'wardrobe',
    name: 'Wardrobe',
    cx: 0,
    cy: -350,
    w: 1800,
    d: 600,
    rot: 0,
  };
  const sofa: Furniture = {
    id: 's',
    type: 'sofa',
    name: 'Sofa',
    cx: 0,
    cy: 350,
    w: 2200,
    d: 600,
    rot: 0,
  };
  assert.deepEqual(collectPlanIssues([wardrobe, sofa], [partition]), []);
});
