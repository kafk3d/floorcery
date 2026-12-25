import { test, expect } from '@playwright/test';
import { choose } from './selectMenu.ts';
import { newPlan } from './plans.ts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { normalizeArchitecture } from '../../src/architecture/adapters/legacyLayoutAdapter.ts';
import type { Mesh } from 'three';
import type { LibraryItem } from '../../src/types/catalog.ts';
import type { FurniturePatch } from '../../src/types/project.ts';

type ToolContent = { type: string; text?: string; data?: string };
type ToolResult = { isError?: boolean; content: ToolContent[] };
type ProductReference = { brand: string; articleNumber: string };
type ExpandedMaterial = { name: string; assetKey?: string };
type ExpandedCatalogEntry = { type: string; metadata: { id: string } };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});
test('editor boots, filters furniture, resizes panels and switches locales without loading 3D', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await expect(page.locator('#brandTitle')).toHaveText('Floorcery');
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').some((entry) => entry.name.includes('/threeScene')),
    ),
  ).toBe(false);
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('sofa');
  await expect(page.locator('#lib .item:visible')).not.toHaveCount(0);
  await expect(
    page.locator('#lib .item:visible').filter({ hasText: 'Sofa' }).first(),
  ).toBeVisible();
  const separator = page.getByRole('separator', { name: 'Resize furniture library' });
  await separator.focus();
  await page.keyboard.press('ArrowRight');
  await expect(separator).toHaveAttribute('aria-valuenow', '276');
  await choose(page.getByRole('combobox', { name: 'Language', exact: true }), 'pl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  await choose(page.locator('#langSel [role="combobox"]'), 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'test-results/floorcery-desktop.png' });
});
test('library renders sections in pages and searches unrendered product articles', async ({
  page,
}) => {
  const product = JSON.parse(readFileSync('src/data/productReferences.json', 'utf8'))
    .filter((item: ProductReference) => item.brand === 'IKEA')
    .at(-1);
  await page.goto('/');
  await expect(page.locator('#lib .lib-accordion').first()).toBeVisible();
  expect(await page.locator('#lib .item').count()).toBe(0);
  const storage = page
    .locator('#lib .lib-accordion')
    .filter({ has: page.locator('summary', { hasText: 'Storage' }) });
  await expect(storage).not.toHaveAttribute('open');
  await storage.locator('summary').click();
  await expect(storage.locator('.item')).toHaveCount(48);
  await expect(page.locator('#lib .lib-accordion[open]')).toHaveCount(1);
  await storage.locator('.lib-sentinel').scrollIntoViewIfNeeded();
  await expect(storage.locator('.item')).toHaveCount(96);
  await storage.locator('summary').click();
  await expect(storage).not.toHaveAttribute('open');
  const search = page.getByRole('searchbox', { name: 'Search furniture', exact: true });
  await search.fill(product.articleNumber.replace(/\D/g, ''));
  await expect(page.locator('#lib .item')).toHaveCount(1);
  await expect(page.locator('#lib .item')).toContainText(product.articleNumber);
  await expect(page.locator('#lib .item [data-brand-badge] svg')).toHaveCount(1);
  await search.fill('no-matching-furniture-article');
  await expect(page.locator('#lib .item')).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'no-matching-furniture-article' }),
  ).toBeVisible();
  await search.clear();
  await expect(page.locator('#lib .lib-accordion[open]')).toHaveCount(0);
  await expect(storage.locator('.item')).toHaveCount(0);
  await choose(page.getByRole('combobox', { name: 'Brand / source', exact: true }), 'IKEA');
  await expect(page.locator('#lib .lib-accordion[open]')).toHaveCount(0);
  await page.locator('#lib .lib-accordion:not([hidden]) > summary').first().click();
  await expect(page.locator('#lib .item:visible').first()).toBeVisible();
  const visible = await page.locator('#lib .item:visible').count();
  await expect(page.locator('#lib .item:visible [data-brand-badge]')).toHaveCount(visible);
  await choose(page.getByRole('combobox', { name: 'Room', exact: true }), 'bedroom');
  await expect(
    page.locator('#lib .lib-accordion:not([hidden]) summary', { hasText: 'Kitchen' }),
  ).toHaveCount(0);
});

test('library rebuilds preserve search results and the preceding open groups', async ({ page }) => {
  const product = JSON.parse(readFileSync('src/data/productReferences.json', 'utf8'))
    .filter((item: ProductReference) => item.brand === 'IKEA')
    .at(-1);
  await page.goto('/');
  await expect(page.locator('#lib .lib-accordion').first()).toBeVisible();
  const storage = page
    .locator('#lib .lib-accordion')
    .filter({ has: page.locator('summary', { hasText: 'Storage' }) });
  await storage.locator('summary').click();
  await expect(storage.locator('.item')).toHaveCount(48);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('floorplan:render-style-changed')),
  );
  await expect(storage).toHaveAttribute('open');
  await expect(storage.locator('.item')).toHaveCount(48);
  const search = page.getByRole('searchbox', { name: 'Search furniture', exact: true });
  await search.fill(product.articleNumber);
  await expect(page.locator('#lib .item')).toHaveCount(1);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('floorplan:render-style-changed')),
  );
  await expect(page.locator('#lib .item')).toHaveCount(1);
  await expect(page.locator('#lib .item')).toContainText(product.articleNumber);
  await search.clear();
  await expect(storage).toHaveAttribute('open');
  await expect(storage.locator('.item')).toHaveCount(48);
  await expect(page.locator('#lib .lib-accordion[open]')).toHaveCount(1);
});

test('MCP edits the live editor atomically, captures both views, and persists across reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await newPlan(page, 'layout:empty');
  await expect(page.locator('#layoutType')).toHaveValue('empty');
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-browser-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await client.callTool({ name, arguments: args });
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse((response.content as { text: string }[])[0].text);
  };
  try {
    const { sessions } = await call('list_sessions');
    const sessionId = sessions.at(-1).id;
    expect((await call('get_project_schema', { sessionId })).capabilities).toContain(
      'roomPolygons',
    );
    const floorPlan = JSON.parse(readFileSync('tests/fixtures/agent-floor-plan.json', 'utf8'));
    const original = await call('get_project', { sessionId });
    const built = await call('set_floor_plan', {
      sessionId,
      requestId: 'build-floor-plan',
      expectedRevision: original.revision,
      floorPlan,
      preserveFurniture: false,
    });
    await expect(page.locator('[data-fid="bedroom-door"]')).toBeVisible();
    await expect(page.locator('[data-fid="living-window"]')).toBeVisible();
    await call('undo_agent_batch', { sessionId, expectedRevision: built.revision });
    expect((await call('get_project', { sessionId })).project).toEqual(original.project);
    const rebuilt = await call('set_floor_plan', {
      sessionId,
      requestId: 'rebuild-floor-plan',
      expectedRevision: (await call('get_project', { sessionId })).revision,
      floorPlan,
      preserveFurniture: false,
    });
    const snapshot = (await call('get_project', { sessionId })).project;
    snapshot.rooms.bedroom.name = 'Imported bedroom';
    snapshot.architecture.rooms.find((r: { id: string }) => r.id === 'bedroom').name =
      'Imported bedroom';
    await call('replace_project', {
      sessionId,
      requestId: 'import-native-project',
      expectedRevision: rebuilt.revision,
      project: snapshot,
    });
    const before = await call('get_project', { sessionId });
    const catalog = await call('search_catalog', { sessionId, query: 'sofa' });
    const detail = await call('get_catalog_item', { sessionId, id: catalog[0].id });
    expect(detail.rights.licenseId).toBe('MIT');
    expect(detail.fidelity).toBe('generic');
    const quote = await call('get_estimate', { sessionId, currency: 'JPY' });
    expect(quote.currency).toBe('JPY');
    expect(quote.totals.totalMinor).toBeNull();
    expect((await call('get_project', { sessionId })).revision).toBe(before.revision);

    const input = {
      sessionId,
      requestId: 'browser-add-sofa',
      expectedRevision: before.revision,
      operations: [
        { type: 'addFurniture', catalogId: catalog[0].id, id: 'agent-sofa', cx: 5000, cy: 5000 },
      ],
    };
    const added = await call('apply_batch', input);
    expect(added.persistence).toBe('saved');
    await expect(page.locator('[data-fid="agent-sofa"]')).toBeVisible();
    expect(await call('apply_batch', input)).toEqual(added);
    const capture = (await client.callTool({
      name: 'capture_view',
      arguments: { sessionId },
    })) as ToolResult;
    expect(
      capture.isError,
      capture.content[0].type === 'text' ? capture.content[0].text : '',
    ).not.toBe(true);
    expect(capture.content[0].type).toBe('image');
    expect(capture.content[0].data!.length).toBeGreaterThan(1000);
    await call('set_view', { sessionId, mode: '3d' });
    await expect(page.locator('#view3d canvas')).toBeVisible();
    const shot = (await client.callTool({
      name: 'capture_view',
      arguments: { sessionId },
    })) as ToolResult;
    expect(shot.content[0].type).toBe('image');
    await page.screenshot({ path: 'test-results/floorcery-3d.png' });
    await call('undo_agent_batch', { sessionId, expectedRevision: added.revision });
    const undone = await call('get_project', { sessionId });
    expect(undone.project.furniture).toEqual(before.project.furniture);
    const saved = await call('apply_batch', {
      ...input,
      requestId: 'browser-save-sofa',
      expectedRevision: undone.revision,
    });
    expect(saved.persistence).toBe('saved');
    await page.reload();
    await expect(page.locator('[data-fid="agent-sofa"]')).toBeVisible();
    await expect(page.locator('[data-fid="bedroom-door"]')).toBeVisible();
    await expect(page.locator('#plan')).toContainText('Imported bedroom');
    expect(errors).toEqual([]);
  } finally {
    await client.close();
  }
});
test('mobile layout keeps the canvas and tools accessible without page overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/floorcery-mobile.png' });
});

test('icon tooltips support hover, keyboard focus, translated labels and viewport edges', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  const settings = page.locator('.ribbon-help-button[data-icon="settings"]');
  await settings.hover();
  await expect(page.getByRole('tooltip')).toHaveText('Settings');
  const bounds = (await page.getByRole('tooltip').boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(1440);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await choose(page.locator('#langSel [role="combobox"]'), 'pl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  const polish = JSON.parse(readFileSync('src/i18n/pl.json', 'utf8'));
  await page.keyboard.press('Tab');
  await settings.focus();
  await expect(page.getByRole('tooltip')).toHaveText(polish['ui.tutorial.settings.2']);
  await expect(settings).toHaveAttribute(
    'aria-describedby',
    (await page.getByRole('tooltip').getAttribute('id'))!,
  );
});

test('compact side rails keep category placement, live property edits and undo working', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  const initialCount = await page.locator('#gFurn .furn').count();
  const library = page.locator('aside.lib'),
    inspector = page.locator('aside.right');
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('sofa');
  await library.locator('.panel-heading button').click();
  await inspector.locator('.panel-heading button').click();
  expect((await library.boundingBox())!.width).toBe(52);
  expect((await inspector.boundingBox())!.width).toBe(52);
  await library.getByRole('button', { name: 'Beds', exact: true }).hover();
  const bedroom = page.getByRole('region', { name: 'Beds', exact: true });
  await expect(bedroom).toBeVisible();
  await expect(bedroom.locator('.item').first()).toBeVisible();
  await library.getByRole('button', { name: 'Beds', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(bedroom.locator('.item').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#gFurn .furn')).toHaveCount(initialCount + 1);
  await inspector.getByRole('button', { name: 'Furniture Properties', exact: true }).focus();
  const properties = page.getByRole('region', { name: 'Furniture Properties', exact: true });
  await expect(properties).toBeVisible();
  const originalName = await properties.locator('#fName').inputValue();
  await properties.locator('#fName').fill('Reading nook bed');
  await properties.locator('#fName').press('Tab');
  await expect(properties.locator('#fName')).toHaveValue('Reading nook bed');
  await expect(page.locator('#panel')).toHaveCount(1);
  await page.locator('#undo').click();
  await inspector.getByRole('button', { name: 'Furniture Properties', exact: true }).hover();
  await expect(properties.locator('#fName')).toHaveValue(originalName);
  await page.locator('#undo').click();
  await expect(page.locator('#gFurn .furn')).toHaveCount(initialCount);
  await page.reload();
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await expect(library).toHaveAttribute('data-collapsed', 'true');
  await expect(inspector).toHaveAttribute('data-collapsed', 'true');
  await library.getByRole('button', { name: /^Show library/ }).click();
  await expect(library).toHaveAttribute('data-collapsed', 'false');
  await inspector.getByRole('button', { name: 'Room Areas', exact: true }).focus();
  const areas = page.getByRole('region', { name: 'Room Areas', exact: true });
  await expect(areas.locator('table:visible')).toHaveCount(1);
  await areas.getByRole('button', { name: /^Show properties/ }).click();
  await expect(inspector.locator('#panel')).toBeVisible();
  await expect(inspector).toHaveAttribute('data-collapsed', 'false');
  expect(errors).toEqual([]);
});

test('touch users can open category flyouts and expand panels within the mobile viewport', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => {
      localStorage.setItem('floorplan:guide-enabled:v1', '0');
      localStorage.setItem('floorplan:guide-seen:v1', '1');
    });
    await page.goto('/');
    await expect(page.locator('#gFurn .furn').first()).toBeVisible();
    const library = page.locator('aside.lib');
    expect((await library.boundingBox())!.width).toBe(44);
    await library.getByRole('button', { name: 'Kitchen', exact: true }).tap();
    const kitchen = page.getByRole('region', { name: 'Kitchen', exact: true });
    await expect(kitchen.locator('.item:visible').first()).toBeVisible();
    const bounds = (await kitchen.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
    await kitchen.getByRole('button', { name: /^Show library/ }).tap();
    await expect(library).toHaveAttribute('data-collapsed', 'false');
    await expect(library.getByRole('searchbox')).toBeVisible();
    await library.locator('.panel-heading button').tap();
    await expect(library).toHaveAttribute('data-collapsed', 'true');
    const inspector = page.locator('aside.right');
    await inspector.getByRole('button', { name: 'Room Areas', exact: true }).tap();
    const areas = page.getByRole('region', { name: 'Room Areas', exact: true });
    await expect(areas.locator('table:visible')).toHaveCount(1);
    expect((await areas.boundingBox())!.x).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  } finally {
    await context.close();
  }
});

test('window dimensions and detailed furniture properties work through the editor, MCP and 3D', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  const project = JSON.parse(readFileSync('src/layouts/EmptyLayout.json', 'utf8'));
  project.architecture.walls = [
    [0, -200, 3000, 0, 'e'],
    [4200, -200, 8000, 0, 'e'],
    [-200, -200, 0, 6200, 'e'],
    [8000, -200, 8200, 6200, 'e'],
    [0, 6000, 8000, 6200, 'e'],
  ];
  project.architecture = normalizeArchitecture(project.architecture);
  project.architecture.wallSegments.forEach((wall: { height: number }) => (wall.height = 2500));
  project.furniture = [
    {
      id: 'review-window',
      type: 'windowbuilt',
      name: 'North window',
      cx: 3600,
      cy: -100,
      w: 1200,
      d: 200,
      rot: 0,
      color: '#eaf5fb',
    },
  ];
  await page.locator('#fileIn').setInputFiles({
    name: 'window-review.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(page.locator('#gFurn [data-fid="review-window"]')).toBeVisible();
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-window-review', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw Error(JSON.stringify(result));
    return JSON.parse((result.content as { text: string }[])[0].text);
  };
  try {
    const { sessions } = await call('list_sessions');
    const sessionId = sessions.at(-1).id;
    const before = await call('get_project', { sessionId });
    expect(
      before.project.architecture.wallSegments.every(
        (wall: { height: number }) => wall.height === 2500,
      ),
    ).toBe(true);
    const [counter] = await call('search_catalog', { sessionId, query: 'Kitchen Counter' });
    const [radiator] = await call('search_catalog', { sessionId, query: 'radiator' });
    const [pipes] = await call('search_catalog', { sessionId, query: 'pipes' });
    await call('apply_batch', {
      sessionId,
      expectedRevision: before.revision,
      requestId: 'review-window-properties',
      operations: [
        {
          type: 'updateFurniture',
          id: 'review-window',
          patch: {
            sillHeight: 800,
            windowHeight: 1200,
            sections: 3,
            sillProjection: 100,
            sillThickness: 30,
            sillExtend: 60,
          },
        },
        { type: 'addFurniture', catalogId: counter.id, id: 'review-counter', cx: 2600, cy: 1500 },
        {
          type: 'updateFurniture',
          id: 'review-counter',
          patch: { h: 900, uppers: false, fixtures: false },
        },
        { type: 'addFurniture', catalogId: radiator.id, id: 'review-radiator', cx: 3600, cy: 150 },
        { type: 'updateFurniture', id: 'review-radiator', patch: { h: 600, elev: 150 } },
        { type: 'addFurniture', catalogId: pipes.id, id: 'review-pipes', cx: 500, cy: 400 },
        {
          type: 'updateFurniture',
          id: 'review-pipes',
          patch: { h: 2500, count: 8, vertical: false, elev: 200 },
        },
      ],
    });
    await page.locator('#gFurn [data-fid="review-window"]').click({ force: true });
    const sill = page.locator('[data-furniture-property="sillHeight"]');
    await expect(sill).toHaveValue('800');
    await sill.fill('900');
    await sill.press('Tab');
    await expect(page.locator('[data-furniture-property="windowHeight"]')).toHaveValue('1200');
    await page.locator('#gFurn [data-fid="review-counter"]').click({ force: true });
    await expect(page.locator('[data-furniture-property="fixtures"]')).not.toBeChecked();
    await expect(page.locator('[data-furniture-property="uppers"]')).not.toBeChecked();
    await page.locator('#undo').click();
    await page.locator('#gFurn [data-fid="review-window"]').click({ force: true });
    await expect(page.locator('[data-furniture-property="sillHeight"]')).toHaveValue('800');
    await page.locator('#gFurn [data-fid="review-pipes"]').click({ force: true });
    await expect(page.locator('[data-furniture-property="h"]')).toHaveCount(0);
    await expect(page.locator('[data-furniture-property="elev"]')).toHaveValue('200');
    await page.locator('[data-furniture-property="vertical"]').check();
    await expect(page.locator('[data-furniture-property="h"]')).toHaveValue('2500');
    await expect(page.locator('[data-furniture-property="elev"]')).toHaveCount(0);
    await call('set_view', { sessionId, mode: '3d' });
    const screenshot = (await client.callTool({
      name: 'capture_view',
      arguments: { sessionId },
    })) as ToolResult;
    const models = await page.evaluate(async () => {
      const { createFurniturePreviewModel } = await import('/src/scenes/threeScene.ts');
      function inspect(item: LibraryItem, properties: FurniturePatch) {
        const model = createFurniturePreviewModel(item, properties);
        model.updateMatrixWorld(true);
        let min = Infinity,
          max = -Infinity,
          valid = true;
        model.traverse((object) => {
          if (!(object as Mesh).geometry) return;
          const positions = (object as Mesh).geometry.getAttribute('position');
          valid &&= Array.from(positions.array).every(Number.isFinite);
          (object as Mesh).geometry.computeBoundingBox();
          const bounds = (object as Mesh).geometry
            .boundingBox!.clone()
            .applyMatrix4(object.matrixWorld);
          min = Math.min(min, bounds.min.y);
          max = Math.max(max, bounds.max.y);
        });
        return { height: max - min, valid };
      }
      return {
        fridge: inspect(['fridge', 'Fridge', 600, 600, '#eeeeee'], { h: 1200, integrated: true }),
        pipes: inspect(['pipe', 'Pipes', 10, 10, '#eeeeee'], { h: 2500, count: 8 }),
        counter: inspect(['counter', 'Counter', 1800, 600, '#eeeeee'], {
          h: 400,
          uppers: false,
          fixtures: false,
        }),
      };
    });
    expect(models.fridge.height).toBeCloseTo(1.2, 2);
    expect(models.fridge.valid && models.pipes.valid && models.counter.valid).toBe(true);
    expect(screenshot.content[0].type).toBe('image');
    await page.screenshot({ path: 'test-results/floorcery-window-review.png' });
    const after = await call('get_project', { sessionId });
    expect(
      after.project.furniture.find((item: { id: string }) => item.id === 'review-window').sections,
    ).toBe(3);
    expect(errors).toEqual([]);
  } finally {
    await client.close();
  }
});

test('agent documentation is available as a readable page and plain text resources', async ({
  page,
}) => {
  await page.goto('/agents/');
  await expect(
    page.getByRole('heading', { name: 'A live connection to your interior.' }),
  ).toBeVisible();
  for (const path of ['/llms.txt', '/llms-full.txt', '/agents.md', '/docs/mcp.md']) {
    const response = await page.request.get(path);
    expect(response.ok()).toBe(true);
    expect(await response.text()).toContain('Floorcery');
  }
});

test('quote controls persist pack prices and frozen snapshots with editor and MCP parity', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.replace(
      {
        rooms: { a: { name: 'Studio', mat: 'wood' } },
        furniture: [],
        layoutType: 'empty',
        architecture: {
          version: 2,
          walls: [],
          windows: [],
          doors: [],
          slides: [],
          rooms: [
            {
              id: 'a',
              name: 'Studio',
              mat: 'wood',
              poly: [
                [0, 0],
                [4000, 0],
                [4000, 5000],
                [0, 5000],
              ],
            },
          ],
        },
      },
      'Quote test project',
    );
    await host.flush();
  });
  await page.locator('.studio-toggle').click();
  await page.getByRole('tab', { name: 'Estimate / Export', exact: true }).click();
  const panel = page.getByTestId('estimate-panel');
  await expect(panel).toContainText('Unpriced lines: 1 / 1');
  await choose(panel.getByLabel('Currency', { exact: true }), 'EUR');
  await panel.getByLabel('Market (country code)', { exact: true }).fill('DE');
  await panel.getByLabel('Market (country code)', { exact: true }).press('Tab');
  await choose(panel.getByLabel('Pricing unit', { exact: true }), 'pack');
  await panel.getByLabel('Coverage (m²/pack)', { exact: true }).fill('2.2');
  await panel.getByLabel('Manual unit price (EUR)', { exact: true }).fill('39.99');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByTestId('quote-subtotal')).toHaveText('€399.90');
  await panel.getByRole('button', { name: 'Save quote', exact: true }).click();
  await expect(panel).toContainText('Saved quotes (1)');
  const saved = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const q = host.getEstimate();
    return { q, snapshot: host.getProject().quoteSnapshots![0] };
  });
  expect(saved.q.totals.totalMinor).toBe(39990);
  expect(saved.q.rows[0].purchaseQuantity).toBe(10);
  expect(saved.snapshot.quote.totals).toEqual(saved.q.totals);
  await panel.getByLabel('Manual unit price (EUR)', { exact: true }).fill('10');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByTestId('quote-subtotal')).toHaveText('€100.00');
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const persisted = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return { q: host.getEstimate(), snapshot: host.getProject().quoteSnapshots![0] };
  });
  expect(persisted.q.totals.totalMinor).toBe(10000);
  expect(persisted.q.market).toBe('DE');
  expect(persisted.snapshot).toEqual(saved.snapshot);
  await page.locator('.studio-toggle').click();
  await page.getByRole('tab', { name: 'Estimate / Export', exact: true }).click();
  await panel.getByTestId('estimate-renovation').check();
  await expect(panel).toContainText('Unpriced lines: 3 / 4');
  await choose(panel.getByLabel('Item', { exact: true }), 'renovation:wall-paint');
  await expect(panel).toContainText('About 11 L of paint for 2 coats');
  await panel.getByLabel('Manual unit price (EUR)', { exact: true }).fill('5');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByTestId('quote-subtotal')).toHaveText('€352.00');
  await page.locator('#panel tr[data-room="a"]').click();
  await expect(page.getByTestId('room-scope')).toContainText('Paintable walls 50.4 m²');
  expect(errors).toEqual([]);
});

test('print preview builds a scaled black-and-white sheet from the file menu and shortcut', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Print or save PDF…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  await expect(dialog.locator('[data-print-sheet] > svg')).toBeVisible();
  await choose(dialog.getByLabel('Paper'), 'A3');
  await choose(dialog.getByLabel('Scale'), '50');
  await expect(dialog.getByRole('status')).toContainText('1:50');
  const sheet = await dialog.locator('[data-print-sheet]').innerHTML();
  expect(sheet).toContain('width="420mm"');
  expect(sheet).toContain('Total area');
  expect(sheet).not.toContain('#gSel');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.keyboard.press('ControlOrMeta+p');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test('expanded furniture, textured models, materials and paint work through live MCP and survive reload', async ({
  page,
}) => {
  const errors: string[] = [],
    assetRequests: string[] = [],
    assetResponses: { url: string; status: number }[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/catalog/')) assetRequests.push(request.url());
  });
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/catalog/'))
      assetResponses.push({ url: response.url(), status: response.status() });
  });
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  expect(assetRequests).toEqual([]);
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#agent-popover')).toHaveCount(0);
  const client = new Client({ name: 'expanded-library-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const call = async (name: string, args: Record<string, unknown>) => {
    const response = await client.callTool({ name, arguments: args });
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse((response.content as { text: string }[])[0].text);
  };
  try {
    const { sessions } = await call('list_sessions', {}),
      sessionId = sessions.at(-1).id;
    const before = await call('get_project', { sessionId });
    const packSurfaces = Object.entries(
      JSON.parse(readFileSync('src/data/expandedMaterials.json', 'utf8')) as Record<
        string,
        ExpandedMaterial
      >,
    ).filter(([key, material]) => material.assetKey && !['phwood', 'phconcrete'].includes(key));
    const floorPlan = {
      ceilingHeight: 2500,
      walls: [
        {
          id: 'north',
          start: { x: 0, y: 0 },
          end: { x: 10000, y: 0 },
          thickness: 180,
          height: 2500,
        },
        {
          id: 'east',
          start: { x: 10000, y: 0 },
          end: { x: 10000, y: 8000 },
          thickness: 180,
          height: 2500,
        },
        {
          id: 'south',
          start: { x: 10000, y: 8000 },
          end: { x: 0, y: 8000 },
          thickness: 180,
          height: 2500,
        },
        { id: 'west', start: { x: 0, y: 8000 }, end: { x: 0, y: 0 }, thickness: 180, height: 2500 },
      ],
      rooms: [
        {
          id: 'studio',
          name: 'Material studio',
          mat: 'phwood',
          poly: [
            [0, 0],
            [10000, 0],
            [10000, 8000],
            [0, 8000],
          ],
          at: [5000, 7000],
        },
        ...packSurfaces.map(([mat, material], index) => {
          const x = (index % 5) * 4000,
            y = 8000 + Math.floor(index / 5) * 3000;
          return {
            id: `surface-${mat}`,
            name: material.name,
            mat,
            poly: [
              [x, y],
              [x + 4000, y],
              [x + 4000, y + 3000],
              [x, y + 3000],
            ],
            at: [x + 2000, y + 2500],
          };
        }),
      ],
    };
    const plan = await call('set_floor_plan', {
      sessionId,
      requestId: 'expanded-plan',
      expectedRevision: before.revision,
      floorPlan,
      preserveFurniture: false,
    });
    const meshItems = await call('search_catalog', {
      sessionId,
      representation: 'mesh',
      limit: 100,
    });
    expect(meshItems).toHaveLength(22);
    const [freezer] = await call('search_catalog', {
      sessionId,
      query: 'freezer',
      maxWidth: 650,
      maxHeight: 1000,
    });
    expect(freezer.name).toBe('Under-counter Freezer');
    const [upper] = await call('search_catalog', { sessionId, query: 'Wall Cabinet 600' });
    const [base] = await call('search_catalog', { sessionId, query: 'Base Cabinet 600' });
    const [tower] = await call('search_catalog', { sessionId, query: 'Washer and Dryer Tower' });
    const positions = [
      [1500, 1500],
      [1500, 3000],
      [5000, 3000],
      [5000, 1000],
    ];
    const operations = meshItems.map((item: { id: string }, index: number) => ({
      type: 'addFurniture',
      catalogId: item.id,
      id: `textured-${index}`,
      cx: index < positions.length ? positions[index][0] : 1500 + ((index - 4) % 5) * 4000,
      cy:
        index < positions.length ? positions[index][1] : 8500 + Math.floor((index - 4) / 5) * 3000,
    }));
    operations.push(
      { type: 'addFurniture', catalogId: freezer.id, id: 'expanded-freezer', cx: 8000, cy: 1000 },
      { type: 'addFurniture', catalogId: tower.id, id: 'expanded-laundry', cx: 8000, cy: 3000 },
      { type: 'addFurniture', catalogId: upper.id, id: 'expanded-upper', cx: 8000, cy: 5500 },
      { type: 'addFurniture', catalogId: base.id, id: 'expanded-base', cx: 8000, cy: 5500 },
      { type: 'setProjectFinishes', finishes: { wallColor: '#b5c1ac', ceilingColor: '#f4f1eb' } },
    );
    await call('apply_batch', {
      sessionId,
      requestId: 'expanded-furniture',
      expectedRevision: plan.revision,
      operations,
    });
    const stored = await call('get_project', { sessionId });
    expect(
      stored.project.furniture.find(
        (item: { id: string; elev: number }) => item.id === 'expanded-upper',
      ).elev,
    ).toBe(1400);
    expect(
      (await call('get_catalog_item', { sessionId, id: meshItems[0].id })).rights.licenseId,
    ).toBe('CC0-1.0');
    expect(assetRequests).toEqual([]);
    await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('polyhaven');
    await call('set_view', { sessionId, mode: '3d' });
    await expect
      .poll(() => assetResponses.filter((item) => item.url.endsWith('.glb')).length, {
        timeout: 60000,
      })
      .toBe(22);
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const { bundledModelCacheStats } =
              await import('/src/furniture/models/bundledModels.ts');
            return bundledModelCacheStats();
          }),
        { timeout: 60000 },
      )
      .toEqual({ entries: 22, pending: 0 });
    expect(assetResponses.every((item) => item.status === 200)).toBe(true);
    expect(assetRequests.filter((url) => url.includes('/materials/')).length).toBe(45);
    await page.screenshot({ path: 'test-results/floorcery-expanded-library.png' });
    const capture = (await client.callTool({
      name: 'capture_view',
      arguments: { sessionId },
    })) as ToolResult;
    expect(
      capture.isError,
      capture.content[0].type === 'text' ? capture.content[0].text : '',
    ).not.toBe(true);
    expect(capture.content[0].type).toBe('image');
    await call('set_view', { sessionId, mode: '2d' });
    await page
      .getByRole('searchbox', { name: 'Search furniture', exact: true })
      .fill('Textured Wooden Table');
    await page.locator('#lib .item:visible .preview3d-btn').click();
    await expect(page.getByRole('dialog', { name: 'Furniture 3D Preview' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Poly Haven · CC0' })).toHaveAttribute(
      'href',
      'https://polyhaven.com/a/wooden_table_02',
    );
    await page.getByRole('button', { name: 'Close preview', exact: true }).click();
    await page.locator('.studio-toggle').click();
    await page.getByRole('button', { name: 'Wall Color', exact: true }).click();
    const paint = page.getByRole('dialog', { name: 'Wall Color' });
    await paint.getByRole('button', { name: 'Muted Rose', exact: true }).click();
    await paint.getByRole('button', { name: 'Save', exact: true }).click();
    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
          return host.getProject().finishes!.wallColor;
        }),
      )
      .toBe('#d4b8af');
    await page.reload();
    await expect(page.locator('[data-fid="expanded-freezer"]')).toBeVisible();
    const restored = await page.evaluate(async () => {
      const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
      return host.getProject();
    });
    expect(restored.finishes).toEqual({ wallColor: '#d4b8af', ceilingColor: '#f4f1eb' });
    expect(restored.rooms.studio.mat).toBe('phwood');
    for (const [mat] of packSurfaces) expect(restored.rooms[`surface-${mat}`].mat).toBe(mat);
    expect(
      restored.furniture.filter((item) => item.representationId?.endsWith(':mesh-v1')),
    ).toHaveLength(22);

    await choose(page.getByRole('combobox', { name: 'Language', exact: true }), 'de');
    await page
      .getByRole('searchbox', {
        name: JSON.parse(readFileSync('src/i18n/de.json', 'utf8'))[
          'ui.editor.search.furniture.hbn0yi'
        ],
        exact: true,
      })
      .fill('freezer');
    const localizedName = JSON.parse(readFileSync('src/i18n/de.json', 'utf8'))[
      'ui.catalog.expansion.undercounter.freezer'
    ];
    await expect(
      page.locator('#lib').getByRole('button', { name: localizedName, exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await client.close();
  }
});

test('leisure symbols render and brand marks identify sources and product cards', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const leisure = page
    .locator('#lib > details')
    .filter({ has: page.locator('summary', { hasText: 'Music, games & fitness' }) });
  await leisure.locator('summary').click();
  await expect(leisure.locator('.item')).toHaveCount(23);
  await expect(leisure.locator('.item').filter({ hasText: 'Grand Piano' })).toHaveCount(1);
  await expect(leisure.locator('.item').filter({ hasText: 'Arcade Cabinet' })).toHaveCount(1);
  const source = page.getByRole('combobox', { name: 'Brand / source', exact: true });
  await source.click();
  const list = page.locator(`[id="${await source.getAttribute('aria-controls')}"]`);
  for (const brand of ['IKEA', 'Samsung']) {
    const option = list.locator(`[role="option"][data-value="${brand}"]`);
    await expect(option).toHaveAccessibleName(brand);
    await expect(option.locator('svg path').first()).toHaveAttribute('fill', /^#[0-9a-f]{6}$/);
  }
  await list.locator('[role="option"][data-value="Samsung"]').click();
  await expect(source.locator('svg path').first()).toHaveAttribute('fill', /^#[0-9a-f]{6}$/);
  await expect(page.locator('#lib .lib-accordion[open]')).toHaveCount(0);
  await page.locator('#lib .lib-accordion:not([hidden]) > summary').first().click();
  const card = page.locator('#lib .item:visible').first();
  await expect(card.locator('[data-brand-badge] svg')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('everyday groups expose dedicated rail icons, keyboard flyouts and localized furniture previews', async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#lib .lib-accordion').first()).toBeVisible();
  const library = page.locator('aside.lib');
  await library.locator('.panel-heading button').click();
  for (const [name, icon, count] of [
    ['Outdoor & balcony', 'trees', 10],
    ['Music, games & fitness', 'dumbbell', 23],
    ['Pets', 'paw-print', 4],
    ['Beds', 'bed-double', null],
  ] as [string, string, number | null][]) {
    const button = library.getByRole('button', { name, exact: true });
    await expect(button.locator('svg')).toHaveClass(new RegExp(`lucide-${icon}`));
    await button.focus();
    await page.keyboard.press('ArrowRight');
    const flyout = page.getByRole('region', { name, exact: true });
    await expect(flyout).toBeVisible();
    const cards = flyout.locator('.lib-accordion[data-panel-active] .item');
    if (count !== null) await expect(cards).toHaveCount(count);
    await expect(cards.first()).toBeFocused();
    await page.keyboard.press('Escape');
  }
  await library.getByRole('button', { name: 'Show library ( [ )', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Search furniture', exact: true });
  await page.getByRole('button', { name: '3D scene', exact: true }).click();
  await expect(page.locator('#view3d canvas')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('body')).not.toHaveClass(/busy/);
  await page.getByRole('button', { name: '2D plan', exact: true }).click();
  await expect(page.locator('body')).not.toHaveClass(/m3d|busy/);
  for (const entry of JSON.parse(readFileSync('src/data/expandedCatalog.json', 'utf8')).filter(
    (item: ExpandedCatalogEntry) =>
      item.metadata.id >= 'floorcery:variant:00220' &&
      item.metadata.id <= 'floorcery:variant:00248',
  )) {
    await search.fill(entry.type);
    await page.locator('#lib .item:visible .preview3d-btn').click();
    await expect(page.locator('.furniture-preview-canvas canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Close preview', exact: true }).click();
  }
  expect(
    await page
      .locator('#view3d canvas')
      .evaluate((canvas) => (canvas as HTMLCanvasElement).getContext('webgl2')!.isContextLost()),
  ).toBe(false);
  await search.fill('Bunk Bed');
  await expect(page.locator('#lib .item:visible')).toHaveCount(1);
  await choose(page.getByRole('combobox', { name: 'Language', exact: true }), 'pl');
  await expect(page.locator('#lib .item:visible .item-name')).toHaveText('Łóżko piętrowe');
  await expect(page.locator('#lib .item:visible')).toHaveAttribute('aria-label', 'Łóżko piętrowe');
  await page.locator('#lib .item:visible .preview3d-btn').click();
  await expect(page.locator('.furniture-preview-name')).toHaveText('Łóżko piętrowe');
  await expect(page.locator('.furniture-preview-canvas canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
