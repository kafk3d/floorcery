import { expect, test, type Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { SceneController } from '../../src/services/sceneController.ts';
import type { Project } from '../../src/types/project.ts';

const swing = (name: string, x: number) => ({
  name,
  rect: [x, 2950, x + 800, 3050],
  h: [x, 2950],
  c: [1, 0],
  o: [0, -1],
  len: 800,
});
const project = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [
    {
      id: 'cupboard',
      type: 'dooropen',
      name: 'Cupboard door',
      cx: 3000,
      cy: 6000,
      w: 900,
      d: 100,
      rot: 0,
      color: '#c8ab8d',
    },
  ],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [
      [0, 2950, 1000, 3050, 'n'],
      [1800, 2950, 4000, 3050, 'n'],
      [4800, 2950, 6000, 3050, 'n'],
      [0, 5950, 6000, 6050, 'n'],
    ],
    windows: [],
    doors: [swing('Closet', 1000), swing('Hall', 4000)],
    slides: [],
    rooms: [
      {
        id: 'room',
        name: 'Room',
        poly: [
          [0, 0],
          [6000, 0],
          [6000, 5950],
          [0, 5950],
        ],
        mat: 'wood',
        at: [3000, 1500],
      },
    ],
  },
};

const scene = <R, A>(page: Page, run: (scene: SceneController, arg: A) => R, arg: A): Promise<R> =>
  page.evaluate(
    async ({ source, arg }) => {
      const { sceneController } = await import('/src/services/sceneController.ts');
      return new Function('scene', 'arg', `return (${source})(scene, arg)`)(sceneController, arg);
    },
    { source: run.toString(), arg },
  );
const press = async (page: Page, selector: string): Promise<void> => {
  const target = page.locator(selector).first();
  await target.dispatchEvent('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 0 });
  await target.dispatchEvent('pointerup', { pointerType: 'mouse', pointerId: 1, button: 0 });
};
const setView = (page: Page, mode: '2d' | '3d'): Promise<void> =>
  page.evaluate(async (mode) => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await editor.setView(mode);
  }, mode);
const openness = async (page: Page): Promise<number[]> =>
  (await scene(page, (s) => s.walkDoors(), null)).map(({ leaves }) => leaves[0].amount);
const walkedTo = async (page: Page, ms: number): Promise<number> => {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(ms);
  await page.keyboard.up('KeyW');
  return (await scene(page, (s) => s.walker(), null)).y;
};

test('chosen doors start closed in 3D, stay closed after a reload and open on request', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    if (!error.message.includes('pointer lock')) errors.push(error.message);
  });
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (project) => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(project as unknown as Project);
  }, project);
  await setView(page, '3d');
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  expect(await openness(page)).toEqual([1, 1, 1]);

  await setView(page, '2d');
  await press(page, '[data-door="0"]');
  const existing = page.locator('#dClosed');
  await expect(existing).not.toBeChecked();
  await page.getByText('Starts closed in 3D', { exact: true }).click();
  await expect(existing).toBeChecked();
  await press(page, '#gFurn [data-fid="cupboard"]');
  const placed = page.locator('[data-furniture-property="startsClosed"]');
  await expect(placed).not.toBeChecked();
  await placed.focus();
  await page.keyboard.press('Space');
  await expect(placed).toBeChecked();
  await setView(page, '3d');
  await expect.poll(() => openness(page)).toEqual([0, 0, 1]);

  await setView(page, '2d');
  await page.locator('#undo').click();
  await setView(page, '3d');
  await expect.poll(() => openness(page)).toEqual([1, 0, 1]);

  await page.evaluate(async () => {
    await (await (await import('/src/services/editorHost.ts')).getEditorHost()).flush();
  });
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await setView(page, '3d');
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  await expect.poll(() => openness(page)).toEqual([1, 0, 1]);

  await expect.poll(() => scene(page, (s) => s.animating(), null)).toBe(false);
  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(() => scene(page, (s) => s.walking(), null)).toBe(true);
  await page.locator('#walkOverlay').click();
  await expect(page.locator('#walkOverlay')).toBeHidden();
  const face = () => scene(page, (s) => void s.walkTo(1400, 4500, { x: 1400, y: 3000 }), null);
  await face();
  expect(await walkedTo(page, 1500)).toBeGreaterThan(3050);
  await face();
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await openness(page))[1].toFixed(1)).toBe('1.0');
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await scene(page, (s) => s.walker(), null)).y, { timeout: 15000 })
    .toBeLessThan(2800);
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

test('a built-in door drawn shut keeps starting shut until the box is cleared', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(editor.newProjectFromLayout('1'));
  });
  await setView(page, '3d');
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  expect(await openness(page)).toEqual([0, 0, 1]);
  await setView(page, '2d');
  await press(page, '[data-door="0"]');
  await expect(page.locator('#dClosed')).toBeChecked();
  await page.getByText('Starts closed in 3D', { exact: true }).click();
  await expect(page.locator('#dClosed')).not.toBeChecked();
  await setView(page, '3d');
  await expect.poll(() => openness(page)).toEqual([1, 0, 1]);
});
