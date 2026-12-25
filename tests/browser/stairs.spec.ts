import { resolve } from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { choose } from './selectMenu.ts';
import type { Furniture } from '../../src/types/project.ts';

type ToolReply = { isError?: boolean; content: { text: string }[] };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const stair = (page: Page): Promise<Furniture> =>
  page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject().furniture.find((item) => item.type === 'stair-straight')!;
  });

test('a staircase comes from the library, is edited in properties and drawn in 2D, 3D and print', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('stairwell');
  await expect(page.locator('#lib .item:visible')).toHaveCount(4);
  await page.locator('#lib .item:visible').first().click();
  const symbol = page.locator('#gFurn [data-type="stair-straight"]');
  await expect(symbol).toHaveCount(1);
  await expect(symbol.locator('.stair-walk')).toHaveCount(1);
  await expect(symbol.locator('.stair-text')).toContainText('UP · 17');
  await expect(symbol.locator('.stair-cut')).toHaveCount(1);
  await expect(symbol.locator('.stair-upper').first()).toHaveAttribute('stroke-dasharray', /\d/);
  const placed = await stair(page);
  expect(placed.rise).toBeGreaterThanOrEqual(2850);
  expect(placed.rise).toBe(3050);
  expect(placed.d).toBe(16 * 250);

  const panel = page.locator('#panel');
  await expect(panel.locator('[data-stair-readout="comfort"]')).toContainText('2R + G');
  await expect(panel.locator('[data-stair-readout="comfort"]')).toContainText(
    'Planning guidance, not building-code compliance.',
  );
  await panel.locator('[data-furniture-property="rise"]').fill('3500');
  await panel.locator('[data-furniture-property="rise"]').press('Enter');
  await expect(symbol.locator('.stair-text')).toContainText('UP · 20');
  await panel.locator('[data-furniture-property="width"]').fill('1100');
  await panel.locator('[data-furniture-property="width"]').press('Enter');
  const edited = await stair(page);
  expect([edited.rise, edited.h, edited.width, edited.w, edited.d]).toEqual([
    3500,
    3500,
    1100,
    1100,
    19 * 250,
  ]);
  await panel.locator('[data-furniture-property="handrail"]').selectOption('both');
  await panel.locator('[data-furniture-property="openingAbove"]').check();
  await expect(symbol.locator('.stair-opening')).toHaveCount(1);
  await expect(symbol.locator('.stair-rail').first()).toBeAttached();
  await panel.locator('[data-furniture-property="matchCeiling"]').click();
  const matched = await stair(page);
  expect(matched.rise).toBe(placed.rise);

  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.setView('3d');
  });
  const stairModels = () =>
    page.evaluate(async () => {
      const { sceneController } = await import('/src/services/sceneController.ts');
      return sceneController!.stairModels();
    });
  await expect
    .poll(async () => (await stairModels())[0]?.max[1], { timeout: 15000 })
    .toBeGreaterThan(3.05);
  const models = await stairModels();
  expect(models).toHaveLength(1);
  expect(models[0].parts.tread).toBe(16);
  expect(models[0].parts.riser).toBe(16);
  expect(models[0].parts.stringer).toBe(2);
  expect(models[0].min[1]).toBeCloseTo(0, 2);
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.setView('2d');
  });

  await page.locator('#undo').click();
  await page.locator('#undo').click();
  await page.locator('#undo').click();
  const undone = await stair(page);
  expect(undone.rise).toBe(3500);
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  const sheet = dialog.locator('[data-print-sheet]');
  await expect(sheet.locator('.stair')).toHaveCount(1);
  await expect(sheet.locator('.stair .stair-walk')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a staircase added after the existing condition is new work and printed as such', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.applyBatch({
      requestId: 'baseline',
      expectedRevision: host.getRevision(),
      operations: [{ type: 'captureBaseline' }],
    });
  });
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('stairwell');
  await page.locator('#lib .item:visible').first().click();
  await expect(page.locator('#gFurn [data-type="stair-straight"]')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  const sheet = dialog.locator('[data-print-sheet]');
  await choose(dialog.getByTestId('print-phase'), 'construction');
  await expect(sheet.locator('.phase-new')).toHaveCount(1);
  await expect(sheet.locator('.stair')).toHaveCount(1);
  await choose(dialog.getByTestId('print-phase'), 'demolition');
  await expect(sheet.locator('.stair')).toHaveCount(0);
});

test('resizing a staircase changes width and steps instead of stretching it', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('stairwell');
  await page.locator('#lib .item:visible').first().click();
  const before = await stair(page);
  const handle = page.locator('#gSel [data-handle="size"]').last();
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 120, { steps: 6 });
  await page.mouse.up();
  const after = await stair(page);
  expect(after.width).toBe(after.w);
  expect(after.d % after.going!).toBe(0);
  expect(after.rise).toBe(before.rise);
  expect(after.w > before.w || after.d > before.d).toBe(true);
});

test('agents place and tune staircases over MCP and read their estimate and suggestions', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-stairs-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const raw = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args }) as Promise<ToolReply>;
  const call = async <T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<T> => {
    const response = await raw(name, args);
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse(response.content[0].text) as T;
  };
  try {
    const { sessions } = await call<{ sessions: { id: string }[] }>('list_sessions');
    const sessionId = sessions.at(-1)!.id;
    const found = await call<{ type: string; id: string; properties: { key: string }[] }[]>(
      'search_catalog',
      {
        sessionId,
        query: 'staircase',
        section: 'stairs',
      },
    );
    expect(found.map((item) => item.type)).toEqual([
      'stair-straight',
      'stair-l',
      'stair-u',
      'stair-spiral',
    ]);
    const keys = found[1].properties.map((property) => property.key);
    expect(keys).toEqual(expect.arrayContaining(['rise', 'steps', 'width', 'turn', 'landing']));
    const project = await call<{ revision: unknown }>('get_project', { sessionId });
    const batch = (requestId: string, operations: unknown[], revision: unknown) =>
      call<{ created: string[] }>('apply_batch', {
        sessionId,
        requestId,
        expectedRevision: revision,
        operations,
      });
    const added = await batch(
      'stair-l',
      [
        {
          type: 'addFurniture',
          id: 'agent-stair',
          catalogId: found[1].id,
          cx: 6200,
          cy: 3000,
          rot: 90,
          properties: { rise: 2700, width: 1000, turn: 'left' },
        },
      ],
      project.revision,
    );
    expect(added.created).toContain('agent-stair');
    const after = await call<{ project: { furniture: Furniture[] }; revision: unknown }>(
      'get_project',
      { sessionId },
    );
    const placed = after.project.furniture.find((item) => item.id === 'agent-stair')!;
    expect([placed.rise, placed.width, placed.turn, placed.rot, placed.cx, placed.cy]).toEqual([
      2700,
      1000,
      'left',
      90,
      6200,
      3000,
    ]);
    expect(placed.h).toBe(2700);
    expect(placed.w).toBe(1000 + 7 * 250);
    await expect(page.locator('#gFurn [data-fid="agent-stair"] .stair-body')).toHaveCount(1);

    const bad = await raw('apply_batch', {
      sessionId,
      requestId: 'stair-bad',
      expectedRevision: after.revision,
      operations: [{ type: 'updateFurniture', id: 'agent-stair', patch: { rise: 900 } }],
    });
    expect(bad.isError).toBe(true);
    const badTurn = await raw('apply_batch', {
      sessionId,
      requestId: 'stair-bad-2',
      expectedRevision: after.revision,
      operations: [{ type: 'updateFurniture', id: 'agent-stair', patch: { height: 5 } }],
    });
    expect(badTurn.isError).toBe(true);

    await batch(
      'stair-steep',
      [{ type: 'updateFurniture', id: 'agent-stair', patch: { going: 200, steps: 12 } }],
      after.revision,
    );
    const insights = await call<{
      insights: { rule: string; summary: string; furnitureIds: string[] }[];
    }>('get_insights', { sessionId });
    const steep = insights.insights.find((item) => item.rule === 'stairs.steep')!;
    expect(steep.summary).toMatch(/^Steep stairs/);
    expect(steep.furnitureIds).toEqual(['agent-stair']);
    const estimate = await call<{ rows: { id: string; category: string }[] }>('get_estimate', {
      sessionId,
    });
    expect(estimate.rows.find((row) => row.id === 'furniture:agent-stair')!.category).toBe(
      'Stairs',
    );
  } finally {
    await client.close();
  }
  expect(errors).toEqual([]);
});
