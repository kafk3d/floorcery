import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { choose } from './selectMenu.ts';

type ToolReply = { isError?: boolean; content: { text: string }[] };
type Insights = { applianceClearance: unknown; insights: { rule: string }[]; revision: unknown };

test('a saved appliance clearance shows the same obstruction in the inspector and MCP', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.replace({
      layoutType: 'empty',
      furniture: [
        {
          id: 'dishwasher-fern',
          type: 'dishwasher',
          name: 'Dishwasher',
          cx: 3000,
          cy: 2000,
          w: 600,
          d: 600,
          h: 850,
          rot: 0,
          color: '#dddddd',
        },
        {
          id: 'island-pine',
          type: 'island',
          name: 'Island',
          cx: 3000,
          cy: 3000,
          w: 1000,
          d: 600,
          rot: 0,
          color: '#cccccc',
        },
      ],
      rooms: {},
      architecture: { version: 2, walls: [], windows: [], doors: [], slides: [], rooms: [] },
    });
    await host.flush();
    await host.focus({ furnitureIds: ['dishwasher-fern'] });
  });
  const required = page.getByRole('spinbutton', { name: /Required front clearance/ });
  await expect(required).toHaveValue('');
  await required.fill('650');
  await required.press('Tab');
  const zone = page.locator('[data-appliance-clearance="dishwasher-fern"]');
  const overlap = page.locator('[data-clearance-blocker="island-pine"]');
  await expect(zone).toBeVisible();
  await expect(overlap).toBeVisible();
  for (const shape of [zone, overlap]) {
    await expect(shape).toHaveCSS('stroke', 'rgb(232, 73, 43)');
    await expect(shape).toHaveCSS('fill', /(?:, | \/ )0\.\d+\)$/);
  }
  await expect(page.locator('[data-clearance-status="blocked"]')).toContainText('400 mm');

  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-appliance-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const call = async <T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<T> => {
    const response = (await client.callTool({ name, arguments: args })) as ToolReply;
    expect(response.isError, response.content[0].text).toBeFalsy();
    return JSON.parse(response.content[0].text) as T;
  };
  try {
    const { sessions } = await call<{ sessions: { id: string }[] }>('list_sessions');
    const sessionId = sessions.at(-1)!.id;
    const input = { sessionId, applianceId: 'dishwasher-fern' };
    const saved = await call<Insights>('get_insights', input);
    expect(saved.applianceClearance).toMatchObject({
      status: 'blocked',
      source: 'saved',
      frontMm: 650,
      blockers: [{ id: 'island-pine', distanceMm: 400 }],
    });
    expect(saved.insights.some(({ rule }) => rule === 'access.applianceClearance')).toBe(true);
    const shorter = await call<Insights>('get_insights', { ...input, frontClearance: 400 });
    expect(shorter.applianceClearance).toMatchObject({ status: 'clear', source: 'provided' });
    expect(shorter.revision).toBe(saved.revision);
    await call('apply_batch', {
      sessionId,
      requestId: 'clearance-island-move',
      expectedRevision: saved.revision,
      operations: [{ type: 'updateFurniture', id: 'island-pine', patch: { cy: 3500 } }],
    });
    await expect(overlap).toHaveCount(0);
    await expect(zone).toBeVisible();
    await expect(page.locator('[data-clearance-status="clear"]')).toBeVisible();
    await required.fill('');
    await required.press('Tab');
    await expect(zone).toHaveCount(0);
    expect(
      (await call<{ applianceClearance: { status: string } }>('get_insights', input))
        .applianceClearance.status,
    ).toBe('unknown');
  } finally {
    await client.close();
  }
});

test('the window warning shows the tap on its level and updates when the sill is raised', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const architecture = { version: 2, walls: [], windows: [], doors: [], slides: [], rooms: [] };
    host.openProject({
      layoutType: 'empty',
      furniture: [],
      rooms: {},
      architecture,
      activeLevelId: 'level-1',
      levels: [
        { id: 'level-1', name: 'Ground floor' },
        {
          id: 'level-2',
          name: 'Upper floor',
          content: {
            architecture,
            rooms: {},
            furniture: [
              {
                id: 'window-elm',
                type: 'window',
                name: 'Casement',
                cx: 3000,
                cy: 2000,
                w: 1000,
                d: 120,
                sillHeight: 1050,
                sashHinge: 'left',
                sashSide: 'front',
                sashWidth: 700,
                rot: 0,
                color: '#dddddd',
              },
              {
                id: 'sink-alder',
                type: 'ksink',
                name: 'Kitchen sink',
                cx: 3000,
                cy: 2570,
                w: 800,
                d: 600,
                rot: 0,
                color: '#cccccc',
              },
              {
                id: 'cabinet-maple',
                type: 'basecabinet',
                name: 'Drawer cabinet',
                cx: 5000,
                cy: 2000,
                w: 600,
                d: 600,
                rot: 0,
                drawers: true,
                color: '#cccccc',
              },
              {
                id: 'island-pine',
                type: 'island',
                name: 'Island',
                cx: 5000,
                cy: 3000,
                w: 1000,
                d: 600,
                rot: 0,
                color: '#cccccc',
              },
            ],
          },
        },
      ],
    });
  });
  await page.locator('#insightsToggle').click();
  await page.getByRole('button', { name: 'Window swing blocked', exact: true }).click();
  const arc = page.locator('[data-opening-clearance="window-elm"]');
  const tap = page.locator('[data-clearance-blocker="sink-alder"][data-clearance-part="tap"]');
  await expect(arc).toBeVisible();
  await expect(tap).toBeVisible();
  await expect(page.locator('[data-clearance-status="blocked"]')).toContainText('Kitchen sink');
  const side = page.getByRole('combobox', { name: 'Sash opens toward' });
  await choose(side, 'back');
  await expect(tap).toHaveCount(0);
  await choose(side, 'front');
  await expect(tap).toBeVisible();
  const sashWidth = page.getByRole('spinbutton', { name: /Sash width/ });
  await sashWidth.fill('');
  await sashWidth.press('Tab');
  await expect(arc).toHaveCount(0);
  await sashWidth.fill('700');
  await sashWidth.press('Tab');
  await expect(tap).toBeVisible();
  const sill = page.locator('[data-furniture-property="sillHeight"]');
  await sill.fill('1250');
  await sill.press('Tab');
  await expect(tap).toHaveCount(0);
  await expect(page.locator('[data-clearance-status="clear"]')).toBeVisible();
  await page.locator('#undo').click();
  await expect(tap).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.focus({ furnitureIds: ['cabinet-maple'] });
  });
  const extension = page.getByRole('spinbutton', { name: /Drawer extension/ });
  await extension.fill('500');
  await extension.press('Tab');
  await expect(page.locator('[data-clearance-blocker="island-pine"]')).toBeVisible();
  await expect(page.locator('[data-clearance-status="blocked"]')).toContainText('400 mm');
});
