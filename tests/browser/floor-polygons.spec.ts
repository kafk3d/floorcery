import { expect, test, type Page } from '@playwright/test';
import type { Pair, Polygon, Project, RoomSettings } from '../../src/types/project.ts';

const notchedFloor: Polygon = [
  [0, 0],
  [4000, 0],
  [4000, 4000],
  [2100, 4000],
  [2100, 1200],
  [1900, 1200],
  [1900, 4000],
  [0, 4000],
];
const repairedFloor: Polygon = [
  [0, 0],
  [4000, 0],
  [4000, 4000],
  [2100, 4000],
  [1900, 4000],
  [0, 4000],
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (poly) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.replace(
      {
        layoutType: 'empty',
        furniture: [],
        rooms: { a: { name: 'Living room', mat: 'wood', poly, at: [1000, 1000] } as RoomSettings },
        architecture: {
          version: 2,
          walls: [],
          windows: [],
          doors: [],
          slides: [],
          rooms: [{ id: 'a', name: 'Living room', mat: 'wood', poly }],
        },
      },
      'Floor outline sample',
    );
    await host.flush();
  }, notchedFloor);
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

test('floor outline repairs a demolished-wall notch in one undoable edit', async ({ page }) => {
  await page.mouse.click(...(await screenPoint(page, [700, 1600])));
  await page.locator('#fab').getByRole('button', { name: 'Edit floor outline' }).click();
  await page.locator('circle[data-outline-handle="edge"][data-index="4"]').click();
  await page.getByRole('button', { name: 'Remove edge' }).click();
  expect((await project(page)).architecture!.rooms![0].poly).toEqual(notchedFloor);
  await page.locator('#floorApply').click();
  const updated = (await project(page)).architecture!;
  expect(updated.rooms![0]).toMatchObject({ id: 'a', mat: 'wood', poly: repairedFloor });
  expect(updated.rooms![0].at).not.toEqual([1000, 1000]);
  expect(updated.walls).toEqual([]);
  await page.locator('#undo').click();
  expect((await project(page)).architecture!.rooms![0].poly).toEqual(notchedFloor);
  await page.locator('#redo').click();
  await page.reload();
  await expect(page.locator('#gRooms [data-room="a"]')).toBeVisible();
  expect((await project(page)).architecture!.rooms![0].poly).toEqual(repairedFloor);
});

test('floor outline can insert and drag a corner without publishing the draft', async ({
  page,
}) => {
  await page.locator('#tools [data-tool="floorOutline"]').click();
  await page.mouse.click(...(await screenPoint(page, [700, 1600])));
  await page.locator('circle[data-outline-handle="edge"][data-index="0"]').click();
  await page.getByRole('button', { name: 'Add corner' }).click();
  await expect(page.locator('[data-outline-handle="corner"]')).toHaveCount(9);
  await page.mouse.move(...(await screenPoint(page, [2000, 0])));
  await page.mouse.down();
  await page.mouse.move(...(await screenPoint(page, [2000, -500])), { steps: 4 });
  await page.mouse.up();
  const outline = (await page.locator('#gFloorOutline polygon').getAttribute('points'))!;
  const [x, y] = outline.split(' ')[1].split(',').map(Number);
  expect(x).toBe(2000);
  expect(Math.abs(y + 500)).toBeLessThan(15);
  await page.locator('#floorCancel').click();
  await expect(page.locator('#gFloorOutline polygon')).toHaveCount(0);
  expect((await project(page)).architecture!.rooms![0].poly).toEqual(notchedFloor);
});

test('area measurements save the size of an irregular zone and leave the room unchanged', async ({
  page,
}) => {
  const zone: Pair[] = [
    [500, 500],
    [3500, 500],
    [3500, 1500],
    [1500, 1500],
    [1500, 3000],
    [500, 3000],
  ];
  await page.keyboard.press('Shift+M');
  for (const point of zone) await page.mouse.click(...(await screenPoint(page, point)));
  await expect(page.locator('#areaMeasureValue')).toContainText('4.50 m²');
  await page.mouse.click(...(await screenPoint(page, zone[0])));
  await expect(page.locator('[data-area-measurement]')).toContainText('4.50 m²');
  await page.keyboard.press('Escape');
  expect((await project(page)).architecture!.rooms![0].poly).toEqual(notchedFloor);
  expect((await project(page)).areaMeasurements).toEqual([zone]);
  await page.locator('#undo').click();
  await expect(page.locator('[data-area-measurement]')).toHaveCount(0);
  await page.locator('#redo').click();
  await page.reload();
  await expect(page.locator('[data-area-measurement]')).toContainText('4.50 m²');
  await page.locator('[data-remove-area="0"]').click();
  await expect(page.locator('[data-area-measurement]')).toHaveCount(0);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('tapping area corners and using Done works in the mobile canvas', async ({ page }) => {
    await page.locator('#tools [data-tool="measureArea"]').tap();
    for (const point of [
      [600, 600],
      [3200, 600],
      [3200, 2800],
      [600, 2800],
    ] as Pair[])
      await page.touchscreen.tap(...(await screenPoint(page, point)));
    await expect(page.locator('#areaMeasureValue')).toContainText('5.72 m²');
    await page.locator('#areaMeasureDone').tap();
    await expect(page.locator('[data-area-measurement]')).toContainText('5.72 m²');
  });
});
