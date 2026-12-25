import { expect, test, type Locator, type Page } from '@playwright/test';
import { choose } from './selectMenu.ts';

async function openStudio(page: Page): Promise<Locator> {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.locator('.studio-toggle').click();
  return page.getByTestId('studio-materials');
}

test('scene presets and paint controls work from the keyboard with a single undo', async ({
  page,
}) => {
  const studio = await openStudio(page);
  const day = studio.getByRole('radio', { name: 'Day', exact: true });
  await expect(day).toBeChecked();
  await day.focus();
  await day.press('ArrowRight');
  await expect(studio.getByRole('radio', { name: 'Evening' })).toBeChecked();

  const wall = studio.getByRole('button', { name: 'Wall Color', exact: true });
  const original = await wall.textContent();
  await wall.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Wall Color' });
  const hex = dialog.getByRole('textbox', { name: 'HEX' });
  await expect(dialog).toBeVisible();
  await hex.fill('#xyz');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await hex.press('Escape');
  await expect(dialog).toBeHidden();
  expect(await wall.textContent()).toBe(original);
  await expect(wall).toBeFocused();

  await wall.click();
  const spectrum = dialog.getByTestId('paint-spectrum');
  await expect(spectrum).toHaveCSS('background-image', /linear-gradient/);
  const beforeClick = await hex.inputValue();
  await spectrum.click({ position: { x: 120, y: 80 } });
  await expect(hex).not.toHaveValue(beforeClick);
  await dialog.getByRole('button', { name: 'Soft Sage', exact: true }).click();
  const preset = await hex.inputValue();
  await dialog.getByRole('slider', { name: 'Hue' }).press('End');
  await expect(hex).not.toHaveValue(preset);
  await hex.fill('4A729B');
  await hex.press('Enter');
  await expect(wall).toContainText('#4a729b');
  await expect(wall).toBeFocused();
  await page.locator('#undo').click();
  await expect(wall).toHaveText(original!);
});

test('floor and furniture controls apply to the selected plan items', async ({ page }) => {
  const studio = await openStudio(page);
  const floor = studio.getByRole('combobox', { name: 'Floor Finish' });
  await expect(floor).toHaveCount(0);
  const { roomId, mat, furnitureId } = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const project = host.getProject();
    const roomId = Object.keys(project.rooms)[0];
    await host.focus({ roomId });
    return { roomId, mat: project.rooms[roomId].mat, furnitureId: project.furniture[0].id };
  });
  const replacement = mat === 'tile600' ? 'wood' : 'tile600';
  await choose(floor, replacement);
  await studio.getByRole('button', { name: 'Apply to Selected Room' }).click();
  const material = await page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const material = host.getProject().rooms[id].mat;
    return material;
  }, roomId);
  expect(material).toBe(replacement);

  await page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.focus({ furnitureIds: [id] });
  }, furnitureId);
  await expect(floor).toHaveCount(0);
  const furniture = studio.getByRole('button', { name: 'Furniture Color', exact: true });
  await furniture.click();
  const hex = page.getByRole('dialog').getByRole('textbox', { name: 'HEX' });
  await hex.fill('#c45f39');
  await hex.press('Enter');
  await expect(furniture).toContainText('#c45f39');
  const color = await page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject().furniture.find((item) => item.id === id)!.color;
  }, furnitureId);
  expect(color).toBe('#c45f39');
});

test('colour pickers close on an outside click and furniture colours use the same picker', async ({
  page,
}) => {
  const studio = await openStudio(page);
  const wall = studio.getByRole('button', { name: 'Wall Color', exact: true });
  const original = await wall.textContent();
  await wall.click();
  const picker = page.getByRole('dialog', { name: 'Wall Color' });
  await expect(picker).toBeVisible();
  await picker.getByRole('textbox', { name: 'HEX' }).fill('#123456');
  await page.mouse.click(700, 300);
  await expect(picker).toBeHidden();
  expect(await wall.textContent()).toBe(original);

  const furnitureId = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const item = host.getProject().furniture.find((value) => value.type === 'sofa');
    await host.focus({ furnitureIds: [item!.id] });
    return item!.id;
  });
  await expect(page.locator('#panel input[type="color"]').first()).toBeHidden();
  const field = page.locator('#panel').getByRole('button', { name: /^Furniture Color: #/ });
  await field.click();
  const furniturePicker = page.getByRole('dialog', { name: 'Furniture Color' });
  await furniturePicker.getByRole('textbox', { name: 'HEX' }).fill('#4a729b');
  await furniturePicker.getByTestId('color-save').click();
  await expect(furniturePicker).toBeHidden();
  const color = await page.evaluate(async (id) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject().furniture.find((value) => value.id === id)!.color;
  }, furnitureId);
  expect(color).toBe('#4a729b');
});
