import { test, expect } from '@playwright/test';
import { newPlan } from './plans.ts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';

type ToolReply = { isError?: boolean; content: { text: string }[] };
type Plan = { id: string; name: string };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('the furnished flats open as separate editable plans with their original room layouts', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  for (const [id, name, door, wall] of [
    ['walk-through-flat', '1960s flat', 'bedroom-door', 'bedroom-west'],
    ['polish-block-flat', 'Polish M4', 'small-door', 'hall-north'],
  ]) {
    await newPlan(page, 'template:' + id);
    await expect(page.locator('#planSwitcher')).toContainText(name);
    await expect(page.locator('#gFurn [data-fid="' + door + '"]')).toBeVisible();
    const placement = await page.evaluate(async (door) => {
      const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
      return host.getProject().furniture.find((item) => item.id === door)?.wallId;
    }, door);
    expect(placement).toBe(wall);
  }
});

test('plans are kept separately, switch cleanly and survive reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const switcher = page.locator('#planSwitcher');
  await expect(switcher).toContainText('3 Bedrooms');
  const original = await page.locator('#gFurn .furn').count();
  await newPlan(page, 'layout:1', 'Holiday flat');
  await expect(switcher).toContainText('Holiday flat');
  await expect(page).toHaveTitle(/^Holiday flat/);
  await expect(page.locator('#undo')).toBeDisabled();
  const holiday = await page.locator('#gFurn .furn').count();
  expect(holiday).not.toBe(original);
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    await host.applyBatch({
      requestId: 'plan-chair',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addFurniture',
          catalogId: catalog.find((i) => i.type === 'armchair')!.id,
          cx: 3000,
          cy: 2000,
        },
      ],
    });
  });
  await expect(page.locator('#gFurn .furn')).toHaveCount(holiday + 1);
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await expect(switcher).toContainText('Holiday flat');
  await expect(page.locator('#gFurn .furn')).toHaveCount(holiday + 1);

  await switcher.click();
  const panel = page.getByRole('region', { name: 'My plans' });
  await expect(panel.locator('[data-plan]')).toHaveCount(2);
  await panel
    .locator('[data-plan]')
    .filter({ hasText: '3 Bedrooms' })
    .locator('button')
    .first()
    .click();
  await expect(switcher).toContainText('3 Bedrooms');
  await expect(page.locator('#gFurn .furn')).toHaveCount(original);
  await expect(page.locator('#undo')).toBeDisabled();

  await switcher.click();
  const id = await panel
    .locator('[data-plan]')
    .filter({ hasText: 'Holiday flat' })
    .getAttribute('data-plan');
  const row = panel.locator(`[data-plan="${id}"]`);
  await row.hover();
  await row.getByRole('button', { name: 'Rename' }).click();
  await row.getByRole('textbox', { name: 'Rename' }).fill('Seaside flat');
  await row.getByRole('textbox', { name: 'Rename' }).press('Enter');
  await expect(panel.locator('[data-plan]').filter({ hasText: 'Seaside flat' })).toHaveCount(1);
  const renamed = panel.locator('[data-plan]').filter({ hasText: 'Seaside flat' });
  await renamed.hover();
  await renamed.getByRole('button', { name: 'Duplicate' }).click();
  await expect(panel.locator('[data-plan]')).toHaveCount(3);
  const copy = panel.locator('[data-plan]').filter({ hasText: 'Seaside flat (copy)' });
  await copy.hover();
  await copy.getByRole('button', { name: 'Delete' }).click();
  await copy.getByRole('button', { name: 'Delete' }).click();
  await expect(panel.locator('[data-plan]')).toHaveCount(2);
  await expect(switcher).toContainText('3 Bedrooms');
  expect(errors).toEqual([]);
});

test('agents list, create, open, rename, duplicate and delete plans over MCP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-plans-test', version: '1.0.0' });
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
    const listed = await call<{
      available: boolean;
      plans: Plan[];
      templates: { id: string }[];
      currentPlanId: string;
    }>('list_plans', { sessionId });
    expect(listed.available).toBe(true);
    expect(listed.plans).toHaveLength(1);
    expect(listed.templates.map((template) => template.id)).toContain('layout:2');
    const original = listed.currentPlanId;

    const created = await call<{ currentPlanId: string; plan: Plan; revision: unknown }>(
      'create_plan',
      {
        sessionId,
        name: 'Agent flat',
        template: 'layout:2',
      },
    );
    expect(created.currentPlanId).toBe(created.plan.id);
    await expect(page.locator('#planSwitcher')).toContainText('Agent flat');
    const project = await call<{
      revision: unknown;
      project: { rooms: Record<string, { name: string }> };
    }>('get_project', { sessionId });
    expect(project.revision).toBe(created.revision);
    await call('apply_batch', {
      sessionId,
      requestId: 'agent-flat-note',
      expectedRevision: project.revision,
      operations: [
        {
          type: 'updateRoom',
          id: Object.keys(project.project.rooms)[0],
          patch: { name: 'Agent room' },
        },
      ],
    });

    await call('rename_plan', { sessionId, planId: created.plan.id, name: 'Agent flat v2' });
    const copy = await call<{ plan: Plan }>('duplicate_plan', {
      sessionId,
      planId: created.plan.id,
    });
    expect(copy.plan.name).toBe('Agent flat v2 (copy)');
    await call('open_plan', { sessionId, planId: original });
    await expect(page.locator('#planSwitcher')).toContainText('3 Bedrooms');
    await call('open_plan', { sessionId, planId: copy.plan.id });
    expect(
      Object.values(
        (
          await call<{ project: { rooms: Record<string, { name: string }> } }>('get_project', {
            sessionId,
          })
        ).project.rooms,
      ).map((room) => room.name),
    ).toContain('Agent room');

    const mismatch = await raw('delete_plan', {
      sessionId,
      planId: copy.plan.id,
      confirmName: 'Wrong',
    });
    expect(mismatch.isError).toBe(true);
    expect(mismatch.content[0].text).toContain('CONFIRMATION_MISMATCH');
    const deleted = await call<{ currentPlanId: string }>('delete_plan', {
      sessionId,
      planId: copy.plan.id,
      confirmName: 'Agent flat v2 (copy)',
    });
    expect(deleted.currentPlanId).not.toBe(copy.plan.id);
    const after = await call<{ plans: Plan[] }>('list_plans', { sessionId });
    expect(after.plans.map((plan) => plan.name).sort()).toEqual(['3 Bedrooms', 'Agent flat v2']);
    await expect(page.locator('#planSwitcher')).not.toContainText('(copy)');
  } finally {
    await client.close();
  }
  expect(errors).toEqual([]);
});
