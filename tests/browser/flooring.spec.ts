import { test, expect, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const room = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject().rooms[id];
  }, id);

test('a real flooring product is laid in a room with a pattern and counted in packs', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const id = (await page.locator('#gRooms .room').first().getAttribute('data-room'))!;
  await page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.focus({ roomId: id });
  }, id);
  const panel = page.locator('#panel');
  const section = panel.locator('[data-flooring-section]');
  await expect(section).toBeVisible();
  await section.locator('#flooringSearch').fill('abergele natural');
  await expect(section.locator('[data-flooring]')).toHaveCount(1);
  await section.locator('[data-flooring]').click();
  await expect(section.locator('[data-flooring-current]')).toContainText('Natural Abergele Oak');
  await expect(section.locator('[data-flooring-current]')).toContainText('1292 × 193 × 8 mm');
  await expect(section.locator('[data-flooring-packs]')).toContainText('packs');
  let value = await room(page, id);
  expect(value.mat).toBe('flooring:egger-pro-classic-8:epl064');
  await panel.locator('#flooringPattern').selectOption('brick');
  await panel.locator('#flooringAngle').fill('45');
  await panel.locator('#flooringAngle').press('Enter');
  value = await room(page, id);
  expect(value.layout).toEqual({ pattern: 'brick', angle: 45 });
  await expect(page.locator(`#gRooms [data-room="${id}"]`)).toHaveAttribute(
    'fill',
    'url(#fp-flooring-egger-pro-classic-8-epl064-brick-45)',
  );
  await expect(
    page.locator('#defs #fp-flooring-egger-pro-classic-8-epl064-brick-45'),
  ).toHaveAttribute('patternTransform', 'rotate(45)');
  await page.screenshot({ path: 'test-results/flooring-2d.png' });
  const estimate = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getEstimate({}).rows.find((row) => row.productId);
  });
  expect(estimate!.packs).toBeGreaterThan(0);
  expect(estimate!.wasteRate).toBe(0.13);
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.setView('3d');
  });
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/flooring-3d.png' });
  expect(errors).toEqual([]);
});
