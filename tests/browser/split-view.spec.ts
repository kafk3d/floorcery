import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const scene = (page: Page, method: 'furnitureBuilds') =>
  page.evaluate(async (method: 'furnitureBuilds') => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    return sceneController![method]();
  }, method);

test('split view shows the plan and the 3D scene side by side and keeps them in step', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.locator('#viewSeg [data-view="split"]').click();
  await expect(page.locator('body.msplit')).toBeAttached({ timeout: 20000 });
  await expect(page.locator('#view3d canvas').first()).toBeVisible({ timeout: 20000 });
  const plan = (await page.locator('#plan').boundingBox())!;
  const view = (await page.locator('#view3d').boundingBox())!;
  expect(Math.abs(plan.x + plan.width - view.x)).toBeLessThan(2);
  expect(plan.width).toBeGreaterThan(300);
  expect(view.width).toBeGreaterThan(300);
  const canvas = (await page.locator('#view3d canvas').first().boundingBox())!;
  expect(Math.round(canvas.width)).toBe(Math.round(view.width));
  await expect(page.locator('#tools')).toBeVisible();
  await expect(page.locator('#modes3d')).toBeVisible();
  await expect(page.locator('#plan')).toHaveCSS('opacity', '1');

  const builds = await scene(page, 'furnitureBuilds');
  const sofa = page.locator('#gFurn .furn[data-type="sofa"]').first();
  const box = (await sofa.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 10, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => scene(page, 'furnitureBuilds')).toBe(builds);
  await page.screenshot({ path: 'test-results/split-view.png' });

  const handle = page.locator('[data-split-resize]');
  const stage = (await page.locator('#stage').boundingBox())!;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.65, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '65');
  expect(await page.evaluate(() => localStorage.getItem('floorcery:split-ratio'))).toBe('0.65');

  await page.keyboard.press('Shift+T');
  await expect(page.locator('body.msplit')).not.toBeAttached();
  await expect(page.locator('#viewSeg [data-view="2d"]')).toHaveClass(/bg-paper|btn/);
  await page.keyboard.press('Shift+T');
  await expect(page.locator('body.msplit')).toBeAttached();
  await page.locator('#viewSeg [data-view="3d"]').click();
  await expect(page.locator('#stage.is3d')).toBeAttached();
  await expect(page.locator('#plan')).toHaveCSS('opacity', '0');
  await page.locator('#viewSeg [data-view="split"]').click();
  await expect(page.locator('#plan')).toHaveCSS('opacity', '1');

  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('body.msplit')).not.toBeAttached();
  await expect(page.locator('#viewSeg [data-view="split"]')).toBeHidden();
  expect(errors).toEqual([]);
});
