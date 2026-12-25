import { expect, test } from '@playwright/test';
import type { Box3, Mesh } from 'three';
import { choose } from './selectMenu.ts';

test('size presets filter by footprint, place at their listed size, and fit in 3D', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await choose(page.getByRole('combobox', { name: 'Brand / source', exact: true }), 'generic');
  await page.getByRole('searchbox', { name: 'Search furniture' }).fill('450x170x950');
  await page.getByRole('button', { name: 'Fits within', exact: true }).click();
  await page.getByLabel('Max depth', { exact: false }).fill('210');
  const group = page
    .locator('#lib .lib-accordion:not([hidden])')
    .filter({ has: page.locator('summary').getByText('Storage', { exact: true }) });
  await expect(group.locator('.lib-accordion-count')).toHaveText('1');
  await expect(group).not.toHaveAttribute('open', '');
  await group.locator('summary').click();
  await group
    .getByRole('button', { name: 'Shoe Cabinet, 450 × 170 × 950 mm', exact: true })
    .click();
  const result = await page.evaluate(async () => {
    const { getEditorHost } = await import('/src/services/editorHost.ts');
    const { LIB } = await import('/src/data/catalog.ts');
    const { createFurniturePreviewModel } = await import('/src/scenes/threeScene.ts');
    const host = await getEditorHost();
    const placed = host
      .getProject()
      .furniture.find((item) => item.catalogItemId?.startsWith('floorcery:size:shoe-cabinet:'))!;
    const table = LIB.find((group) => group.cat === 'Size presets')!.items.find((item) =>
      item[5]!.id!.endsWith('dining-table:1000x700x750'),
    );
    const model = createFurniturePreviewModel(table!);
    model.updateMatrixWorld(true);
    let bounds: Box3 | undefined;
    model.traverse((node) => {
      if (!(node as Mesh).isMesh) return;
      (node as Mesh).geometry.computeBoundingBox();
      const box = (node as Mesh).geometry.boundingBox!.clone().applyMatrix4(node.matrixWorld);
      if (bounds) bounds.union(box);
      else bounds = box;
    });
    const scale = bounds!.getSize(bounds!.min.clone());
    await host.flush();
    return {
      id: placed.id,
      placed: [placed.w, placed.d, placed.h],
      model: [scale.x, scale.z, scale.y].map((value) => Math.round(value * 1000)),
    };
  });
  expect(result.placed).toEqual([450, 170, 950]);
  expect(result.model).toEqual([1000, 700, 750]);
  await page.reload();
  await expect(page.locator(`#gFurn [data-fid="${result.id}"]`)).toBeVisible();
});
