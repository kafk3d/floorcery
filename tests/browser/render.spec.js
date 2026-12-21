import { test, expect } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolve } from 'node:path';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const imageSize = (page, src) =>
  page.evaluate(async (value) => {
    const image = new Image();
    image.src = value;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, src);

test('a host photo render action adds a 3D toolbar button and captures without moving the view', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    await host.setView('3d');
  });
  const canvas = page.locator('#view3d canvas');
  await expect(canvas).toBeVisible();
  const button = page.getByRole('button', { name: 'Photo render', exact: true });
  await expect(button).toHaveCount(0);
  await page.evaluate(async () => {
    const { hostActions } = await import('/src/stores/hostActions.js');
    window.renderCalls = 0;
    hostActions.render = () => window.renderCalls++;
  });
  await expect(button).toBeVisible();
  await button.click();
  expect(await page.evaluate(() => window.renderCalls)).toBe(1);

  const before = await canvas.evaluate((node) => [node.width, node.height]);
  const auto = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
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
  expect(auto.brief.room.id).toBe(auto.request.roomId);
  expect(auto.brief.camera).toMatchObject({ mode: 'auto', eyeMm: 1350 });
  expect(auto.brief.furniture.length).toBeGreaterThan(0);
  expect(await canvas.evaluate((node) => [node.width, node.height])).toEqual(before);

  const current = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    const result = await host.prepareRender({ camera: 'current' });
    return { request: result.request, angles: result.angles, eyeMm: result.brief.camera.eyeMm };
  });
  expect(current.request.camera).toBe('current');
  expect(current.angles).toBe(0);
  expect(current.eyeMm).toBeGreaterThan(2200);
  expect(await canvas.evaluate((node) => [node.width, node.height])).toEqual(before);

  await page.evaluate(async () => {
    const { hostActions } = await import('/src/stores/hostActions.js');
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
    expect(tool.annotations.readOnlyHint).toBe(true);
    const sessions = JSON.parse(
      (await client.callTool({ name: 'list_sessions', arguments: {} })).content[0].text,
    ).sessions;
    const sessionId = sessions.at(-1).id;
    const project = JSON.parse(
      (await client.callTool({ name: 'get_project', arguments: { sessionId } })).content[0].text,
    );
    const response = await client.callTool({ name: 'prepare_render', arguments: { sessionId } });
    expect(response.isError, JSON.stringify(response.content[0])).not.toBe(true);
    expect(response.content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(response.content[0].data.length).toBeGreaterThan(5000);
    const details = JSON.parse(response.content[1].text);
    expect(details.revision).toBe(project.revision);
    expect(details.request).toMatchObject({ camera: 'auto', angle: 0 });
    expect(details.brief.room.id).toBe(details.request.roomId);
    expect(details.brief.finishes.walls).toMatch(/#[0-9a-f]{6}/);
    expect(details).not.toHaveProperty('prompt');
    const bad = await client.callTool({
      name: 'prepare_render',
      arguments: { sessionId, roomId: 'no-such-room' },
    });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain('NOT_FOUND');
    const after = JSON.parse(
      (await client.callTool({ name: 'get_project', arguments: { sessionId } })).content[0].text,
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
    const host = await (await import('/src/services/editorHost.js')).getEditorHost();
    const capture = await host.prepareRender({});
    return { camera: capture.request.camera, reference: capture.reference.width };
  });
  expect(result).toEqual({ camera: 'auto', reference: 512 });
});
