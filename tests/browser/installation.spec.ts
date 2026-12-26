import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
});

const points = (page: Page) =>
  page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host
      .getProject()
      .furniture.filter((item) => item.type === 'socket')
      .map((item) => Number(item.elev) + Number(item.h) / 2);
  });
const placeSocket = async (page: Page) => {
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('socket');
  await page.locator('#lib .item:visible').first().click();
};
const openSettings = (page: Page) =>
  page.locator('.ribbon-help-button[data-icon="settings"]').click();

test('a project height moves placed sockets, applies to new ones and undoes in one step', async ({
  page,
}) => {
  await placeSocket(page);
  expect(await points(page)).toEqual([300]);
  await openSettings(page);
  const settings = page.getByTestId('installation-settings');
  const height = settings.getByLabel('Socket (mm)');
  await height.fill('190');
  await height.press('Tab');
  await expect(settings.getByTestId('installation-status')).toHaveText('Points updated: 1');
  await height.fill('10');
  await height.press('Tab');
  await expect(settings.getByTestId('installation-status')).toHaveText(
    'Enter a height from 40 to 3000 mm.',
  );
  await expect(height).toHaveValue('190');
  await page.keyboard.press('Escape');
  expect(await points(page)).toEqual([190]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => points(page)).toEqual([300]);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => points(page)).toEqual([190]);
  await placeSocket(page);
  await expect.poll(() => points(page)).toEqual([190, 190]);
});

test('ticked standards are saved with the plan and list their gaps', async ({ page }) => {
  await placeSocket(page);
  await openSettings(page);
  const settings = page.getByTestId('installation-settings');
  await settings.getByRole('button', { name: 'France' }).click();
  const french = settings.getByRole('checkbox', { name: /NF C 15-100/ });
  await expect(french).toBeChecked();
  await expect(settings.getByLabel('Light switch (mm)')).toHaveValue('1100');
  await expect(settings.getByTestId('standard-result')).toHaveCount(2);
  await settings.getByTestId('show-gaps').click();
  const audit = page.getByTestId('standards-audit');
  await expect(audit.locator('[data-audit="fr-nf-c-15-100"]')).toContainText('Gaps:');
  await expect(audit).toContainText('not a certificate of compliance');
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await openSettings(page);
  await expect(french).toBeChecked();
  await french.focus();
  await page.keyboard.press('Space');
  await expect(french).not.toBeChecked();
  await expect(settings.getByTestId('standard-result')).toHaveCount(1);
});

test('leaving a height with a click saves it and keeps the focus on the next field', async ({
  page,
}) => {
  await placeSocket(page);
  await openSettings(page);
  const settings = page.getByTestId('installation-settings');
  const height = settings.getByLabel('Socket (mm)');
  const next = settings.getByLabel('Light switch (mm)');
  await height.click({ clickCount: 3 });
  await page.keyboard.type('190');
  await next.click();
  await expect(settings.getByTestId('installation-status')).toHaveText('Points updated: 1');
  await expect(height).toHaveValue('190');
  await expect(next).toBeFocused();
});

test('the United States preset sets US faces and checks socket spacing', async ({ page }) => {
  await placeSocket(page);
  await openSettings(page);
  const settings = page.getByTestId('installation-settings');
  await settings.getByRole('button', { name: 'United States' }).click();
  await expect(settings.getByLabel('Socket (mm)')).toHaveValue('410');
  await expect(settings.getByRole('checkbox', { name: /NEC/ })).toBeChecked();
  await expect(settings.getByRole('checkbox', { name: /Fair Housing/ })).not.toBeChecked();
  expect(await points(page)).toEqual([410]);
  await settings.getByTestId('show-gaps').click();
  await expect(page.getByText('Sockets too far apart').first()).toBeVisible();
});
