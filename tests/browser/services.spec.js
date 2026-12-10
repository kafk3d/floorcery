import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('service points come from the library and print on their own schedule sheet', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('socket');
  await expect(page.locator('#lib .item:visible')).toHaveCount(2);
  await page.locator('#lib .item:visible').first().click();
  await expect(page.locator('#gFurn [data-type="socket"]')).toHaveCount(1);
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.js');
    const id = (type) => catalog.find((item) => item.type === type).id;
    await host.applyBatch({
      requestId: 'more-points',
      expectedRevision: host.getRevision(),
      operations: [
        { type: 'addFurniture', catalogId: id('switch'), cx: 3000, cy: 2500 },
        { type: 'addFurniture', catalogId: id('ceilinglight'), cx: 3000, cy: 3500 },
      ],
    });
  });
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  await dialog.getByTestId('print-phase').selectOption('services');
  const sheet = dialog.locator('[data-print-sheet]');
  await expect(sheet.locator('.service-point')).toHaveCount(3);
  await expect(sheet).toContainText('Points schedule');
  await expect(sheet).toContainText('Ceiling light point');
  await expect(sheet).toContainText('Total points');
  expect(errors).toEqual([]);
});
