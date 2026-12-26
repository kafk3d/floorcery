import { expect, test, type Page } from '@playwright/test';
import type { Project } from '../../src/types/project.ts';

const project = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [
    {
      id: 'outlet',
      type: 'socket',
      name: 'Outlet',
      cx: 2000,
      cy: 115,
      w: 80,
      d: 30,
      h: 80,
      elev: 260,
      rot: 0,
    },
  ],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [[0, -100, 4000, 100, 'e']],
    angledWalls: [],
    windows: [],
    doors: [],
    slides: [],
    rooms: [
      {
        id: 'room',
        name: 'Room',
        poly: [
          [0, 100],
          [4000, 100],
          [4000, 3000],
          [0, 3000],
        ],
        mat: 'walnut',
        at: [2000, 1500],
      },
    ],
  },
};

const elevation = (page: Page): Promise<number | undefined> =>
  page.evaluate(async () => {
    const editor = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return editor.getProject().furniture[0].elev;
  });
const arrow = (page: Page): Promise<{ x: number; y: number; up: number }> =>
  page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    const three = await import('/node_modules/three/build/three.module.js' as string);
    const scene = sceneController!,
      [model] = scene.serviceModels(),
      { view, projection } = scene.cameraMatrices(),
      box = document.querySelector('#stage canvas')!.getBoundingClientRect(),
      camera = new three.Matrix4().fromArray(view),
      lens = new three.Matrix4().fromArray(projection);
    const foot = new three.Vector3(
      (model.min[0] + model.max[0]) / 2,
      0,
      (model.min[2] + model.max[2]) / 2,
    );
    const depth = foot.clone().applyMatrix4(camera).length(),
      size = (depth * 1.9 * 0.85) / projection[5] / 4;
    const screen = (y: number) => {
      const p = foot.clone().setY(y).applyMatrix4(camera).applyMatrix4(lens);
      return {
        x: box.left + ((p.x + 1) / 2) * box.width,
        y: box.top + ((1 - p.y) / 2) * box.height,
      };
    };
    const grip = screen(size * 0.45);
    return { ...grip, up: grip.y - screen(size * 0.45 + 0.5).y };
  });

test('dragging the vertical arrow of a wall socket keeps its new height', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (project) => {
    const editor = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(project as unknown as Project);
    await editor.focus({ furnitureIds: ['outlet'], select: true });
    editor.setView('3d');
  }, project);
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  const placed = () =>
    page.evaluate(async () => {
      const { sceneController } = await import('/src/services/sceneController.ts');
      return !sceneController!.animating() && sceneController!.viewFurniture('outlet', 2.5, 0.6);
    });
  await expect.poll(placed).toBe(true);
  await page.waitForTimeout(500);
  const from = await arrow(page);
  await page.mouse.move(from.x, from.y);
  await page.waitForTimeout(200);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - from.up / 2, { steps: 5 });
  await page.mouse.move(from.x, from.y - from.up, { steps: 5 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.screenshot({ path: 'test-results/gizmo-height.png' });
  const raised = (await elevation(page))!;
  expect(raised).toBeGreaterThan(600);
  expect(raised).toBeLessThan(950);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => elevation(page)).toBe(260);
});
