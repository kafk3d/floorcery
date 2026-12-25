import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

async function addSocket(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    const fridge = host.getProject().furniture.find((item) => item.type === 'fridge');
    await host.applyBatch({
      requestId: 'record-socket',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addFurniture',
          catalogId: catalog.find((item) => item.name === 'Double Socket')!.id,
          id: 'record-socket',
          cx: fridge!.cx + 700,
          cy: fridge!.cy,
        },
      ],
    });
  });
}
const focusSocket = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.focus({ furnitureIds: ['record-socket'] });
  });
async function photo(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3000;
    canvas.height = 2000;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = '#7a8b7f';
    context.fillRect(0, 0, 3000, 2000);
    context.fillStyle = '#ffffff';
    context.fillRect(600, 600, 1800, 800);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return { name: 'rating-plate.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

test('a note with a photo on a socket survives reload, is searchable and travels in a home archive', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await addSocket(page);
  await focusSocket(page);
  const section = page.getByTestId('notes-section');
  await expect(section).toContainText('Notes & files');
  await section.getByTestId('add-note').click();
  const editor = section.getByTestId('note-editor');
  await editor.getByTestId('note-text').fill('Rating plate: 16 A, circuit 7 in the hallway panel.');
  await editor.getByTestId('note-source-select').click();
  await page.getByRole('option', { name: 'Measured' }).click();
  const chooser = page.waitForEvent('filechooser');
  await editor.getByTestId('note-attach').click();
  await (await chooser).setFiles(await photo(page));
  await expect(editor.locator('[data-attachment] img')).toBeVisible();
  await editor.getByTestId('note-save').click();
  const card = section.getByTestId('note');
  await expect(card).toContainText('circuit 7');
  await expect(card.getByTestId('note-source')).toContainText('Measured');
  await expect(page.locator('#gNotes [data-note-badge="furniture:record-socket"]')).toHaveCount(1);
  const stored = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const project = host.getProject();
    return { note: project.notes![0], file: project.attachments![0] };
  });
  expect(stored.note.target).toEqual({ kind: 'furniture', id: 'record-socket' });
  expect(stored.file.type).toBe('image/jpeg');
  expect(Math.max(stored.file.width as number, stored.file.height as number)).toBe(2400);
  expect(stored.file.sha256).toMatch(/^[0-9a-f]{64}$/);

  await page.locator('#undo').click();
  await expect(page.locator('#gNotes circle')).toHaveCount(0);
  await page.locator('#redo').click();
  await expect(page.locator('#gNotes circle')).toHaveCount(1);

  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await focusSocket(page);
  await expect(section.getByTestId('note')).toContainText('circuit 7');
  const thumbnail = section.locator('[data-attachment] img');
  await expect(thumbnail).toBeVisible();
  expect(
    await thumbnail.evaluate<number, void, HTMLImageElement>((image) =>
      image.decode().then(() => image.naturalWidth),
    ),
  ).toBe(2400);

  await page.locator('#homeRecordToggle').click();
  const panel = page.getByTestId('home-record-panel');
  await expect(panel).toBeVisible();
  await panel.getByTestId('notes-search').fill('circuit panel');
  await expect(panel.getByTestId('note')).toHaveCount(1);
  await panel.getByTestId('notes-search').fill('wallpaper');
  await expect(panel.getByTestId('notes-empty')).toBeVisible();
  await panel.getByTestId('notes-search').fill('circuit');
  await page.evaluate(async () => (await import('/src/editor/planEditor.ts')).select(null));
  await panel.getByTestId('note-object').click();
  await expect(page.locator('#gSel [data-handle]').first()).toBeAttached();

  const download = page.waitForEvent('download');
  await panel.getByTestId('export-home-archive').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('3 Bedrooms-home-record.zip');
  const archivePath = await file.path();
  const bytes = await readFile(archivePath);
  const text = bytes.toString('latin1');
  expect(text).toContain('project.floorcery.json');
  expect(text).toContain('README.md');
  expect(text).toContain('notes.csv');
  expect(text).toContain(`attachments/${stored.file.id}-rating-plate.jpg`);

  await page.locator('#planSwitcher').click();
  await expect(page.locator('[data-plan]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.evaluate(async () => {
    const { attachmentUrl, forgetAttachment } = await import('/src/homeRecord/attachmentStore.ts');
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const id = host.getProject().attachments![0].id;
    await attachmentUrl(id);
    await forgetAttachment(id);
  });
  const archiveInput = page.getByTestId('archive-input');
  await archiveInput.setInputFiles({
    name: 'Seaside-home-record.zip',
    mimeType: 'application/zip',
    buffer: bytes,
  });
  await expect(page.locator('#planSwitcher')).toContainText('Seaside');
  await focusSocket(page);
  await expect(section.getByTestId('note')).toContainText('circuit 7');
  await expect(section.locator('[data-attachment] img')).toBeVisible();
  await page.locator('#planSwitcher').click();
  await expect(page.locator('[data-plan]')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('agents find and record home notes over MCP with honest provenance', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await addSocket(page);
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-record-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const raw = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args }) as Promise<{
      isError?: boolean;
      content: { text: string }[];
    }>;
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await raw(name, args);
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse(response.content[0].text);
  };
  try {
    const { tools } = await client.listTools();
    expect(tools.find((tool) => tool.name === 'find_notes')!.annotations!.readOnlyHint).toBe(true);
    const { sessions } = await call('list_sessions');
    const sessionId = sessions.at(-1).id;
    const project = await call('get_project', { sessionId });
    const fit = await call('check_replacement_fit', {
      sessionId,
      opening: { width: 598 },
      options: [{ width: 600 }, { width: 595 }],
    });
    expect(fit.revision).toBe(project.revision);
    expect(fit.options.map((option: { status: string }) => option.status)).toEqual([
      'short',
      'check',
    ]);
    expect(fit.options[0].rows[0]).toMatchObject({ id: 'width', margin: -2 });
    expect(fit.options[1].rows[1].missing).toEqual(['opening', 'requirement']);
    const kitchen = Object.entries<{ name: string }>(project.project.rooms).find(([, room]) =>
      /kitchen/i.test(room.name),
    )![0];
    const result = await call('apply_batch', {
      sessionId,
      requestId: 'agent-notes',
      expectedRevision: project.revision,
      label: 'Record ventilation filter',
      operations: [
        {
          type: 'addNote',
          id: 'note-filter',
          target: { kind: 'furniture', id: 'record-socket' },
          kind: 'maintenance',
          text: 'Extractor fan filter: replaced with G4 250x250 on 1 September 2026.',
          source: 'installer',
          date: '2026-09-01',
          status: 'installed',
        },
        {
          type: 'addNote',
          target: { kind: 'room', id: kitchen },
          kind: 'finish',
          text: 'Wall paint probably white matt.',
          source: 'inferred',
        },
      ],
    });
    expect(result.created[0]).toBe('note-filter');
    const upload = await raw('apply_batch', {
      sessionId,
      requestId: 'agent-upload',
      expectedRevision: result.revision,
      operations: [
        {
          type: 'addAttachment',
          attachment: {
            id: 'att-x',
            name: 'x.pdf',
            type: 'application/pdf',
            size: 1,
            createdAt: '2026-01-01',
          },
        },
      ],
    });
    expect(upload.isError).toBe(true);
    const found = await call('find_notes', {
      sessionId,
      query: 'which filter does the ventilation fan take?',
    });
    expect(found.notes[0].note.id).toBe('note-filter');
    expect(found.notes[0].note.source).toBe('installer');
    expect(found.notes[0].object).toMatchObject({
      kind: 'furniture',
      id: 'record-socket',
      type: 'socket',
      exists: true,
    });
    expect(found.notes[0].object.room.id).toBeTruthy();
    const finishes = await call('find_notes', { sessionId, kind: 'finish', roomId: kitchen });
    expect(finishes.notes.map((row: { note: { source: string } }) => row.note.source)).toEqual([
      'inferred',
    ]);
    await expect(page.locator('#gNotes circle')).toHaveCount(2);
    await page.locator('#homeRecordToggle').click();
    await expect(page.getByTestId('home-record-panel').getByTestId('note')).toHaveCount(2);
  } finally {
    await client.close();
  }
  expect(errors).toEqual([]);
});

test('pin a dated wall photo, reopen it from Home record, and retain the original reference after moving the wall', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const wallId = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const wall = host
      .getProject()
      .architecture!.wallSegments!.find(
        ({ start, end }) => Math.hypot(end.x - start.x, end.y - start.y) >= 1000,
      );
    await host.focusNote({ kind: 'wall', id: wall!.id });
    return wall!.id;
  });
  const section = page.getByTestId('notes-section');
  await section.getByRole('button', { name: 'Pin a wall photo' }).click();
  const editor = section.getByTestId('note-editor');
  await editor.getByTestId('wall-photo-face').click();
  await page.getByRole('option', { name: /^Left face/ }).click();
  await editor.getByTestId('wall-photo-offset').fill('650');
  await editor.getByTestId('wall-photo-height').fill('800');
  await editor.getByTestId('note-date').fill('2026-11-03');
  await editor.getByTestId('note-text').fill('Photo before the wall was closed');
  await editor.getByTestId('note-file-input').setInputFiles(await photo(page));
  await expect(editor.locator('[data-attachment] img')).toBeVisible();
  await editor.getByTestId('note-save').click();
  await expect(section.getByTestId('wall-photo-reference')).toContainText('650 mm from wall start');

  await page.locator('#homeRecordToggle').click();
  const record = page.getByTestId('home-record-panel');
  await record.getByTestId('notes-search').fill('drywall');
  const card = record.getByTestId('note');
  await expect(card).toContainText('Photo before the wall was closed');
  await expect(card.locator('[data-attachment] img')).toBeVisible();
  await card.getByTestId('note-object').click();
  await expect(page.locator('[data-wall-photo-position]')).toBeVisible();
  await expect(section.getByTestId('wall-photo-reference')).toContainText('Left face');
  await record.getByRole('button', { name: 'Close', exact: true }).click();

  await page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const wall = host.getProject().architecture!.wallSegments!.find((item) => item.id === id);
    await host.applyBatch({
      requestId: 'adjust-wall-after-photo',
      expectedRevision: host.getRevision(),
      operations: [{ type: 'updateWall', id, patch: { height: wall!.height - 100 } }],
    });
    await host.focusNote({ kind: 'wall', id });
  }, wallId);
  await expect(section.getByTestId('wall-photo-reference')).toContainText(
    'Wall geometry has changed',
  );
  await expect(section.locator('[data-attachment] img')).toBeVisible();
});
