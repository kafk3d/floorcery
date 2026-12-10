import { test, expect } from '@playwright/test';
import { choose } from './selectMenu.js';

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
  await choose(dialog.getByTestId('print-phase'), 'services');
  const sheet = dialog.locator('[data-print-sheet]');
  await expect(sheet.locator('.service-point')).toHaveCount(3);
  await expect(sheet).toContainText('Points schedule');
  await expect(sheet).toContainText('Ceiling light point');
  await expect(sheet).toContainText('Total points');
  expect(errors).toEqual([]);
});

test('the contractor package downloads from the file menu and the studio', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const before = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    return host.getRevision();
  });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Contractor package', exact: true }).click();
  const section = page.getByTestId('contractor-package');
  await expect(section).toBeVisible();
  await expect(section).toContainText('exactly as you wrote them');
  const fromMenu = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download contractor package' }).click();
  const menuDownload = await fromMenu;
  expect(menuDownload.suggestedFilename()).toBe('contractor-package.zip');
  const bytes = await (await import('node:fs/promises')).readFile(await menuDownload.path());
  expect(bytes.subarray(0, 4).toString('hex')).toBe('504b0304');
  const text = bytes.toString('utf8');
  expect(text).toContain('quote-request.html');
  expect(text).toContain('drawings/01-proposed-plan.svg');
  expect(text).not.toContain('project.floorcery.json');
  await section.getByLabel('Include the editable project file').check();
  const fromStudio = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download contractor package' }).click();
  const studioBytes = await (
    await import('node:fs/promises')
  ).readFile(await (await fromStudio).path());
  expect(studioBytes.toString('utf8')).toContain('project.floorcery.json');
  const after = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    return host.getRevision();
  });
  expect(after).toBe(before);
  const drawings = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.js');
    await host.applyBatch({
      requestId: 'package-points',
      expectedRevision: host.getRevision(),
      operations: [
        { type: 'captureBaseline' },
        {
          type: 'addFurniture',
          catalogId: catalog.find((item) => item.type === 'waterpoint').id,
          cx: 3000,
          cy: 2500,
        },
      ],
    });
    const { contractorPackageFiles } = await import('/src/export/contractorDownload.js');
    return (await contractorPackageFiles())
      .filter((file) => file.name.endsWith('.svg'))
      .map((file) => [
        file.name,
        new DOMParser()
          .parseFromString(file.content, 'image/svg+xml')
          .getElementsByTagName('parsererror').length,
      ]);
  });
  expect(drawings.map(([name]) => name)).toContain('drawings/04-electrical-and-plumbing-plan.svg');
  expect(drawings.filter(([, invalid]) => invalid)).toEqual([]);
  expect(errors).toEqual([]);
});

test('the studio panel stays on screen without sideways scrolling on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('floorcery:contractor-package')));
  const panel = page.locator('.studio-panel');
  await expect(page.getByTestId('contractor-package')).toBeVisible();
  for (const index of [0, 1, 2, 3]) {
    await panel.locator('.studio-tabs button').nth(index).click();
    const overflow = await panel.evaluate((element) => ({
      left: element.getBoundingClientRect().left,
      sideways: element.scrollWidth - element.clientWidth,
    }));
    expect(overflow.left).toBeGreaterThanOrEqual(0);
    expect(overflow.sideways).toBe(0);
  }
});
