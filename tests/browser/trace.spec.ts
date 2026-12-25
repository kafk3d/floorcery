import { expect, test } from '@playwright/test';
import { newPlan } from './plans.ts';
import type { Pair } from '../../src/types/project.ts';

function samplePdf() {
  const stream = '0.12 G 5 w 40 50 320 200 re S';
  return Buffer.from(
    `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Contents 4 0 R >> endobj
4 0 obj << /Length ${stream.length} >>
stream
${stream}
endstream
endobj
trailer << /Root 1 0 R /Size 5 >>
%%EOF
`,
  );
}

test('a calibrated reference previews selected walls and imports them as one undoable edit', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const data = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.replace({
      layoutType: 'empty',
      furniture: [],
      rooms: {},
      architecture: { version: 2, walls: [], rooms: [], windows: [], doors: [], slides: [] },
    });
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = 'white';
    context.fillRect(0, 0, 400, 300);
    context.strokeStyle = '#202020';
    context.lineWidth = 5;
    context.strokeRect(40, 50, 320, 200);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const walls = () =>
    page.evaluate(async () => {
      const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
      const { projectWalls } = await import('/src/editor/projectGeometry.ts');
      return projectWalls(host.getProject());
    });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Trace a floor plan' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trace a floor plan' });
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'sample-plan.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
  const detect = dialog.getByRole('button', { name: 'Detect walls' });
  await expect(detect).toBeDisabled();
  await dialog.getByRole('button', { name: 'Pick Two Points' }).click();
  const preview = dialog.locator('svg:has(> image)');
  const [a, b] = await preview.evaluate((svg: SVGSVGElement) => {
    const { x, y, width, height } = svg.viewBox.baseVal;
    return [0.1, 0.9].map((fraction) => {
      const point = new DOMPoint(x + width * fraction, y + height / 6).matrixTransform(
        svg.getScreenCTM()!,
      );
      return [point.x, point.y] as Pair;
    });
  });
  await page.mouse.click(...a);
  await page.mouse.click(...b);
  await dialog.getByRole('spinbutton', { name: 'Actual Distance (mm)' }).fill('6400');
  await dialog.getByRole('button', { name: 'Apply Scale' }).click();
  await detect.click();
  const candidates = dialog.getByRole('checkbox', { name: /Detected line/ });
  await expect(candidates).toHaveCount(4);
  expect(await walls()).toEqual([]);
  await candidates.first().focus();
  await candidates.first().press('Space');
  await expect(candidates.first()).toHaveAttribute('aria-checked', 'false');
  await dialog.getByRole('button', { name: 'Add walls (3)', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#planReference')).toBeVisible();
  const traced = await walls();
  expect(traced).toHaveLength(3);
  expect(traced.every((wall) => /^wall-[a-z]+/.test(wall.id))).toBe(true);
  expect(traced.some((wall) => Math.abs(Math.abs(wall.end.x - wall.start.x) - 6400) < 150)).toBe(
    true,
  );
  await page.locator('#undo').click();
  expect(await walls()).toEqual([]);
  await page.locator('#redo').click();
  expect(await walls()).toEqual(traced);
  await page.reload();
  await expect(page.locator('#planReference')).toBeVisible();
  expect(await walls()).toEqual(traced);
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Trace a floor plan' }).click();
  await dialog.getByRole('button', { name: 'Remove Underlay' }).click();
  await expect(dialog.getByRole('button', { name: /Underlay File/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('#planReference')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Trace a floor plan' }).click();
  await expect(dialog.getByRole('button', { name: /Underlay File/ })).toBeVisible();
  expect(await walls()).toEqual(traced);
});

test('a PDF reference can start a new plan on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await newPlan(page, 'trace');
  const dialog = page.getByRole('dialog', { name: 'Trace a floor plan' });
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'sample-plan.pdf',
    mimeType: 'application/pdf',
    buffer: samplePdf(),
  });
  await expect(dialog.getByText('PDF · 1', { exact: true })).toBeVisible();
  await expect(dialog.locator('svg > image')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Detect walls' })).toBeDisabled();
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
});
