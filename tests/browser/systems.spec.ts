import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { choose } from './selectMenu.ts';
import type { Page } from '@playwright/test';
import type { Furniture, NoteTarget, Point, Project } from '../../src/types/project.ts';

type ToolText = { text: string };
type SystemsResult = {
  revision: number;
  systems: {
    label: string;
    location: string;
    points: { type: string; room?: { name: string }; wall: { id: string } }[];
  }[];
  unconnected: { water: { id: string }[] };
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

async function kitchen(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    const id = (type: string) => catalog.find((item) => item.type === type)!.id;
    const wall = (wallId: string, start: Point, end: Point) => ({
      id: wallId,
      start,
      end,
      thickness: 200,
      height: 2600,
    });
    await host.applyBatch({
      requestId: 'systems-kitchen',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'setFloorPlan',
          preserveFurniture: false,
          floorPlan: {
            ceilingHeight: 2600,
            walls: [
              wall('n', { x: 0, y: 0 }, { x: 5000, y: 0 }),
              wall('e', { x: 5000, y: 0 }, { x: 5000, y: 4000 }),
              wall('s', { x: 5000, y: 4000 }, { x: 0, y: 4000 }),
              wall('w', { x: 0, y: 4000 }, { x: 0, y: 0 }),
            ],
            rooms: [
              {
                id: 'kitchen',
                name: 'Kitchen',
                mat: 'wood',
                poly: [
                  [100, 100],
                  [4900, 100],
                  [4900, 3900],
                  [100, 3900],
                ],
              },
            ],
            openings: [],
          },
        },
        {
          type: 'addFurniture',
          catalogId: id('socket'),
          id: 's1',
          wall: { id: 'n', distance: 800 },
        },
        {
          type: 'addFurniture',
          catalogId: id('socket'),
          id: 's2',
          wall: { id: 'n', distance: 2400 },
        },
        {
          type: 'addFurniture',
          catalogId: id('waterpoint'),
          id: 'tap',
          wall: { id: 'e', distance: 900 },
        },
      ],
    });
  });
}
const project = (page: Page): Promise<Project> =>
  page.evaluate(async () =>
    (await (await import('/src/services/editorHost.ts')).getEditorHost()).getProject(),
  );
const point = async (page: Page, id: string): Promise<Furniture> =>
  (await project(page)).furniture.find((item) => item.id === id)!;

test('homeowners record a circuit, connect sockets, find them and print the schedule', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await kitchen(page);
  await page.locator('#gFurn [data-fid="s1"]').click({ force: true });
  const field = page.locator('[data-system-field]');
  await choose(field.getByRole('combobox'), 'new:circuit');
  await expect(page.locator('#fSystemLabel')).toHaveValue('C1');
  await page.locator('#fSystemName').fill('Kitchen sockets');
  await page.getByRole('button', { name: 'Create and connect' }).click();
  await expect(field.getByRole('combobox')).toContainText('C1 · Kitchen sockets');
  const circuit = (await project(page)).systems![0];
  expect(circuit).toMatchObject({ kind: 'circuit', name: 'Kitchen sockets', label: 'C1' });

  await page.locator('#gFurn [data-fid="s2"]').click({ force: true });
  await choose(page.locator('[data-system-field]').getByRole('combobox'), circuit.id);
  expect((await point(page, 's2')).system).toBe(circuit.id);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await point(page, 's2')).system).toBeUndefined();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect((await point(page, 's2')).system).toBe(circuit.id);

  await page.locator('#gFurn [data-fid="tap"]').click({ force: true });
  const options = page.locator('[data-system-field]').getByRole('combobox');
  await options.click();
  await expect(page.getByRole('option', { name: 'C1 · Kitchen sockets' })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'New water branch…' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('#gFurn [data-fid="s1"]').click({ force: true });
  await page.getByRole('button', { name: 'Manage systems' }).click();
  const systems = page.getByTestId('systems');
  await expect(systems.locator(`[data-system-count="${circuit.id}"]`)).toHaveText('2');
  await systems.locator(`[data-system-open="${circuit.id}"]`).click();
  await expect(page.locator('#gFocus [data-focus-rings] circle')).toHaveCount(2);
  await expect(systems.getByTestId('systems-unconnected')).toContainText('1');

  await systems.locator(`[data-system="${circuit.id}"]`).hover();
  await systems.getByRole('button', { name: 'Edit' }).click();
  await systems.locator('input[type="number"]').fill('32');
  await systems.getByTestId('system-save').click();
  expect((await project(page)).systems![0].rating).toBe(32);

  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.locator('#layers [data-layer="circuitLabels"]').click();
  await expect(page.locator('#gSystemTags [data-system-tag]')).toHaveCount(2);
  await expect(page.locator('#gSystemTags')).toContainText('C1');
  await page.keyboard.press('Escape');

  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  await choose(dialog.getByTestId('print-phase'), 'services');
  const sheet = dialog.locator('[data-print-sheet]');
  await expect(sheet).toContainText('C1 · Kitchen sockets');
  await expect(sheet).toContainText('32 A');
  await expect(sheet).toContainText('Not connected');
  await expect(sheet.locator('.svc-tag')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Close' }).click();

  await systems.locator(`[data-system="${circuit.id}"]`).hover();
  await systems.locator(`[data-system-delete="${circuit.id}"]`).click();
  await expect(systems.locator(`[data-system="${circuit.id}"]`)).toContainText('2');
  await systems.getByTestId('system-delete-confirm').click();
  await expect(systems.locator('[data-system]')).toHaveCount(0);
  expect((await point(page, 's1')).system).toBeUndefined();
  await page.keyboard.press('ControlOrMeta+z');
  expect((await point(page, 's1')).system).toBe(circuit.id);
  expect(errors).toEqual([]);
});

test('dragging a wall carries its sockets along in one undo step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await kitchen(page);
  const before = await point(page, 's1');
  const tap = await point(page, 'tap');
  await page.evaluate(async (wallId: string) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.applyBatch({
      requestId: 'wall-note',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addNote',
          id: 'wall-note',
          target: { kind: 'wall', id: wallId },
          kind: 'finish',
          text: 'Kitchen wall paint',
          source: 'document',
        },
      ],
    });
  }, before.wallId!);
  await page.locator('#tools [data-tool="wallMove"]').click();
  const north = await page.evaluate(() => {
    const rect = [...document.querySelectorAll<SVGRectElement>('#gWalls [data-wall]')].find(
      (node) => Number(node.getAttribute('y')) < 0 && Number(node.getAttribute('width')) > 4000,
    )!;
    const box = rect.getBoundingClientRect();
    return { x: box.x + box.width * 0.75, y: box.y + box.height / 2 };
  });
  const scale = await page.evaluate(() => {
    const svg = document.getElementById('plan') as unknown as SVGSVGElement;
    return svg.clientWidth / svg.viewBox.baseVal.width;
  });
  await page.mouse.move(north.x, north.y);
  await page.mouse.down();
  await page.mouse.move(north.x, north.y + 150 * scale, { steps: 4 });
  await page.mouse.move(north.x, north.y + 300 * scale, { steps: 4 });
  await page.mouse.up();
  const after = await point(page, 's1');
  expect(after.cx).toBe(before.cx);
  expect(after.cy).toBeCloseTo(before.cy + 300, 0);
  expect(after.rot).toBe(before.rot);
  const walls = (await project(page)).architecture!.wallSegments!;
  expect(walls.some((wall) => wall.id === after.wallId)).toBe(true);
  expect(
    (
      (await project(page)).notes!.find((note) => note.id === 'wall-note')!.target as Extract<
        NoteTarget,
        { id: string }
      >
    ).id,
  ).toBe(after.wallId);
  expect((await point(page, 's2')).cy).toBeCloseTo(after.cy, 3);
  expect(await point(page, 'tap')).toEqual(tap);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await point(page, 's1')).cy).toBe(before.cy);
  expect(errors).toEqual([]);
});

test('agents read circuits and unconnected points with get_systems over MCP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await kitchen(page);
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-systems-test', version: '1.0.0' });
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
    const response = await client.callTool({ name, arguments: args });
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse((response.content as ToolText[])[0].text) as T;
  };
  try {
    const { tools } = await client.listTools();
    expect(tools.find((tool) => tool.name === 'get_systems')!.annotations!.readOnlyHint).toBe(true);
    const { sessions } = await call<{ sessions: { id: string }[] }>('list_sessions');
    const sessionId = sessions.at(-1)!.id;
    const { revision } = await call<{ revision: number }>('get_project', { sessionId });
    await call('apply_batch', {
      sessionId,
      requestId: 'agent-circuit',
      expectedRevision: revision,
      label: 'Record kitchen circuit',
      operations: [
        {
          type: 'addSystem',
          system: {
            id: 'c12',
            kind: 'circuit',
            name: 'Kitchen sockets',
            label: 'C12',
            rating: 20,
            location: 'Consumer unit in hallway cupboard',
          },
          connect: ['s1', 's2'],
        },
      ],
    });
    const result = await call<SystemsResult>('get_systems', { sessionId });
    const kitchenCircuit = result.systems.find((system) =>
      system.points.some((item) => item.room?.name === 'Kitchen' && item.type === 'socket'),
    )!;
    expect([kitchenCircuit.label, kitchenCircuit.location]).toEqual([
      'C12',
      'Consumer unit in hallway cupboard',
    ]);
    expect(kitchenCircuit.points.map((item) => item.wall.id)).toEqual(['n', 'n']);
    expect(result.unconnected.water.map((item) => item.id)).toEqual(['tap']);
    const rejected = await client.callTool({
      name: 'apply_batch',
      arguments: {
        sessionId,
        requestId: 'agent-wrong',
        expectedRevision: result.revision,
        operations: [{ type: 'updateFurniture', id: 'tap', patch: { system: 'c12' } }],
      },
    });
    expect(rejected.isError).toBe(true);
    expect((rejected.content as ToolText[])[0].text).toContain('INVALID_SYSTEM');
  } finally {
    await client.close();
  }
  expect(errors).toEqual([]);
});
