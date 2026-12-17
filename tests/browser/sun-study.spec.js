import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('the compass opens the sun study on the plan and sunlight falls through the windows', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const compass = page.locator('[data-north-arrow]');
  await expect(compass).toBeVisible();
  await expect(page.locator('#gSun polygon')).toHaveCount(0);
  await compass.click();
  await expect(compass).toHaveAttribute('aria-pressed', 'true');
  const panel = page.getByRole('region', { name: 'Sunlight' });
  await expect(panel).toBeVisible();
  await panel.getByLabel('Date', { exact: true }).fill('2026-06-21');
  await panel.getByLabel('Date', { exact: true }).dispatchEvent('change');
  const lit = async (minutes) => {
    await panel.getByRole('slider', { name: 'Time of day' }).fill(String(minutes));
    return page.locator('#gSun [data-sun-patch]').count();
  };
  const morning = await lit(540);
  const evening = await lit(1080);
  expect(morning + evening).toBeGreaterThan(0);
  await expect(page.locator('[data-sun-mark]')).toBeVisible();
  expect(await lit(30)).toBe(0);
  await lit(1110);
  await page.screenshot({ path: 'test-results/sun-2d.png' });
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    await host.setView('3d');
  });
  await expect(panel).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    await host.setView('2d');
  });
  await compass.click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#gSun polygon')).toHaveCount(0);
  expect(errors).toEqual([]);
});
