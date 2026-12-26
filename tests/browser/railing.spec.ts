import { expect, test, type Page } from '@playwright/test';

async function press(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector).first();
  await expect(target).toBeAttached();
  await target.dispatchEvent('pointerdown', { pointerType: 'mouse', pointerId: 1, button: 0 });
  await target.dispatchEvent('pointerup', { pointerType: 'mouse', pointerId: 1, button: 0 });
}

test('a wall becomes a railing from the inspector', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await press(page, '#gWalls [data-wall]');
  await expect(page.locator('#wType')).toBeAttached();
  await page.locator('#wType').evaluate((select: HTMLSelectElement) => {
    select.value = 'railing';
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#gWalls line[stroke-dasharray="20 94"]')).toHaveCount(1);
  await expect(page.locator('#wType')).toHaveValue('railing');
  await page.reload();
  await expect(page.locator('#gWalls line[stroke-dasharray="20 94"]')).toHaveCount(1);
  await page.getByRole('button', { name: '3D scene', exact: true }).click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20000 });
  expect(errors).toEqual([]);
});
