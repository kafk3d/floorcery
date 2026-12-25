import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  openingClearance,
  checkApplianceClearance,
  checkOpeningClearance,
} from '../src/insights/openingClearance.ts';
import { collectInsights } from '../src/insights/insightEngine.ts';
import type { Furniture, LegacyDoor, Project, Wall } from '../src/types/project.ts';

const dishwasher: Furniture = {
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
const island: Furniture = {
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
} as Wall;
const plan = (furniture: Furniture[], walls: Wall[] = []): Project =>
  ({
    furniture,
    rooms: {},
    architecture: { walls: [], angledWalls: walls, rooms: [] },
  }) as Project;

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
  assert.deepEqual(warning!.furnitureIds, [dishwasher.id, island.id]);
  assert.equal(checkApplianceClearance(project, dishwasher.id, 400).status, 'clear');
  assert.equal(dishwasher.frontClearance, 700);
});

test('a rotated appliance checks its own front, walls and elevated furniture', () => {
  const appliance = { ...dishwasher, rot: -90 };
  const above = { ...island, cx: 600, cy: 0, elev: 1000 };
  const behind = { ...island, id: 'island-ash', cx: -700, cy: 0 };
  const floorZone = { ...island, id: 'roomzone-oak', type: 'roomzone', cx: 600, cy: 0 };
  const project = plan([appliance, above, behind, floorZone], [wall]);
  const result = openingClearance(project, appliance);
  assert.equal(result.status, 'blocked');
  assert.deepEqual(
    result.blockers.map(({ kind, id, distanceMm }) => [kind, id, distanceMm]),
    [['wall', wall.id, 350]],
  );
  project.demolished = [wall.id];
  assert.equal(openingClearance(project, appliance).status, 'clear');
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
  project.architecture!.doors = [{ rect: [650, -450, 750, 450], len: 900 }] as LegacyDoor[];
  assert.equal(checkApplianceClearance(project, fridge.id).status, 'unknown');
  const result = checkApplianceClearance(project, fridge.id, 700);
  assert.equal(result.status, 'clear');
  assert.equal(result.source, 'provided');
  assert.equal(fridge.frontClearance, undefined);
});

test('drawer extension uses the cabinet front and ignores objects above the cabinet', () => {
  const drawer = {
    ...dishwasher,
    id: 'cabinet-maple',
    name: 'Drawer cabinet',
    type: 'basecabinet',
    drawers: true,
  };
  const above = { ...island, id: 'island-ash', cy: 650, elev: 1000 };
  const project = plan([drawer, island, above]);
  const result = checkOpeningClearance(project, drawer.id);
  assert.equal(result.mode, 'drawer');
  assert.equal(result.status, 'blocked');
  assert.deepEqual(
    result.blockers.map(({ id, distanceMm }) => [id, distanceMm]),
    [[island.id, 400]],
  );
  assert.equal(checkOpeningClearance(project, drawer.id, 400).status, 'clear');
  assert.equal(drawer.frontClearance, 700);
  assert.ok(
    collectInsights(project).insights.some(({ rule }) => rule === 'access.drawerClearance'),
  );
});

test('a sash checks the room side at its sill height and identifies the tap', () => {
  const window: Furniture = {
    id: 'window-elm',
    type: 'window',
    cx: 0,
    cy: 0,
    w: 1000,
    d: 120,
    sillHeight: 1050,
    sashHinge: 'left',
    sashWidth: 700,
  };
  const sink: Furniture = {
    id: 'sink-alder',
    type: 'ksink',
    cx: 0,
    cy: 570,
    w: 800,
    d: 600,
    rot: 0,
  };
  const hostWall: Wall = {
    ...wall,
    id: 'wall-birch',
    start: { x: -2000, y: 0 },
    end: { x: 2000, y: 0 },
    thickness: 200,
  };
  const project = plan([window, sink], [hostWall]);
  assert.equal(checkOpeningClearance(project, window.id).missing, 'side');
  project.architecture!.rooms = [
    {
      id: 'kitchen',
      name: 'Kitchen',
      mat: 'wood',
      poly: [
        [-1990, 100],
        [1990, 100],
        [1990, 2000],
        [-1990, 2000],
      ],
    },
  ];
  const result = checkOpeningClearance(project, window.id);
  assert.equal(result.status, 'blocked');
  assert.equal(result.side, 'front');
  assert.equal(result.openingDegrees, 90);
  assert.deepEqual(result.zone[0], [-500, 100]);
  assert.deepEqual(
    result.blockers.map(({ id, part }) => [id, part]),
    [[sink.id, 'tap']],
  );
  assert.ok(collectInsights(project).insights.some(({ rule }) => rule === 'access.windowSwing'));
  for (const patch of [{ sillHeight: 1250 }, { sashSide: 'back' }] as Partial<Furniture>[])
    assert.equal(openingClearance(project, { ...window, ...patch }).status, 'clear');
  assert.equal(openingClearance(project, { ...window, sashWidth: 1100 }).missing, 'width');
});
