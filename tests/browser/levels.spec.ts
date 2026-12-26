import { test, expect, type Page } from '@playwright/test';
import type { Project } from '../../src/types/project.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const project = (page: Page): Promise<Project> =>
  page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject();
  });

test('levels are added, switched, traced over the level below and joined by stairs', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const switcher = page.locator('[data-level-switcher]');
  await expect(switcher).toBeVisible();
  await expect(switcher.locator('[data-level-step="up"]')).toBeDisabled();

  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('stairwell');
  await page.locator('#lib .item:visible').first().click();
  const placed = (await project(page)).furniture.find((item) => item.type === 'stair-straight');
  expect(placed!.toLevel).toBeUndefined();

  await switcher.getByRole('button', { name: 'Level 1' }).click();
  await page.locator('[data-level-add="above"]').click();
  await expect(switcher.getByRole('button', { name: 'Level 2' })).toBeVisible();
  let value = await project(page);
  expect(value.activeLevelId).toBe('level-2');
  expect(value.levels!.map((level) => level.id)).toEqual(['level-1', 'level-2']);
  expect(value.architecture!.walls!.length).toBeGreaterThan(0);
  expect(value.furniture).toEqual([]);
  const lower = value.levels![0].content!.furniture!.find((item) => item.type === 'stair-straight');
  expect(lower!.toLevel).toBe('level-2');
  await expect(page.locator('#gUnderlay polygon').first()).toBeAttached();
  await expect(page.locator('#gVoids [data-void]')).toHaveCount(1);
  await expect(page.locator('#gVoids line')).toHaveCount(3);
  await page.screenshot({ path: 'test-results/levels-2d-upper.png' });

  await page.locator('[data-level-height]').fill('3000');
  await page.locator('[data-level-height]').press('Enter');
  await page.locator('[data-level-name]').fill('Upstairs');
  await page.locator('[data-level-name]').press('Enter');
  await expect(switcher.getByRole('button', { name: 'Upstairs' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.keyboard.press('PageDown');
  value = await project(page);
  expect(value.activeLevelId).toBe('level-1');
  expect(value.furniture.some((item) => item.id === lower!.id)).toBe(true);
  await expect(page.locator('#gVoids [data-void]')).toHaveCount(0);
  await expect(page.locator('#gFurn .stair-opening')).toHaveCount(1);

  await page.locator('#gFurn [data-type="stair-straight"]').click();
  await expect(page.locator('#panel [data-furniture-property="toLevel"]')).toHaveValue('level-2');
  await expect(page.locator('#panel [data-stair-readout="linkedRise"]')).toBeVisible();

  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  value = await project(page);
  expect(value.activeLevelId).toBe('level-2');
  await page.keyboard.press('Control+Shift+z');
  await page.keyboard.press('Control+Shift+z');

  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  value = await project(page);
  expect(value.levels).toHaveLength(2);
  await expect(switcher.getByRole('button', { name: /Upstairs|Level 1/ })).toBeVisible();

  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.setView('3d');
  });
  await expect(page.locator('#stage.is3d')).toBeVisible();
  await expect(page.locator('[data-level-visibility]')).toBeVisible();
  await page.locator('[data-levels-view="all"]').click();
  await expect(page.locator('[data-levels-view="all"]')).toHaveClass(/on/);
  const groups = await page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    return sceneController!.levelGroups();
  });
  const other = value.activeLevelId === 'level-1' ? 'level-2' : 'level-1';
  expect(groups.map((group) => group.id)).toEqual([other]);
  expect(Math.sign(groups[0].y)).toBe(other === 'level-2' ? 1 : -1);
  expect(groups[0].meshes).toBeGreaterThan(4);
  await page.screenshot({ path: 'test-results/levels-3d.png' });
  expect(errors).toEqual([]);
});

test('leaving the level height with a click saves it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.locator('[data-level-switcher]').getByRole('button', { name: 'Level 1' }).click();
  await page.locator('[data-level-height]').click({ clickCount: 3 });
  await page.keyboard.type('2700');
  await page.locator('[data-level-slab]').click();
  await expect.poll(async () => (await project(page)).architecture?.ceilingHeight).toBe(2700);
});
