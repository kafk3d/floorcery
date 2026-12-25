import { expect, test, type Page } from '@playwright/test';
import { newPlan } from './plans.ts';
import type { Pair, Polygon, Project, Wall } from '../../src/types/project.ts';

type SampleRoom = { id: string; name: string; mat: string; poly: Polygon; at: Pair };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
});

async function project(page: Page): Promise<Project> {
  return page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject();
  });
}

async function screenPoint(page: Page, [x, y]: Pair): Promise<Pair> {
  return page.locator('#plan').evaluate<Pair, Pair, SVGSVGElement>(
    (svg, point: Pair) => {
      const p = new DOMPoint(...point).matrixTransform(svg.getScreenCTM()!);
      return [p.x, p.y];
    },
    [x, y],
  );
}

const roomRows = (page: Page) => page.locator('tr[data-room]');

test('a partition drawn in a blank plan splits the room into two measured rooms and one undo restores it', async ({
  page,
}) => {
  await newPlan(page, 'layout:empty');
  await expect(roomRows(page)).toHaveCount(1);
  await expect(roomRows(page)).toContainText('48.00 m²');
  const before = await project(page);
  expect(before.architecture!.rooms!.map((room) => room.id)).toEqual(['space']);
  expect(before.furniture).toEqual([]);

  await page.locator('#tools [data-tool="wallDraw"]').click();
  await page.mouse.click(...(await screenPoint(page, [3000, -90])));
  await page.mouse.click(...(await screenPoint(page, [3000, 6090])));
  await page.keyboard.press('Escape');

  await expect(roomRows(page)).toHaveCount(2);
  await expect(roomRows(page).filter({ hasText: '29.46 m²' })).toHaveCount(1);
  await expect(roomRows(page).filter({ hasText: '17.46 m²' })).toHaveCount(1);
  const split = await project(page);
  expect(split.architecture!.rooms!).toHaveLength(2);
  expect(split.architecture!.rooms!.find((room) => room.id === 'space')!.name).toBe('Open Space');
  expect(split.rooms![split.architecture!.rooms!.find((room) => room.id !== 'space')!.id]).toEqual({
    name: 'Room 2',
    mat: 'tile800',
  });

  await page.locator('#undo').click();
  await expect(roomRows(page)).toHaveCount(1);
  await expect(roomRows(page)).toContainText('48.00 m²');
  expect(await project(page)).toEqual(before);
});

test('a stale blank room is rebuilt from its walls by one undoable suggestion', async ({
  page,
}) => {
  const sample = (rooms: SampleRoom[]) =>
    page.evaluate(async (roomList) => {
      const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
      const walls = [
        [-10, -30, 8010, -30],
        [8010, -30, 8010, 6090],
        [8010, 6090, -10, 6090],
        [-10, 6090, -10, -30],
        [2910, 730, 2910, 4980],
      ].map(([x0, y0, x1, y1], index) => ({
        id: `wall-${index}`,
        start: { x: x0, y: y0 },
        end: { x: x1, y: y1 },
        thickness: 180,
        height: 2800,
        type: 'partition',
        loadBearing: false,
        materialId: null,
      })) as Wall[];
      host.replace(
        {
          layoutType: 'empty',
          furniture: [],
          demolished: [],
          measures: [],
          rooms: Object.fromEntries(
            roomList.map((room) => [room.id, { name: room.name, mat: room.mat }]),
          ),
          architecture: {
            version: 2,
            walls: [],
            angledWalls: walls,
            windows: [],
            doors: [],
            slides: [],
            rooms: roomList,
          },
        },
        'Stale blank room sample',
      );
      await host.flush();
    }, rooms);
  const defaultRoom: SampleRoom = {
    id: 'space',
    name: 'Open Space',
    mat: 'tile800',
    poly: [
      [0, 0],
      [8000, 0],
      [8000, 6000],
      [0, 6000],
    ],
    at: [4000, 3000],
  };
  await newPlan(page, 'layout:empty');
  await sample([defaultRoom]);
  await expect(roomRows(page)).toContainText('46.57 m²');
  await sample([defaultRoom]);
  await expect(roomRows(page)).toContainText('48.00 m²');
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  const suggestion = page.getByTestId('insights-panel').locator('[data-insight="rooms.walls"]');
  await expect(suggestion).toHaveCount(1);
  await suggestion.getByRole('button', { name: 'Rebuild rooms from the walls' }).click();
  await expect(roomRows(page)).toContainText('46.57 m²');
  await expect(suggestion).toHaveCount(0);
  await page.locator('#undo').click();
  await expect(roomRows(page)).toContainText('48.00 m²');
});

test('rooms follow each wall edit in turn, keep names, and each step undoes in one go', async ({
  page,
}) => {
  const undo = () => page.locator('#undo').click();
  const redo = () => page.locator('#redo').click();
  const clickAt = async (point: Pair) => page.mouse.click(...(await screenPoint(page, point)));
  const applyBatch = (operations: unknown[]) =>
    page.evaluate(async (ops) => {
      const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
      return host.applyBatch(
        {
          requestId: `rooms-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          expectedRevision: host.getRevision(),
          label: 'Wall edit',
          operations: ops,
        },
        { origin: 'user' },
      );
    }, operations);
  const interiorWall = async (vertical: boolean) => {
    const walls = (await project(page)).architecture!.wallSegments!;
    const wall = walls.find((item) =>
      vertical
        ? item.start.x === item.end.x && item.start.x > 0 && item.start.x < 8000
        : item.start.y === item.end.y && item.start.y > 0 && item.start.y < 6000,
    );
    return wall;
  };
  const m2 = (mm2: number): string => (mm2 / 1e6).toFixed(2);
  const sides = (ax: number) => ({
    left: m2((ax - 90) * 6000),
    right: m2((8000 - ax - 90) * 6000),
  });
  const halves = (ax: number, by: number) => ({
    top: m2((8000 - ax - 90) * (by - 90)),
    bottom: m2((8000 - ax - 90) * (5910 - by)),
  });
  const expectRooms = async (rows: [string, string][]) => {
    await page.locator('#tools [data-tool="select"]').click();
    await page.keyboard.press('Escape');
    await expect(roomRows(page)).toHaveCount(rows.length);
    for (const [, area] of rows)
      await expect(roomRows(page).filter({ hasText: `${area} m²` })).toHaveCount(1);
    const stored = Object.values((await project(page)).rooms)
      .map((room) => room.name)
      .sort();
    expect(stored).toEqual(rows.map(([name]) => name).sort());
  };

  await newPlan(page, 'layout:empty');
  await expectRooms([['Open Space', '48.00']]);

  await page.locator('#tools [data-tool="wallDraw"]').click();
  await clickAt([3000, -90]);
  await clickAt([3000, 6090]);
  await page.keyboard.press('Escape');
  const ax = (await interiorWall(true))!.start.x;
  const first = sides(ax);
  await expectRooms([
    ['Room 2', first.left],
    ['Open Space', first.right],
  ]);
  await undo();
  await expectRooms([['Open Space', '48.00']]);
  await redo();
  await expectRooms([
    ['Room 2', first.left],
    ['Open Space', first.right],
  ]);

  await page.locator('tr[data-room="space"]').click();
  await page.locator('#rName').fill('Living');
  await page.locator('#rName').press('Enter');
  await expectRooms([
    ['Room 2', first.left],
    ['Living', first.right],
  ]);
  await undo();
  await expectRooms([
    ['Room 2', first.left],
    ['Open Space', first.right],
  ]);
  await redo();

  await page.locator('#tools [data-tool="wallDraw"]').click();
  await clickAt([ax, 2000]);
  await clickAt([8090, 2000]);
  await page.keyboard.press('Escape');
  const partition = (await interiorWall(false))!;
  const by = partition.start.y;
  const parts = halves(ax, by);
  await expectRooms([
    ['Room 2', first.left],
    ['Living', parts.bottom],
    ['Room 3', parts.top],
  ]);
  await undo();
  await expectRooms([
    ['Room 2', first.left],
    ['Living', first.right],
  ]);
  await redo();

  const moveTo = by + 500;
  await applyBatch([
    {
      type: 'updateWall',
      id: partition.id,
      patch: {
        start: { x: partition.start.x, y: moveTo },
        end: { x: partition.end.x, y: moveTo },
      },
    },
  ]);
  const later = halves(ax, moveTo);
  await expectRooms([
    ['Room 2', first.left],
    ['Living', later.bottom],
    ['Room 3', later.top],
  ]);
  await undo();
  await expectRooms([
    ['Room 2', first.left],
    ['Living', parts.bottom],
    ['Room 3', parts.top],
  ]);
  await redo();

  await applyBatch([{ type: 'removeWall', id: partition.id }]);
  await expectRooms([
    ['Room 2', first.left],
    ['Living', first.right],
  ]);
  await undo();
  await expectRooms([
    ['Room 2', first.left],
    ['Living', later.bottom],
    ['Room 3', later.top],
  ]);
});
