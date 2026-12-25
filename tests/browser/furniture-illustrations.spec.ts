import { expect, test } from '@playwright/test';
import { choose } from './selectMenu.ts';

test('furnished view uses overhead textures while print uses vector symbols', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    const table = catalog.find((item) => item.modelKey === 'wooden_table_02');
    const desk = catalog.find((item) => item.product?.articleNumber === 'P-20226-H-000000');
    await host.applyBatch({
      requestId: 'illustration-fixture',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addFurniture',
          catalogId: table!.id,
          id: 'texture-sample',
          cx: 5000,
          cy: 4000,
          rot: 90,
        },
        { type: 'addFurniture', catalogId: desk!.id, id: 'desk-sample', cx: 6500, cy: 4000 },
      ],
    });
  });
  const furniture = page.locator('#gFurn [data-fid="texture-sample"]');
  await expect(furniture.locator('image')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('textured wooden table');
  const thumbnail = page.locator('#lib .item-preview img');
  await expect(thumbnail).toHaveAttribute('src', /catalog\/previews\/wooden_table_02\.webp$/);
  await expect
    .poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(256);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /^Furnished/ }).click();
  await page.keyboard.press('Escape');
  const image = furniture.locator('image[data-plan-illustration]');
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('href', /catalog\/plan\/wooden_table_02\.webp$/);
  await expect(image).toHaveAttribute('width', '1134');
  await expect(image).toHaveAttribute('height', '706');
  await expect(furniture).toHaveAttribute('transform', 'translate(5000 4000) rotate(90)');
  await expect(
    page.locator('#gFurn [data-fid="desk-sample"] [data-furniture-finish]'),
  ).toBeVisible();
  const printed = await page.evaluate(async () => {
    const { printSource } = await import('/src/editor/planEditor.ts');
    return printSource().layers.furniture;
  });
  expect(printed).toContain('data-fid="texture-sample"');
  expect(printed).not.toContain('data-plan-illustration');
  expect(printed).not.toContain('data-furniture-finish');
  const capture = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return (await host.capture()).slice(0, 22);
  });
  expect(capture).toBe('data:image/png;base64,');
  await page.reload();
  await expect(image).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.applyBatch({
      requestId: 'illustration-tint',
      expectedRevision: host.getRevision(),
      operations: [{ type: 'updateFurniture', id: 'texture-sample', patch: { color: '#b04d43' } }],
    });
  });
  await expect(image).toHaveCount(0);
  await expect(furniture.locator('rect[fill="#b04d43"]').first()).toBeVisible();
});

test('the brand filter exposes new product references with searchable model numbers', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const brands = page.getByRole('combobox', { name: 'Brand / source', exact: true });
  await brands.click();
  const menu = page.getByRole('listbox', { name: 'Brand / source', exact: true });
  for (const brand of ['IKEA', 'Samsung', 'MUJI', 'Article', 'Herman Miller']) {
    const option = menu.getByRole('option', { name: brand, exact: true });
    await expect(option.locator('svg')).toBeVisible();
    if (['Article', 'Herman Miller'].includes(brand))
      await expect(option.getByText(brand, { exact: true })).not.toHaveClass(/sr-only/);
  }
  await page.keyboard.press('Escape');
  await choose(brands, 'Herman Miller');
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('DSX.47RYGE8');
  await page.locator('#lib .lib-accordion:not([hidden]) > summary').click();
  await expect(page.locator('#lib .item:visible')).toHaveCount(1);
  await expect(page.locator('#lib .item:visible')).toContainText('Eames Molded Plastic Side Chair');
  await expect(page.locator('#lib .item:visible')).toContainText('457 × 546');

  await choose(brands, 'Article');
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('SKU13039');
  await expect(page.locator('#lib .lib-accordion[open]')).toHaveCount(0);
  await page.locator('#lib .lib-accordion:not([hidden]) > summary').click();
  const desk = page.locator('#lib .item:visible');
  await expect(desk).toHaveCount(1);
  await expect(desk).toContainText('Culla');
  await expect(desk).toContainText('1397 × 508');
  await expect(desk).toContainText('762 mm');
});
