import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applianceClearance, checkApplianceClearance } from '../src/insights/applianceClearance.js';
import { collectInsights } from '../src/insights/insightEngine.js';

const dishwasher = {
  id: 'dishwasher-fern',
  type: 'dishwasher',
  name: 'Dishwasher',
  cx: 0,
  cy: 0,
  w: 600,
  d: 600,
  h: 850,
  rot: 0,
  frontClearance: 700,
};
const island = {
  id: 'island-pine',
  name: 'Island',
  type: 'island',
  cx: 0,
  cy: 1000,
  w: 1000,
  d: 600,
};
const wall = {
  id: 'wall-sage',
  start: { x: 700, y: -1000 },
  end: { x: 700, y: 1000 },
  height: 2800,
  thickness: 100,
  type: 'partition',
};
const plan = (furniture, walls = []) => ({
  furniture,
  rooms: {},
  architecture: { walls: [], angledWalls: walls, rooms: [] },
});

test('the clearance starts at the front face and flags an island without a footprint collision', () => {
  const project = plan([dishwasher, island]);
  const result = checkApplianceClearance(project, dishwasher.id);
  assert.equal(result.status, 'blocked');
  assert.equal(result.source, 'saved');
  assert.deepEqual(result.zone, [
    [-300, 300],
    [300, 300],
    [300, 1000],
    [-300, 1000],
  ]);
  assert.equal(result.blockers[0].id, island.id);
  assert.equal(result.blockers[0].distanceMm, 400);
  const warning = collectInsights(project).insights.find(
    ({ rule }) => rule === 'access.applianceClearance',
  );
  assert.deepEqual(warning.furnitureIds, [dishwasher.id, island.id]);
  assert.equal(checkApplianceClearance(project, dishwasher.id, 400).status, 'clear');
  assert.equal(dishwasher.frontClearance, 700);
});

test('a rotated appliance checks its own front, walls and elevated furniture', () => {
  const appliance = { ...dishwasher, rot: -90 };
  const above = { ...island, cx: 600, cy: 0, elev: 1000 };
  const behind = { ...island, id: 'island-ash', cx: -700, cy: 0 };
  const floorZone = { ...island, id: 'roomzone-oak', type: 'roomzone', cx: 600, cy: 0 };
  const project = plan([appliance, above, behind, floorZone], [wall]);
  const result = applianceClearance(project, appliance);
  assert.equal(result.status, 'blocked');
  assert.deepEqual(
    result.blockers.map(({ kind, id, distanceMm }) => [kind, id, distanceMm]),
    [['wall', wall.id, 350]],
  );
  project.demolished = [wall.id];
  assert.equal(applianceClearance(project, appliance).status, 'clear');
});

test('the result preserves an unknown requirement and ignores a full opening through a wall', () => {
  const fridge = {
    ...dishwasher,
    id: 'fridge-elm',
    type: 'fridge',
    h: 1800,
    rot: -90,
    frontClearance: undefined,
  };
  const project = plan([fridge], [wall]);
  project.architecture.doors = [{ rect: [650, -450, 750, 450], len: 900 }];
  assert.equal(checkApplianceClearance(project, fridge.id).status, 'unknown');
  const result = checkApplianceClearance(project, fridge.id, 700);
  assert.equal(result.status, 'clear');
  assert.equal(result.source, 'provided');
  assert.equal(fridge.frontClearance, undefined);
});
