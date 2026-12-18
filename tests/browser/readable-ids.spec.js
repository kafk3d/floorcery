import { test, expect } from '@playwright/test';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const host = (page, run, arg) =>
  page.evaluate(
    async ([source, value]) => {
      const editor = await (await import('/src/services/editorHost.js')).getEditorHost();
      return new Function('editor', 'value', `return (${source})(editor, value)`)(editor, value);
    },
    [run.toString(), arg],
  );
const opaque = (id) => /^f[0-9a-z]{9,}$/.test(id) || /^(f|wall)-[0-9a-f-]{36}$/.test(id);
const readable = /^[a-z0-9-]+-[a-z]+(-\d+)?$/;

test('placed furniture gets a readable id the user can copy for the assistant', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('sofa');
  await page.locator('#lib .item:visible').first().click();
  const [id] = await host(page, (editor) => editor.getSelection());
  expect(id).toMatch(readable);
  expect(opaque(id)).toBe(false);
  const project = await host(page, (editor) => editor.getProject());
  expect(project.furniture.some((item) => item.id === id)).toBe(true);
  const chip = page.locator('#panel [data-copy-id]');
  await expect(chip).toHaveText(`@${id}`);
  await expect(page.locator('#panel h3 .sr-only')).toHaveText('Furniture Properties');
  await chip.click();
  await expect(page.locator('#toast')).toContainText(`@${id}`);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`@${id}`);
  await page.keyboard.press('Control+d');
  const [copy] = await host(page, (editor) => editor.getSelection());
  expect(copy).not.toBe(id);
  expect(copy).toMatch(readable);
  expect(errors).toEqual([]);
});

test('the room panel lists each wall face with its facing, length and net area', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const id = await page.locator('#gRooms .room').first().getAttribute('data-room');
  await host(page, (editor, roomId) => editor.focus({ roomId }), id);
  expect(await host(page, (editor) => editor.getSelection())).toEqual([id]);
  await expect(page.locator('#panel [data-copy-id]')).toHaveText(`@${id}`);
  const walls = page.locator('#panel [data-room-walls]');
  await walls.locator('summary').click();
  const rows = walls.locator('tr[data-side]');
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
  await expect(rows.first()).toContainText(/\d m/);
  await rows.first().hover();
  await expect(page.locator('#gSel line[stroke-width="7"]')).toHaveCount(1);
  await rows.first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`@${id}/s1`);
  await page.mouse.move(5, 5);
  await expect(page.locator('#gSel line[stroke-width="7"]')).toHaveCount(0);
  await host(page, (editor, roomId) => editor.focus({ roomId }), id);
  await expect(page.locator('#panel [data-room-walls]')).toHaveAttribute('open', '');
});

test('tidy ids renames machine ids in one undoable step', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const before = await host(page, (editor) => editor.getProject());
  const legacy = before.furniture.filter((item) => opaque(item.id));
  expect(legacy.length).toBeGreaterThan(0);
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Tidy IDs', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('IDs renamed');
  const after = await host(page, (editor) => editor.getProject());
  expect(after.furniture.filter((item) => opaque(item.id))).toEqual([]);
  expect(after.furniture).toHaveLength(before.furniture.length);
  expect(after.furniture.map((item) => item.id).every((id) => readable.test(id))).toBe(true);
  await page.keyboard.press('Control+z');
  const undone = await host(page, (editor) => editor.getProject());
  expect(undone.furniture.map((item) => item.id)).toEqual(before.furniture.map((item) => item.id));
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Tidy IDs', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('IDs renamed');
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Tidy IDs', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('already readable');
});
