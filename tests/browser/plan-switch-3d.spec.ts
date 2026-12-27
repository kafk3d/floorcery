import { expect, test, type Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { Project } from '../../src/types/project.ts';

const swing = (x: number) => ({
  rect: [x, 2950, x + 800, 3050],
  h: [x, 2950],
  c: [1, 0],
  o: [0, -1],
  len: 800,
});
const plan = (width: number, doors: number[]) => ({
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [[0, 2950, 1000, 3050, 'n']],
    windows: [],
    doors: doors.map(swing),
    slides: [],
    rooms: [
      {
        id: 'room',
        name: 'Room',
        poly: [
          [0, 0],
          [width, 0],
          [width, 2950],
          [0, 2950],
        ],
        mat: 'wood',
        at: [1500, 1500],
      },
    ],
  },
});
const open = (page: Page, project: unknown): Promise<void> =>
  page.evaluate(async (project) => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(project as Project);
    await editor.setView('3d');
  }, project);
const doors = (page: Page): Promise<number> =>
  page.evaluate(
    async () =>
      (await import('/src/services/sceneController.ts')).sceneController!.walkDoors().length,
  );

test('the 3D view shows the doors and room areas of the plan that was just opened', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await open(page, plan(4000, [1000]));
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  const area = page.locator('.rlabel small');
  await expect.poll(() => doors(page)).toBe(1);
  await expect(area).toContainText('11.8');

  await open(page, plan(6000, [1000, 3000]));
  await expect.poll(() => doors(page)).toBe(2);
  await expect(area).toContainText('17.7');
});
