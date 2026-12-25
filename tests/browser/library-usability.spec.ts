import { test, expect, type Page } from '@playwright/test';
import { choose } from './selectMenu.ts';
import { LIB } from '../../src/data/catalog.ts';
import { catalog } from '../../src/services/catalogIndex.ts';

const favoritesKey = 'floorplan:library-favorites:v1',
  recentKey = 'floorplan:library-recent:v1';
const firstItems = LIB[0].items.slice(0, 3);
const openGroup = (page: Page, group: number) =>
  page.locator(`#lib [data-group="${group}"] > summary`).click();

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('favorites toggle by keyboard without placing and persist by stable ID across reload', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#lib > .lib-accordion[open]')).toHaveCount(0);
  await openGroup(page, 0);
  const card = page.locator('#lib [data-group="0"] .item').first(),
    star = card.locator('.favorite-btn');
  await expect(card).toBeVisible();
  const count = await page.locator('#gFurn .furn').count();
  await star.focus();
  await page.keyboard.press('Space');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gFurn .furn')).toHaveCount(count);
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), favoritesKey),
  ).toEqual([firstItems[0][5]!.id!]);
  const favorites = page.locator('#lib [data-group="-1"]');
  await expect(favorites.locator('.lib-accordion-count')).toHaveText('1');
  await expect(favorites).not.toHaveAttribute('open');
  await expect(page.locator('#lib details[data-group="0"]')).toHaveAttribute('open');
  await page.reload();
  await expect(favorites).not.toHaveAttribute('open');
  await openGroup(page, -1);
  await expect(favorites.locator('.favorite-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#lib .lib-accordion').first()).toHaveAttribute('data-group', '-1');
  await favorites.locator('.favorite-btn').focus();
  await page.keyboard.press('Enter');
  await expect(favorites).toHaveCount(0);
  await expect(page.locator('#lib [data-group="0"] > summary')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card.locator('.favorite-btn')).toHaveAttribute('aria-pressed', 'false');
});

test('large favorites collections page lazily and preserve closed accordions through rebuilds', async ({
  page,
}) => {
  const ids = catalog.slice(0, 120).map((item) => item.id);
  await page.addInitScript(
    ({ favoritesKey, ids }) => localStorage.setItem(favoritesKey, JSON.stringify(ids)),
    { favoritesKey, ids },
  );
  await page.goto('/');
  const favorites = page.locator('#lib [data-group="-1"]'),
    cards = favorites.locator('.item');
  await openGroup(page, -1);
  await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(48);
  expect(await cards.count()).toBeLessThan(ids.length);
  await expect
    .poll(async () => {
      await cards.last().scrollIntoViewIfNeeded();
      return cards.count();
    })
    .toBe(ids.length);
  await favorites.locator('summary').click();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('floorplan:render-style-changed')),
  );
  await expect(favorites).not.toHaveAttribute('open');
  await expect(cards).toHaveCount(0);
  await favorites.locator('summary').click();
  await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(48);
  expect(await cards.count()).toBeLessThan(ids.length);
});

test('recent placements include click, keyboard and drag with unique newest IDs first', async ({
  page,
}) => {
  await page.goto('/');
  await openGroup(page, 0);
  const bedroom = page.locator('#lib [data-group="0"]');
  await bedroom.locator('.item').nth(0).click();
  await expect(page.locator('#lib [data-group="-2"] .lib-accordion-count')).toHaveText('1');
  await bedroom.locator('.item').nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#lib [data-group="-2"] .lib-accordion-count')).toHaveText('2');
  const card = bedroom.locator('.item').nth(2);
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!,
    stage = (await page.locator('#stage').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.6, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('#lib [data-group="-2"] .lib-accordion-count')).toHaveText('3');
  await bedroom.locator('.item').nth(0).click();
  const expected = [firstItems[0][5]!.id!, firstItems[2][5]!.id!, firstItems[1][5]!.id!];
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), recentKey)).toEqual(
    expected,
  );
  await page.reload();
  await openGroup(page, -2);
  await expect(page.locator('#lib [data-group="-2"] .item')).toHaveCount(3);
});

test('fit limits allow rotation and combine with brand and article search, counts and empty status', async ({
  page,
}) => {
  const product = catalog.find((item) => item.product?.brand === 'IKEA' && item.w > item.d)!;
  await page.goto('/');
  await page.getByRole('button', { name: 'Fits within', exact: true }).click();
  await page
    .getByRole('spinbutton', { name: 'Max width (mm)', exact: true })
    .fill(String(product.d));
  await page
    .getByRole('spinbutton', { name: 'Max depth (mm)', exact: true })
    .fill(String(product.w));
  await choose(page.getByRole('combobox', { name: 'Brand / source', exact: true }), 'IKEA');
  await page
    .getByRole('searchbox', { name: 'Search furniture', exact: true })
    .fill(product.product!.articleNumber!.replaceAll('.', '-'));
  await expect(page.locator('#lib > .lib-accordion[open]')).toHaveCount(0);
  await page.locator('#lib > .lib-accordion:not([hidden]) > summary').click();
  await expect(page.locator('#lib .item:visible')).toHaveCount(1);
  await expect(page.locator('#lib .lib-accordion:not([hidden]) .lib-accordion-count')).toHaveText(
    '1',
  );
  await page
    .getByRole('spinbutton', { name: 'Max width (mm)', exact: true })
    .fill(String(product.d - 1));
  await expect(page.locator('#lib .item:visible')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).clear();
  await page.getByRole('spinbutton', { name: 'Max width (mm)', exact: true }).fill('1');
  await expect(
    page.getByRole('status').filter({ hasText: 'No furniture matches these filters.' }),
  ).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Max width (mm)', exact: true }).clear();
  await page.getByRole('spinbutton', { name: 'Max depth (mm)', exact: true }).clear();
  await choose(page.getByRole('combobox', { name: 'Brand / source', exact: true }), 'generic');
  await expect(page.locator('#lib .lib-accordion[data-brand]:not([hidden])')).toHaveCount(0);
  await expect(page.locator('#lib > .lib-accordion[open]')).toHaveCount(0);
  await page.locator('#lib > .lib-accordion:not([hidden]) > summary').first().click();
  await expect(page.locator('#lib .item:visible').first()).toBeVisible();
});

test('room and source filters keep categories manual and align the IKEA logo', async ({ page }) => {
  await page.goto('/');
  const opened = page.locator('#lib > .lib-accordion[open]');
  const headers = page.locator('#lib > .lib-accordion:not([hidden]) > summary');
  await headers.first().click();
  await choose(page.getByRole('combobox', { name: 'Room', exact: true }), 'living');
  await expect(opened).toHaveCount(0);
  await headers.first().click();
  await expect(opened).toHaveCount(1);
  const source = page.getByRole('combobox', { name: 'Brand / source', exact: true });
  await source.click();
  const ikea = page.getByRole('option', { name: 'IKEA', exact: true });
  await expect(ikea.locator('svg')).toHaveAttribute('preserveAspectRatio', 'xMinYMid meet');
  await ikea.click();
  await expect(opened).toHaveCount(0);
  await headers.first().click();
  await expect(opened).toHaveCount(1);
});

test('personal groups work in the collapsed flyout with star and clock icons', async ({ page }) => {
  await page.goto('/');
  await openGroup(page, 0);
  await page.locator('#lib [data-group="0"] .favorite-btn').first().click();
  await page.locator('#lib [data-group="0"] .item').nth(1).click();
  const library = page.locator('aside.lib');
  await library.locator('.panel-heading button').click();
  const favorites = library.getByRole('button', { name: 'Favorites', exact: true }),
    recent = library.getByRole('button', { name: 'Recent', exact: true });
  await expect(favorites.locator('.lucide-star')).toHaveCount(1);
  await expect(recent.locator('.lucide-clock')).toHaveCount(1);
  await favorites.focus();
  await page.keyboard.press('ArrowRight');
  const flyout = page.locator('[data-panel-flyout]:visible');
  await expect(flyout.locator('[data-group="-1"] .item').first()).toBeFocused();
  await flyout.locator('[data-group="-1"] .item').first().press('Enter');
  await recent.focus();
  await page.keyboard.press('ArrowRight');
  await expect(flyout.locator('[data-group="-2"] .item')).toHaveCount(2);
  await expect(flyout.locator('[data-group="-2"] .item').first()).toBeFocused();
  await flyout.locator('[data-group="-2"] .favorite-btn').first().click();
  await expect(favorites).toHaveCount(0);
});

test('unknown stored IDs are skipped and recent IDs remain capped at twelve', async ({ page }) => {
  const ids = catalog.slice(0, 14).map((item) => item.id);
  await page.addInitScript(
    ({ favoritesKey, recentKey, ids }) => {
      localStorage.setItem(favoritesKey, JSON.stringify(['unknown:catalog:item', ids[0], ids[0]]));
      localStorage.setItem(recentKey, JSON.stringify(['unknown:catalog:item', ...ids]));
    },
    { favoritesKey, recentKey, ids },
  );
  await page.goto('/');
  await expect(page.locator('#lib [data-group="-1"] .lib-accordion-count')).toHaveText('1');
  await expect(page.locator('#lib [data-group="-2"] .lib-accordion-count')).toHaveText('11');
  await page.locator('#lib [data-group="0"] > summary').click();
  const picked = page.locator('#lib [data-group="0"] .item').nth(13);
  const [ci, ii] = (await picked.getAttribute('data-key'))!.split(':').map(Number);
  await picked.click();
  const recent = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), recentKey);
  expect(recent).toHaveLength(12);
  expect(recent[0]).toBe(LIB[ci].items[ii][5]!.id!);
  expect(new Set(recent).size).toBe(12);
});

test('unavailable browser storage does not prevent favorites or placement', async ({ page }) => {
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem,
      write = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) {
      if (key.startsWith('floorplan:library-')) throw new Error('Storage unavailable');
      return read.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('floorplan:library-')) throw new Error('Storage unavailable');
      return write.call(this, key, value);
    };
  });
  await page.goto('/');
  await openGroup(page, 0);
  await page.locator('#lib [data-group="0"] .favorite-btn').first().click();
  await expect(page.locator('#lib [data-group="-1"] .lib-accordion-count')).toHaveText('1');
  await page.locator('#lib [data-group="0"] .item').first().click();
  await expect(page.locator('#lib [data-group="-2"] .lib-accordion-count')).toHaveText('1');
});

test('library categories open one at a time except while searching', async ({ page }) => {
  await page.goto('/');
  const groups = page.locator('#lib > .lib-accordion');
  await expect(page.locator('#lib > .lib-accordion[open]')).toHaveCount(0);
  await groups.nth(1).locator('summary').click();
  await groups.nth(2).locator('summary').click();
  await expect(page.locator('#lib > .lib-accordion[open]')).toHaveCount(1);
  await expect(groups.nth(2)).toHaveAttribute('open', '');
  await page.getByRole('searchbox').first().fill('chair');
  await expect
    .poll(() => page.locator('#lib > .lib-accordion[open]:not([hidden])').count())
    .toBeGreaterThan(1);
  await page.getByRole('searchbox').first().fill('');
  await expect(page.locator('#lib > .lib-accordion[open]')).toHaveCount(1);
  await expect(groups.nth(2)).toHaveAttribute('open', '');
});
