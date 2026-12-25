import { test, expect, type Page } from '@playwright/test';
import { choose } from './selectMenu.ts';
import { newPlan } from './plans.ts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';

type ToolReply = { isError?: boolean; content: { text: string }[] };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('suggestions apply undoable fixes, keep dismissals and let the user review agent proposals', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await newPlan(page, 'layout:4');
  await expect(page.locator('#layoutType')).toHaveValue('4');
  await expect(page.getByTestId('insights-count')).toBeVisible();
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  const panel = page.getByTestId('insights-panel');
  await expect(panel).toBeVisible();
  const chair = panel
    .locator('[data-insight="access.doorSwing"]')
    .filter({ hasText: 'Dining Chair' });
  await expect(chair).toHaveCount(1);
  await chair.getByRole('button', { name: /^Move Dining Chair/ }).click();
  await expect(chair).toHaveCount(0);
  await page.locator('#undo').click();
  await expect(chair).toHaveCount(1);

  const ventilation = panel
    .locator('[data-insight="bathroom.ventilation"]')
    .filter({ hasText: 'Guest Bathroom' });
  await ventilation.getByRole('button', { name: 'Dismiss' }).click();
  await expect(ventilation).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Restore dismissed (1)' })).toBeVisible();
  await page.reload();
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Restore dismissed (1)' })).toBeVisible();
  await expect(ventilation).toHaveCount(0);

  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.locator('.agent-control > button')).toHaveText('Agents connected');
  const client = new Client({ name: 'floorcery-insights-test', version: '1.0.0' });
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
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse(response.content[0].text) as T;
  };
  try {
    const prompt = await client.getPrompt({
      name: 'review_my_plan',
      arguments: { focus: 'kitchen' },
    });
    expect((prompt.messages[0].content as { text: string }).text).toContain('propose_batch');
    const { sessions } = await call<{ sessions: { id: string }[] }>('list_sessions');
    const sessionId = sessions.at(-1)!.id;
    const insights = await call<{
      revision: unknown;
      rooms: { id: string; use: string }[];
      insights: { rule: string }[];
    }>('get_insights', { sessionId });
    expect(insights.rooms.find((room) => room.id === 'kitchen')!.use).toBe('kitchen');
    expect(insights.insights.some((insight) => insight.rule === 'access.doorSwing')).toBe(true);
    const proposal = await call<{ id: string; status: string }>('propose_batch', {
      sessionId,
      requestId: 'rename-living-room',
      expectedRevision: insights.revision,
      label: 'Rename living room',
      rationale: 'A clearer name for the shared family space.',
      operations: [{ type: 'updateRoom', id: 'living', patch: { name: 'Family room' } }],
    });
    expect(proposal.status).toBe('pending');
    await expect(page.locator('#plan')).not.toContainText('Family room');
    const card = panel.getByTestId('insight-proposal');
    await expect(card).toContainText('A clearer name for the shared family space.');
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('#plan')).toContainText('Family room');
    const after = await call<{ proposals: { id: string; status: string }[] }>('get_insights', {
      sessionId,
    });
    expect(after.proposals.find((value) => value.id === proposal.id)!.status).toBe('approved');
    expect(errors).toEqual([]);
  } finally {
    await client.close();
  }
});

test('the suggestions panel never scrolls sideways, even with long words and labels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('floorplan:locale', 'de'));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.proposeBatch(
      {
        requestId: 'long-proposal',
        expectedRevision: host.getRevision(),
        label: 'Rearrange the living room for a better conversation area and storage',
        rationale: `Badezimmerrenovierungsvorschlagsübersicht https://example.com/${'a'.repeat(120)}`,
        operations: [{ type: 'updateRoom', id: 'living', patch: { name: 'Wohnzimmer' } }],
      },
      { author: 'A connected agent with a very long registered client name' },
    );
  });
  await page.locator('#insightsToggle').click();
  await expect(page.getByTestId('insight-proposal')).toBeVisible();
  const widths = await page
    .getByTestId('insights-body')
    .evaluate((body) => [body.scrollWidth, body.clientWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]);
  const wrapped = await page.getByTestId('insights-panel').evaluate((panel) =>
    [...panel.querySelectorAll('.ribbon-button-text:not(.sr-only)')]
      .filter((label) => label.getClientRects().length)
      .filter((label) => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1;
      })
      .map((label) => label.textContent.trim()),
  );
  expect(wrapped).toEqual([]);
});

test('showing a suggestion swaps the panel for a focus bar that walks through findings', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await newPlan(page, 'layout:4');
  await expect(page.locator('#layoutType')).toHaveValue('4');
  await page.locator('#insightsToggle').click();
  const panel = page.getByTestId('insights-panel');
  const bar = page.getByTestId('insights-focus');
  const position = bar.getByTestId('insights-focus-position');
  await expect(panel.getByTestId('insights-summary')).toContainText('Warnings');
  const first = panel.getByTestId('insight').first();
  const title = (await first.locator('button').first().textContent())!.trim();
  await first.getByRole('button', { name: 'Show' }).click();
  await expect(panel).toBeHidden();
  await expect(bar).toBeVisible();
  await expect(bar).toBeFocused();
  await expect(bar.getByTestId('insights-focus-title')).toHaveText(title);
  await expect(page.locator('#fab')).toHaveClass(/show/);
  const total = Number((await position.textContent())!.split('/')[1]);
  expect(total).toBeGreaterThan(1);
  await expect(position).toHaveText(`1 / ${total}`);
  const revision = () =>
    page.evaluate(async () =>
      (await (await import('/src/services/editorHost.ts')).getEditorHost()).getRevision(),
    );
  const revisionBefore = await revision();
  await page.keyboard.press('ArrowRight');
  await expect(position).toHaveText(`2 / ${total}`);
  expect(await revision()).toBe(revisionBefore);
  await bar.getByRole('button', { name: 'Previous suggestion' }).click();
  await expect(position).toHaveText(`1 / ${total}`);
  await bar.getByRole('button', { name: 'Previous suggestion' }).click();
  await expect(position).toHaveText(`${total} / ${total}`);
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  await expect(panel).toBeVisible();

  const chair = panel
    .locator('[data-insight="access.doorSwing"]')
    .filter({ hasText: 'Dining Chair' });
  await chair.getByRole('button', { name: 'Door cannot open fully' }).click();
  await expect(bar).toBeVisible();
  const before = await position.textContent();
  await bar.getByRole('button', { name: /^Move Dining Chair/ }).click();
  await expect(position).toHaveText(`${before!.split('/')[0].trim()} / ${total - 1}`);
  await expect(bar.getByTestId('insights-focus-title')).not.toHaveText('');
  await bar.getByRole('button', { name: 'All suggestions' }).click();
  await expect(panel).toBeVisible();
  await expect(chair).toHaveCount(0);

  await panel.getByTestId('insight').first().getByRole('button', { name: 'Show' }).click();
  await bar.getByRole('button', { name: 'Close suggestions' }).click();
  await expect(bar).toBeHidden();
  await expect(panel).toBeHidden();
  await expect(page.locator('#insightsToggle')).toHaveAttribute('aria-expanded', 'false');

  await page.locator('.studio-toggle').click();
  await expect(page.locator('.studio-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#insightsToggle').click();
  await expect(panel).toBeVisible();
  await expect(page.locator('.studio-toggle')).toHaveAttribute('aria-expanded', 'false');
  await panel.getByRole('button', { name: 'Close suggestions' }).click();
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});
