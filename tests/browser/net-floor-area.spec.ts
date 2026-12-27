import { expect, test } from '@playwright/test';
import { choose } from './selectMenu.ts';
import type { Polygon, Project } from '../../src/types/project.ts';

const room = (id: string, name: string, poly: Polygon) => ({
  id,
  name,
  mat: 'wood',
  poly,
  at: [poly[0][0] + 1000, poly[0][1] + 500],
});
const project = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [
      [-100, -100, 5100, 0, 'n'],
      [-100, 4000, 5100, 4100, 'n'],
      [-100, 0, 0, 4000, 'n'],
      [5000, 0, 5100, 4000, 'n'],
    ],
    windows: [],
    doors: [],
    slides: [],
    rooms: [
      room('living', 'Living Room', [
        [0, 0],
        [5000, 0],
        [5000, 4000],
        [0, 4000],
      ]),
      room('outside', 'Balkon', [
        [0, 4100],
        [5000, 4100],
        [5000, 5600],
        [0, 5600],
      ]),
    ],
  },
};

test('the overview gives the net floor area with and without the balcony', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
    localStorage.setItem('floorplan:area-units', 'metric');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (project) => {
    const editor = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(project as unknown as Project);
  }, project);
  const panel = page.locator('#panel'),
    total = panel.getByText('Net floor area', { exact: true }).locator('..'),
    indoor = panel.getByTestId('net-without-balconies');
  await expect(total).toContainText('27.50 m²');
  await expect(indoor).toHaveCount(0);

  await panel.locator('tr[data-room="outside"]').click();
  await choose(panel.getByRole('combobox', { name: 'Room type' }), 'balcony');
  await panel.locator('#back').click();
  await expect(total).toContainText('27.50 m²');
  await expect(indoor).toHaveText('Excluding balconies20.00 m²');

  await page.locator('#undo').click();
  await expect(indoor).toHaveCount(0);
  await page.locator('#redo').click();
  await expect(indoor).toContainText('20.00 m²');
});
