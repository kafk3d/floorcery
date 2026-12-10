import { test, expect } from '@playwright/test';
import { auditLayout } from './layoutChecks.js';

const locales = ['en', 'ru', 'de', 'el', 'ar', 'ja'];
const widths = [
  [390, 844],
  [1024, 768],
  [1440, 900],
];

for (const [width, height] of widths)
  test(`toolbar and canvas controls fit at ${width}px in every tested language`, async ({
    browser,
  }) => {
    const problems = [];
    for (const locale of locales) {
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: width < 1024,
      });
      await context.addInitScript((code) => {
        localStorage.setItem('floorplan:guide-enabled:v1', '0');
        localStorage.setItem('floorplan:guide-seen:v1', '1');
        localStorage.setItem('floorplan:locale', code);
      }, locale);
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute(
        'lang',
        locale === 'en' ? /^en/ : new RegExp(`^${locale}`),
      );
      for (const scenario of ['idle', 'studio']) {
        if (scenario === 'studio') await page.locator('.studio-toggle').click();
        const { issues } = await page.evaluate(auditLayout, scenario);
        for (const issue of issues)
          problems.push(`${locale} ${scenario}: ${issue.kind} ${issue.target}`);
      }
      await context.close();
    }
    expect(problems).toEqual([]);
  });
