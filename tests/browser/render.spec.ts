import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';
import type { Furniture, Polygon, Project, Room } from '../../src/types/project.ts';

type ToolResult = {
  isError?: boolean;
  content: { type: string; text?: string; data?: string; mimeType?: string }[];
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const imageSize = (page: Page, src: string) =>
  page.evaluate(async (value: string) => {
    const image = new Image();
    image.src = value;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, src);

test('a host photo render action adds a 3D toolbar button and captures without moving the view', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.setView('3d');
  });
  const canvas = page.locator('#view3d canvas');
  await expect(canvas).toBeVisible();
  const button = page.getByRole('button', { name: 'Photo render', exact: true });
  await expect(button).toHaveCount(0);
  await page.evaluate(async () => {
    const { hostActions } = await import('/src/stores/hostActions.ts');
    window.renderCalls = 0;
    hostActions.render = () => window.renderCalls++;
  });
  await expect(button).toBeVisible();
  await button.click();
  expect(await page.evaluate(() => window.renderCalls)).toBe(1);

  const before = await canvas.evaluate((node: HTMLCanvasElement) => [node.width, node.height]);
  const auto = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const first = await host.prepareRender({});
    const second = first.angles > 1 ? await host.prepareRender({ angle: 1 }) : first;
    return {
      request: first.request,
      angles: first.angles,
      reference: first.reference,
      preview: first.preview.dataUrl,
      brief: first.brief,
      moved: second.preview.dataUrl !== first.preview.dataUrl || first.angles < 2,
      prompt: 'prompt' in first,
    };
  });
  expect(auto.request).toMatchObject({ camera: 'auto', angle: 0 });
  expect(auto.request.roomId).toBeTruthy();
  expect(auto.angles).toBeGreaterThan(0);
  expect(auto.moved).toBe(true);
  expect(auto.prompt).toBe(false);
  expect(auto.reference).toMatchObject({ width: 512, height: 384 });
  expect(auto.reference.dataUrl).toMatch(/^data:image\/png;base64,/);
  expect(await imageSize(page, auto.reference.dataUrl)).toEqual([512, 384]);
  expect(await imageSize(page, auto.preview)).toEqual([1024, 768]);
  expect(auto.brief.room!.id).toBe(auto.request.roomId);
  expect(auto.brief.camera).toMatchObject({ mode: 'auto', eyeMm: 1350 });
  expect(auto.brief.furniture.length).toBeGreaterThan(0);
  expect(await canvas.evaluate((node: HTMLCanvasElement) => [node.width, node.height])).toEqual(
    before,
  );

  const current = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const result = await host.prepareRender({ camera: 'current' });
    return { request: result.request, angles: result.angles, eyeMm: result.brief.camera!.eyeMm };
  });
  expect(current.request.camera).toBe('current');
  expect(current.angles).toBe(0);
  expect(current.eyeMm).toBeGreaterThan(2200);
  expect(await canvas.evaluate((node: HTMLCanvasElement) => [node.width, node.height])).toEqual(
    before,
  );

  await page.evaluate(async () => {
    const { hostActions } = await import('/src/stores/hostActions.ts');
    hostActions.render = null;
  });
  await expect(button).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('MCP prepare_render returns a clean reference image and a brief of what the camera sees', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('#gFurn .furn').first()).toBeVisible();
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-render-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  try {
    const listed = await client.listTools();
    const tool = listed.tools.find((item) => item.name === 'prepare_render');
    expect(tool!.annotations!.readOnlyHint).toBe(true);
    const sessions = JSON.parse(
      ((await client.callTool({ name: 'list_sessions', arguments: {} })) as ToolResult).content[0]
        .text!,
    ).sessions;
    const sessionId = sessions.at(-1).id;
    const project = JSON.parse(
      ((await client.callTool({ name: 'get_project', arguments: { sessionId } })) as ToolResult)
        .content[0].text!,
    );
    const response = (await client.callTool({
      name: 'prepare_render',
      arguments: { sessionId },
    })) as ToolResult;
    expect(response.isError, JSON.stringify(response.content[0])).not.toBe(true);
    expect(response.content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(response.content[0].data!.length).toBeGreaterThan(5000);
    const details = JSON.parse(response.content[1].text!);
    expect(details.revision).toBe(project.revision);
    expect(details.request).toMatchObject({ camera: 'auto', angle: 0 });
    expect(details.brief.room.id).toBe(details.request.roomId);
    expect(details.brief.finishes.walls).toMatch(/#[0-9a-f]{6}/);
    expect(details).not.toHaveProperty('prompt');
    const bad = (await client.callTool({
      name: 'prepare_render',
      arguments: { sessionId, roomId: 'no-such-room' },
    })) as ToolResult;
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain('NOT_FOUND');
    const after = JSON.parse(
      ((await client.callTool({ name: 'get_project', arguments: { sessionId } })) as ToolResult)
        .content[0].text!,
    );
    expect(after.revision).toBe(project.revision);
  } finally {
    await client.close();
  }
});

test('a capture right after switching to 3D waits for the fly-in instead of failing', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: '3D scene', exact: true }).click();
  const result = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const capture = await host.prepareRender({});
    return { camera: capture.request.camera, reference: capture.reference.width };
  });
  expect(result).toEqual({ camera: 'auto', reference: 512 });
});

test('a custom view renders the pose it is given and reports the room it looks at', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const result = await page.evaluate(async () => {
    const project = (await (await fetch('/src/templates/one-bed-open-plan.json')).json()).project;
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.openProject(project);
    await host.setView('3d');
    const living = project.architecture.rooms.find((room: Room) => room.id === 'living');
    const xs = (living.poly as Polygon).map(([x]) => x),
      ys = (living.poly as Polygon).map(([, y]) => y);
    const pose = {
      x: Math.round((Math.min(...xs) + Math.max(...xs)) / 2),
      y: Math.round((Math.min(...ys) + Math.max(...ys)) / 2),
      yawDeg: 0,
      pitchDeg: 0,
      eyeMm: 1400,
      hfovDeg: 70,
    };
    const capture = await host.prepareRender({ camera: 'custom', view: pose });
    const outside = await host.prepareRender({
      camera: 'custom',
      view: { ...pose, x: -20000, y: -20000 },
    });
    return {
      pose,
      request: capture.request,
      view: capture.view,
      reference: capture.reference,
      kind: capture.brief.camera!.kind,
      roomId: capture.brief.room?.id,
      outsideRoom: outside.request.roomId ?? null,
      outsideView: outside.view,
    };
  });
  expect(result.request.camera).toBe('custom');
  expect(result.kind).toBe('custom');
  expect(result.roomId).toBe('living');
  expect(result.view).toMatchObject({
    x: result.pose.x,
    y: result.pose.y,
    yawDeg: 0,
    pitchDeg: 0,
    eyeMm: 1400,
  });
  expect(result.view.hfovDeg).toBeCloseTo(70, 0);
  expect(result.reference).toMatchObject({ width: 512, height: 384 });
  expect(result.outsideRoom).toBeNull();
  expect(result.outsideView.x).toBe(-20000);
});

test('an object hidden behind a wall is not listed, while the same object in view is', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const result = await page.evaluate(async () => {
    const template = (await (await fetch('/src/templates/one-bed-open-plan.json')).json()).project;
    const living = template.architecture.rooms.find((room: Room) => room.id === 'living');
    const poly: Polygon = living.poly;
    const inside = (p: { x: number; y: number }) => {
      let result = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, ay] = poly[i],
          [bx, by] = poly[j];
        if (ay > p.y !== by > p.y && p.x < ((bx - ax) * (p.y - ay)) / (by - ay) + ax)
          result = !result;
      }
      return result;
    };
    const cx = poly.reduce((sum, [x]) => sum + x, 0) / poly.length,
      cy = poly.reduce((sum, [, y]) => sum + y, 0) / poly.length;
    const openings: Furniture[] = template.furniture.filter((item: Furniture) =>
      /^(door|window)/.test(item.type),
    );
    const edges = poly
      .map(([x, y], i) => {
        const [nx, ny] = poly[(i + 1) % poly.length];
        const mid = { x: (x + nx) / 2, y: (y + ny) / 2 },
          length = Math.hypot(nx - x, ny - y),
          nxOut = -(ny - y) / length,
          nyOut = (nx - x) / length;
        const outward = inside({ x: mid.x + nxOut * 100, y: mid.y + nyOut * 100 })
          ? { x: -nxOut, y: -nyOut }
          : { x: nxOut, y: nyOut };
        return { mid, length, outward };
      })
      .filter(({ mid }) =>
        openings.every((item) => Math.hypot(item.cx - mid.x, item.cy - mid.y) > 900),
      )
      .sort((a, b) => b.length - a.length);
    const edge = edges[0];
    const yawDeg = (Math.atan2(edge.mid.y - cy, edge.mid.x - cx) * 180) / Math.PI;
    const chair = (id: string, cx: number, cy: number) => ({
      id,
      type: 'chair',
      name: 'Dining Chair',
      cx: Math.round(cx),
      cy: Math.round(cy),
      w: 500,
      d: 500,
      h: 900,
      rot: 0,
      color: '#ca896b',
    });
    const reach = Math.hypot(edge.mid.x - cx, edge.mid.y - cy);
    const project = structuredClone(template);
    project.furniture.push(
      chair(
        'control-chair',
        cx + ((edge.mid.x - cx) / reach) * 1200,
        cy + ((edge.mid.y - cy) / reach) * 1200,
      ),
      chair('hidden-chair', edge.mid.x + edge.outward.x * 400, edge.mid.y + edge.outward.y * 400),
    );
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.openProject(project);
    await host.setView('3d');
    const capture = await host.prepareRender({
      camera: 'custom',
      view: {
        x: Math.round(cx),
        y: Math.round(cy),
        yawDeg: Math.round(yawDeg * 10) / 10,
        pitchDeg: 0,
        eyeMm: 1350,
        hfovDeg: 70,
      },
    });
    return {
      listed: capture.brief.furniture.flatMap((item) => item.ids || [item.id]),
    };
  });
  expect(result.listed).toContain('control-chair');
  expect(result.listed).not.toContain('hidden-chair');
});
