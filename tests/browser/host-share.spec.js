import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('a host share action adds a Share button and a File menu entry', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const share = page.getByRole('button', { name: 'Share', exact: true });
  await expect(share).toHaveCount(0);
  await page.evaluate(async () => {
    const { hostActions } = await import('/src/stores/hostActions.js');
    window.shareCalls = 0;
    hostActions.share = () => window.shareCalls++;
  });
  await expect(share).toBeVisible();
  await share.click();
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Share…', exact: true }).click();
  expect(await page.evaluate(() => window.shareCalls)).toBe(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(share).toBeVisible();
  await page.evaluate(async () => {
    const { hostActions } = await import('/src/stores/hostActions.js');
    hostActions.share = null;
  });
  await expect(share).toHaveCount(0);
});
