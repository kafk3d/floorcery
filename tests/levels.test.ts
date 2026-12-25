import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeLevelId,
  addLevel,
  allFurniture,
  levelContent,
  levelProjects,
  levelStack,
  levelVoids,
  projectLevels,
  removeLevel,
  swapActiveLevel,
  syncLevelStairs,
  updateLevel,
  withLevel,
} from '../src/architecture/core/levels.ts';
import { convexIntersection, polygonArea } from '../src/architecture/core/polygonClip.ts';
import { projectWalls, saveWalls } from '../src/editor/projectGeometry.ts';
import { type StairFurniture, syncStair } from '../src/furniture/models/stairSpec.ts';
import type { InsightsResult } from '../src/insights/insightEngine.ts';
import type { LevelRow } from '../src/architecture/core/levels.ts';
import type { Polygon, Project, Wall, WallType } from '../src/types/project.ts';

const wall = (
  id: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  type: WallType = 'exterior',
): Wall => ({
  id,
  start: { x: x0, y: y0 },
  end: { x: x1, y: y1 },
  thickness: 200,
  height: 2700,
  type,
  loadBearing: false,
});
function house(): Project {
  const project: Project = {
    furniture: [
      syncStair({
        id: 'st',
        type: 'stair-straight',
        cx: 1000,
        cy: 2000,
        rot: 0,
        rise: 2950,
      } as StairFurniture),
      { id: 'sofa', type: 'sofa', cx: 3000, cy: 2000, w: 2000, d: 900 },
    ],
    rooms: { living: { name: 'Living', mat: 'wood' } },
    architecture: {
      version: 2,
      ceilingHeight: 2700,
      walls: [],
      windows: [],
      doors: [],
      slides: [],
      rooms: [
        {
          id: 'living',
          name: 'Living',
          mat: 'wood',
          poly: [
            [0, 0],
            [6000, 0],
            [6000, 5000],
            [0, 5000],
          ],
        },
      ],
    },
    demolished: [],
    measures: [],
    site: { latitude: 52, longitude: 21, timeZone: 'Europe/Warsaw' },
  };
  saveWalls(project, [
    wall('n', 0, 0, 6000, 0),
    wall('e', 6000, 0, 6000, 5000),
    wall('s', 0, 5000, 6000, 5000),
    wall('w', 0, 0, 0, 5000),
    wall('p', 3000, 0, 3000, 5000, 'partition'),
  ]);
  return project;
}

test('a project without levels is one implicit level', () => {
  const project = house();
  assert.equal(activeLevelId(project), 'level-1');
  assert.equal(projectLevels(project).length, 1);
  assert.deepEqual(
    levelStack(project).map(({ id, elevation, height }) => [id, elevation, height]),
    [['level-1', 0, 2700]],
  );
  assert.equal(allFurniture(project).length, 2);
});

test('adding a level above copies the outer walls with fresh IDs and links stairs', () => {
  const project = house();
  addLevel(project, { level: { id: 'up', name: 'First floor' }, copy: 'exterior' });
  assert.equal(project.activeLevelId, 'level-1');
  const upper = levelContent(project, 'up');
  assert.deepEqual(
    projectWalls(upper)
      .map((value) => value.id)
      .sort(),
    ['up-e', 'up-n', 'up-s', 'up-w'],
  );
  assert.equal(upper.architecture!.ceilingHeight, 2700);
  assert.equal(project.furniture[0].toLevel, 'up');
  assert.deepEqual(
    levelStack(project).map(({ id, elevation }) => [id, elevation]),
    [
      ['level-1', 0],
      ['up', 2950],
    ],
  );
});

test('elevations derive from the datum in both directions', () => {
  const project = house();
  addLevel(project, { level: { id: 'up', slab: 300 } });
  addLevel(project, { level: { id: 'base' }, position: 'below' });
  withLevel(project, 'base', (value) => (value.architecture!.ceilingHeight = 2400));
  assert.deepEqual(
    levelStack(project).map(({ id, elevation }) => [id, elevation]),
    [
      ['base', -2650],
      ['level-1', 0],
      ['up', 3000],
    ],
  );
  updateLevel(project, { id: 'up', patch: { elevation: 10000, name: 'Top' } });
  assert.equal(levelStack(project)[1].elevation, 10000 - 300 - 2700);
  assert.equal(project.levels!.find((value) => value.id === 'up')!.name, 'Top');
});

test('swapping keeps every level intact and restores exactly', () => {
  const project = house();
  addLevel(project, { level: { id: 'up' }, copy: 'all' });
  const before = JSON.stringify(project);
  swapActiveLevel(project, 'up');
  assert.equal(project.activeLevelId, 'up');
  assert.equal(project.furniture.length, 2);
  assert.ok(project.furniture.every((item) => item.id.startsWith('up-')));
  assert.equal(
    project.furniture.find((item) => item.type === 'stair-straight')!.toLevel,
    undefined,
  );
  assert.equal(levelContent(project, 'level-1').furniture![1].id, 'sofa');
  assert.ok(project.site);
  swapActiveLevel(project, 'level-1');
  assert.deepEqual(JSON.parse(JSON.stringify(project)), JSON.parse(before));
  const order = Object.keys(project);
  assert.throws(
    () =>
      withLevel(project, 'up', () => {
        throw new Error('boom');
      }),
    /boom/,
  );
  assert.deepEqual(Object.keys(project), order);
  assert.equal(JSON.stringify(project), before);
});

test('linked stairs follow the level heights and drop links to missing levels', () => {
  const project = house();
  addLevel(project, { level: { id: 'up' } });
  project.architecture!.ceilingHeight = 3000;
  const anchor = {
    x: project.furniture[0].cx,
    y: project.furniture[0].cy + project.furniture[0].d / 2,
  };
  assert.deepEqual(syncLevelStairs(project), ['st']);
  const stair = project.furniture[0];
  assert.equal(stair.rise, 3250);
  assert.equal(Math.round(stair.cy + stair.d / 2), Math.round(anchor.y));
  assert.deepEqual(syncLevelStairs(project), []);
  removeLevel(project, { id: 'up' });
  assert.deepEqual(syncLevelStairs(project), ['st']);
  assert.equal(stair.toLevel, undefined);
});

test('voids open above linked stairs with railings on every edge but the exit', () => {
  const project = house();
  addLevel(project, { level: { id: 'up' } });
  addLevel(project, { level: { id: 'roof' }, relativeTo: 'up' });
  const voids = levelVoids(project, 'up');
  assert.equal(voids.length, 1);
  const [opening] = voids;
  const stair = project.furniture[0];
  assert.equal(opening.exit, true);
  assert.equal(Math.round(polygonArea(opening.poly)), (stair.w + 140) * (stair.d + 140));
  assert.equal(opening.rails.length, 3);
  assert.equal(levelVoids(project, 'roof').length, 0);
  assert.equal(levelVoids(project, 'level-1').length, 0);
  project.furniture[0].toLevel = 'roof';
  assert.equal(levelVoids(project, 'up')[0].rails.length, 4);
  assert.equal(levelVoids(project, 'roof').length, 1);
});

test('level projects expose each floor with project-wide fields for older readers', () => {
  const project = house();
  addLevel(project, { level: { id: 'up' }, copy: 'exterior' });
  const floors = levelProjects(project);
  assert.deepEqual(
    floors.map((floor) => floor.id),
    ['level-1', 'up'],
  );
  assert.equal(floors[1].project.site!.timeZone, 'Europe/Warsaw');
  assert.deepEqual(floors[1].project.furniture, []);
  assert.equal(floors[1].project.levels, undefined);
});

test('removing the active level switches to a neighbour and the last level stays', () => {
  const project = house();
  addLevel(project, { level: { id: 'up' } });
  swapActiveLevel(project, 'up');
  removeLevel(project, { id: 'up' });
  assert.equal(project.activeLevelId, 'level-1');
  assert.equal(project.furniture.length, 2);
  assert.throws(() => removeLevel(project, { id: 'level-1' }), /at least one level/);
});

test('convex clipping measures overlap for concave rooms', () => {
  const room: Polygon = [
    [0, 0],
    [4000, 0],
    [4000, 1000],
    [1000, 1000],
    [1000, 4000],
    [0, 4000],
  ];
  const clip: Polygon = [
    [500, 500],
    [2500, 500],
    [2500, 2500],
    [500, 2500],
  ];
  assert.equal(Math.round(polygonArea(convexIntersection(room, clip))), 2000 * 500 + 500 * 1500);
  assert.deepEqual(
    convexIntersection(room, [
      [5000, 5000],
      [6000, 5000],
      [6000, 6000],
    ]),
    [],
  );
});

const levelApi = async () => {
  const { createEditorApi } = await import('../src/editor/editorApi.ts');
  const { catalog } = await import('../src/services/catalogIndex.ts');
  const { MATS } = await import('../src/data/catalog.ts');
  let state: Project = { furniture: [], rooms: {}, architecture: { wallSegments: [] } } as Project,
    revision = 0;
  const api = createEditorApi({
    getState: () => state,
    getRevision: () => revision,
    getCatalog: () => catalog,
    materials: MATS,
    transact(next: Project) {
      state = next;
      revision++;
      return true;
    },
    undo() {},
    setView: async (mode: unknown, { levelId }: { levelId?: string } = {}) => {
      if (levelId) {
        state = swapActiveLevel(JSON.parse(JSON.stringify(state)), levelId);
        revision++;
      }
    },
  } as never);
  return { api, state: () => state, revision: () => revision, catalog };
};
const box = (prefix: string, ceilingHeight: number = 2700) => ({
  ceilingHeight,
  walls: [
    wall(`${prefix}n`, 0, 0, 8000, 0),
    wall(`${prefix}e`, 8000, 0, 8000, 6000),
    wall(`${prefix}s`, 0, 6000, 8000, 6000),
    wall(`${prefix}w`, 0, 0, 0, 6000),
  ],
  rooms: [
    {
      id: `${prefix}room`,
      name: 'Hall',
      mat: 'wood',
      poly: [
        [0, 0],
        [8000, 0],
        [8000, 6000],
        [0, 6000],
      ],
    },
  ],
  openings: [],
});

test('agents build a three-storey house with linked stairs in one batch', async () => {
  const { api, state, catalog } = await levelApi();
  const stairId = catalog.find((item) => item.type === 'stair-straight')!.id;
  const result = await api.apply_batch({
    requestId: 'house',
    expectedRevision: 0,
    operations: [
      { type: 'setFloorPlan', floorPlan: box('g-') },
      { type: 'addLevel', level: { id: 'l1', name: 'First floor' } },
      { type: 'addLevel', level: { id: 'l2', name: 'Attic', slab: 300 }, relativeTo: 'l1' },
      { type: 'setFloorPlan', floorPlan: box('l1-', 2600), levelId: 'l1' },
      { type: 'setFloorPlan', floorPlan: box('l2-', 2400), levelId: 'l2' },
      { type: 'addFurniture', catalogId: stairId, id: 'g-stair', cx: 1000, cy: 3000 },
      {
        type: 'addFurniture',
        catalogId: stairId,
        id: 'l1-stair',
        cx: 6000,
        cy: 3000,
        levelId: 'l1',
      },
    ],
  });
  assert.equal(result.changed, true);
  const project = api.get_project() as {
    levels: (LevelRow & { walls: number; objects: number })[];
  };
  assert.deepEqual(
    project.levels.map(({ id, elevation, height, walls, objects }) => [
      id,
      elevation,
      height,
      walls,
      objects,
    ]),
    [
      ['level-1', 0, 2700, 4, 1],
      ['l1', 2950, 2600, 4, 1],
      ['l2', 5850, 2400, 4, 0],
    ],
  );
  assert.equal(state().furniture[0].toLevel, 'l1');
  assert.equal(state().furniture[0].rise, 2950);
  const upper = levelContent(state(), 'l1').furniture![0];
  assert.equal(upper.toLevel, 'l2');
  assert.equal(upper.rise, 2900);
  assert.equal(upper.cx, 6000);
  const first = api.get_project({ levelId: 'l1' }) as { project: Project };
  assert.equal(first.project.architecture!.ceilingHeight, 2600);
  assert.equal(first.project.levels, undefined);
  assert.equal(
    (api.get_insights({ levelId: 'l1' }) as InsightsResult).insights.every(
      (value) => value.levelId !== 'level-1',
    ),
    true,
  );
});

test('IDs stay unique across levels and unknown levels are rejected', async () => {
  const { api, catalog } = await levelApi();
  const sofa = catalog.find((item) => item.type === 'sofa')!.id;
  await api.apply_batch({
    requestId: 'a',
    expectedRevision: 0,
    operations: [
      { type: 'addLevel', level: { id: 'up' } },
      { type: 'addFurniture', catalogId: sofa, id: 'sofa', cx: 0, cy: 0 },
    ],
  });
  await assert.rejects(
    async () =>
      api.apply_batch({
        requestId: 'b',
        expectedRevision: 1,
        levelId: 'up',
        operations: [{ type: 'addFurniture', catalogId: sofa, id: 'sofa', cx: 0, cy: 0 }],
      }),
    /already used on level level-1/,
  );
  await assert.rejects(
    async () =>
      api.apply_batch({
        requestId: 'c',
        expectedRevision: 1,
        operations: [
          { type: 'addFurniture', catalogId: sofa, id: 's2', cx: 0, cy: 0, levelId: 'nope' },
        ],
      }),
    /Unknown level: nope/,
  );
});

test('switching levels bumps the revision and proposals keep their level', async () => {
  const { api, state, revision, catalog } = await levelApi();
  const sofa = catalog.find((item) => item.type === 'sofa')!.id;
  await api.apply_batch({
    requestId: 'a',
    expectedRevision: 0,
    operations: [{ type: 'addLevel', level: { id: 'up' } }],
  });
  const proposal = api.propose_batch({
    requestId: 'p',
    expectedRevision: revision(),
    levelId: 'up',
    rationale: 'Furnish the upper floor.',
    operations: [{ type: 'addFurniture', catalogId: sofa, id: 'up-sofa', cx: 0, cy: 0 }],
  });
  assert.equal(proposal.operations[0].levelId, 'up');
  await api.set_view({ levelId: 'up' });
  assert.equal(revision(), 2);
  assert.equal(api.get_project().activeLevelId, 'up');
  const approved = await api.review_proposal({ id: proposal.id, decision: 'approve' });
  assert.equal(approved.status, 'approved');
  assert.equal(state().furniture[0].id, 'up-sofa');
});

test('whole-house readers add up every level of the two-storey template', async () => {
  const { readFileSync } = await import('node:fs');
  const { project }: { project: Project } = JSON.parse(
    readFileSync(
      new URL('../src/templates/two-storey-townhouse.json', import.meta.url),
    ) as unknown as string,
  );
  const { validateProject } = await import('../src/services/projectValidation.ts');
  const { createProjectQuote } = await import('../src/estimates/quoteEngine.ts');
  const { createWorkPlan } = await import('../src/estimates/workPlan.ts');
  const { contractorBill } = await import('../src/estimates/contractorBill.ts');
  const { shareableProject } = await import('../src/export/contractorPackage.ts');
  const { describeSystems } = await import('../src/editor/systemOperations.ts');
  const { projectArea } = (await import('../src/services/planSession.ts').catch(() => ({}))) as {
    projectArea?: (project: Project) => number;
  };
  validateProject(project);
  const stair = project.furniture.find((item) => item.type === 'stair-straight')!;
  assert.equal(stair.toLevel, 'level-2');
  assert.equal(stair.rise, 2850);
  const quote = createProjectQuote(project, { renovation: true });
  const opening = levelVoids(project, 'level-2')[0];
  const landing = levelContent(project, 'level-2').architecture!.rooms!.find(
    (room) => room.id === 'l2-landing',
  )!;
  const wood = quote.rows.find((row) => row.id === 'floor:wood')!;
  assert.deepEqual(wood.levelIds, ['level-2']);
  assert.ok(wood.roomIds!.includes('l2-landing'));
  const full = levelContent(project, 'level-2')
    .architecture!.rooms!.filter((room) => room.mat === 'wood')
    .reduce((sum, room) => sum + polygonArea(room.poly), 0);
  assert.ok(
    Math.abs(
      wood.netQuantity - (full - polygonArea(convexIntersection(landing.poly, opening.poly))) / 1e6,
    ) < 0.001,
  );
  assert.equal(
    quote.rows.filter((row) => row.category === 'Furniture').every((row) => row.levelId),
    true,
  );
  assert.ok(quote.renovation!.rooms.some((room) => room.levelId === 'level-2'));
  const plan = createWorkPlan(project);
  assert.ok(plan.rooms.some((room) => room.id === 'l2-bathroom' && room.levelId === 'level-2'));
  assert.ok(plan.packages.find((item) => item.id === 'tiling')!.rooms.includes('l2-bathroom'));
  const { lines } = contractorBill(project);
  assert.ok(lines.some((line) => /First floor · Bathroom/.test(line.rooms)));
  const shared = shareableProject(project);
  assert.equal(
    shared.levels![1].content!.furniture!.length,
    levelContent(project, 'level-2').furniture!.length,
  );
  assert.ok(describeSystems(project));
  if (projectArea) assert.ok(projectArea(project) > 100);
});

test('furniture standing over a stair opening is flagged on its level', async () => {
  const { collectInsights } = await import('../src/insights/insightEngine.ts');
  const project = house();
  addLevel(project, { level: { id: 'up' } });
  const stair = project.furniture[0];
  levelContent(project, 'up').furniture!.push({
    id: 'up-chair',
    type: 'chair',
    name: 'Chair',
    cx: stair.cx,
    cy: stair.cy,
    w: 450,
    d: 450,
  });
  const found = collectInsights(project).insights.filter((value) => value.rule === 'stairs.void');
  assert.equal(found.length, 1);
  assert.equal(found[0].levelId, 'up');
  assert.deepEqual(found[0].furnitureIds, ['up-chair']);
});
