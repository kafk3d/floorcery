import { expect, test, type Page } from '@playwright/test';

async function press(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  await expect(target).toBeAttached();
  await target.dispatchEvent('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 0 });
  await target.dispatchEvent('pointerup', { pointerType: 'mouse', pointerId: 1, button: 0 });
}

test('a door reaches the ceiling from the inspector', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await press(page, '[data-door]');
  const height = page.locator('#dHeight');
  await expect(height).toHaveValue('2100');
  await height.fill('2500');
  await height.press('Tab');
  await expect(height).toHaveValue('2500');
  await page.reload();
  await press(page, '[data-door]');
  await expect(height).toHaveValue('2500');
  await page.getByRole('button', { name: '3D scene', exact: true }).click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20000 });
  expect(errors).toEqual([]);
});
