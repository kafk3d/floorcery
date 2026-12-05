import { chromium } from '@playwright/test';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto(process.env.FLOORCERY_PREVIEW_URL || 'http://localhost:5276');
  await page.locator('html[data-editor-ready="true"]').waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ timeout: 60000, path: 'docs/assets/floorcery-2d.png' });
  await page.locator('button[data-view="3d"]').click();
  await page.locator('#view3d canvas').waitFor({ timeout: 45000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ timeout: 60000, path: 'docs/assets/floorcery-3d.png' });
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('floorplan:set-site', {
        detail: {
          latitude: 50.4501,
          longitude: 30.5234,
          timeZone: 'Europe/Kyiv',
          label: 'Kyiv, Ukraine',
          north: 0,
        },
      }),
    ),
  );
  await page.getByRole('button', { name: 'Sunlight', exact: true }).click();
  const date = page.getByLabel('Date', { exact: true });
  await date.fill('2024-04-20');
  await date.dispatchEvent('change');
  await date.blur();
  for (const [name, minutes] of [
    ['morning', 510],
    ['noon', 780],
    ['evening', 1110],
  ]) {
    await page.getByLabel('Time of day', { exact: true }).evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, minutes);
    await page.waitForTimeout(1500);
    await page.screenshot({ timeout: 60000, path: `docs/assets/floorcery-sun-${name}.png` });
  }
  await page.getByRole('button', { name: 'Close sunlight study', exact: true }).click();
  await page.locator('[data-mode="walk"]').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ timeout: 60000, path: 'docs/assets/floorcery-walk.png' });
  await page
    .locator('#walkExit')
    .click({ force: true })
    .catch(() => {});
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('button[data-view="2d"]').click();
  await page.waitForTimeout(1200);
  await page.screenshot({ timeout: 60000, path: 'docs/assets/floorcery-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('aside.lib .panel-heading button').click();
  await page.locator('aside.right .panel-heading button').click();
  await page.waitForTimeout(800);
  await page.screenshot({ timeout: 60000, path: 'docs/assets/floorcery-compact.png' });
} finally {
  await browser.close();
}
