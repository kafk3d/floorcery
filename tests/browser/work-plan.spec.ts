import { test, expect } from '@playwright/test';
import { choose } from './selectMenu.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('the work plan schedules packages, keeps statuses and survives reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.locator('.studio-toggle').click();
  await page.getByRole('tab', { name: 'Work plan', exact: true }).click();
  const plan = page.getByTestId('work-plan');
  await expect(plan.locator('[data-package="painting"]')).toBeVisible();
  await expect(plan.locator('[data-package="tiling"]')).toBeVisible();
  const before = Number((await plan.getByTestId('work-total').innerText()).split(' ')[0]);
  await plan.getByTestId('work-start').fill('2026-12-14');
  await plan.getByTestId('work-start').dispatchEvent('change');
  await expect(plan.getByTestId('work-finish')).toContainText('Estimated finish');
  await choose(plan.getByLabel('Status: Wall tiling'), 'doing');
  await plan.getByLabel('Include: Furniture and fittings').uncheck();
  await expect(plan.locator('[data-package="furnishing"]')).toHaveClass(/excluded/);
  const after = Number((await plan.getByTestId('work-total').innerText()).split(' ')[0]);
  expect(after).toBeLessThan(before);
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.locator('.studio-toggle').click();
  await page.getByRole('tab', { name: 'Work plan', exact: true }).click();
  await expect(plan.getByLabel('Status: Wall tiling')).toHaveText('In progress');
  await expect(plan.locator('[data-package="furnishing"]')).toHaveClass(/excluded/);
  await expect(plan.getByTestId('work-start')).toHaveValue('2026-12-14');
  await plan.screenshot({ path: 'test-results/work-plan.png' });
  expect(errors).toEqual([]);
});
