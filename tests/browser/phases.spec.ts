import { test, expect } from '@playwright/test';
import { choose } from './selectMenu.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('an existing condition drives the change overlay, estimate and phase drawings', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.locator('.studio-toggle').click();
  await page.getByRole('tab', { name: 'Plans / Versions', exact: true }).click();
  const phases = page.getByTestId('phase-panel');
  await phases.getByRole('button', { name: 'Mark current plan as existing' }).click();
  await expect(phases.getByTestId('phase-summary')).toHaveText(
    'Walls to remove: 0 · new walls: 0 · door and window changes: 0',
  );
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.applyBatch({
      requestId: 'phase-wall',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addWall',
          wall: {
            id: 'phase-wall',
            start: { x: 1200, y: 1500 },
            end: { x: 3000, y: 1500 },
            thickness: 100,
            height: 2600,
            type: 'partition',
          },
        },
      ],
    });
  });
  await expect(phases.getByTestId('phase-summary')).toContainText('new walls: 1');
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Changes from existing' }).click();
  await expect(page.locator('#gPhase .phase-new')).toHaveCount(1);
  const estimate = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host
      .getEstimate({ renovation: true })
      .rows.find((row) => row.id === 'renovation:partitions');
  });
  expect(estimate!.netQuantity).toBeCloseTo(4.68, 3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  await expect(dialog.locator('[data-print-sheet] > svg')).toBeVisible();
  await choose(dialog.getByTestId('print-phase'), 'demolition');
  await expect(dialog.locator('[data-print-sheet]')).toContainText('Existing to remove');
  await choose(dialog.getByTestId('print-phase'), 'construction');
  await expect(dialog.locator('[data-print-sheet] .phase-new')).toHaveCount(1);
  await expect(dialog.locator('[data-print-sheet]')).toContainText('New work plan');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await expect(page.locator('#gPhase .phase-new')).toHaveCount(1);
  expect(errors).toEqual([]);
});
