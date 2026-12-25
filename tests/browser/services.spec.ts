import { test, expect } from '@playwright/test';
import { choose } from './selectMenu.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

test('service points come from the library and print on their own schedule sheet', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('socket');
  await expect(page.locator('#lib .item:visible')).toHaveCount(4);
  await page.locator('#lib .item:visible').first().click();
  await expect(page.locator('#gFurn [data-type="socket"]')).toHaveCount(1);
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    const id = (type: string) => catalog.find((item) => item.type === type)!.id;
    await host.applyBatch({
      requestId: 'more-points',
      expectedRevision: host.getRevision(),
      operations: [
        { type: 'addFurniture', catalogId: id('switch'), cx: 3000, cy: 2500 },
        { type: 'addFurniture', catalogId: id('ceilinglight'), cx: 3000, cy: 3500 },
      ],
    });
  });
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  await choose(dialog.getByTestId('print-phase'), 'services');
  const sheet = dialog.locator('[data-print-sheet]');
  await expect(sheet.locator('.service-point')).toHaveCount(3);
  await expect(sheet).toContainText('Points schedule');
  await expect(sheet).toContainText('Ceiling light point');
  await expect(sheet).toContainText('Total points');
  expect(errors).toEqual([]);
});

test('agents mount a socket on a wall by corner distance and height, in 2D and 3D', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const socket = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    await host.applyBatch({
      requestId: 'wall-socket',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'setFloorPlan',
          preserveFurniture: false,
          floorPlan: {
            ceilingHeight: 2600,
            walls: [
              {
                id: 'n',
                start: { x: 0, y: 0 },
                end: { x: 4000, y: 0 },
                thickness: 200,
                height: 2600,
              },
              {
                id: 'e',
                start: { x: 4000, y: 0 },
                end: { x: 4000, y: 3000 },
                thickness: 200,
                height: 2600,
              },
              {
                id: 's',
                start: { x: 0, y: 3000 },
                end: { x: 4000, y: 3000 },
                thickness: 200,
                height: 2600,
              },
              {
                id: 'w',
                start: { x: 0, y: 0 },
                end: { x: 0, y: 3000 },
                thickness: 200,
                height: 2600,
              },
            ],
            rooms: [
              {
                id: 'room',
                name: 'Room',
                mat: 'wood',
                poly: [
                  [100, 100],
                  [3900, 100],
                  [3900, 2900],
                  [100, 2900],
                ],
              },
            ],
            openings: [],
          },
        },
        {
          type: 'addFurniture',
          catalogId: catalog.find((item) => item.name === 'Double Socket')!.id,
          id: 'wall-socket',
          wall: { id: 's', from: 'start', distance: 150, height: 600 },
          properties: { finish: 'anthracite' },
        },
      ],
    });
    return host.getProject().furniture.find((item) => item.id === 'wall-socket')!;
  });
  expect([socket.cx, socket.cy, socket.rot, socket.elev, socket.wallId]).toEqual([
    250,
    2880,
    180,
    560,
    's',
  ]);
  const symbol = page.locator('#gFurn [data-fid="wall-socket"]');
  await expect(symbol.locator('.svc[data-service="socket"]')).toHaveCount(1);
  await expect(symbol).toHaveAttribute('transform', 'translate(250 2880) rotate(180)');
  const wallFace = await symbol.evaluate<{ y: number; height: number }, void, SVGGElement>(
    (node) => {
      const { y, height } = node.querySelector<SVGGraphicsElement>('.svc')!.getBBox();
      return { y, height };
    },
  );
  expect(wallFace.y).toBeCloseTo(-20, 0);
  expect(wallFace.y + wallFace.height).toBeGreaterThan(200);
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.focus({ furnitureIds: ['wall-socket'] });
  });
  await expect(page.locator('#gSel .svc-height')).toHaveText('+600');
  const panel = page.locator('#panel');
  await expect(panel.locator('[data-furniture-property="mountingHeight"]')).toHaveValue('600');
  await expect(panel.locator('[data-service-wall="right"]')).toHaveValue('150');
  await expect(panel.locator('[data-service-wall="left"]')).toHaveValue('3650');
  await panel.locator('[data-furniture-property="mountingHeight"]').fill('1100');
  await panel.locator('[data-furniture-property="mountingHeight"]').press('Enter');
  await panel.locator('[data-service-wall="left"]').fill('1000');
  await panel.locator('[data-service-wall="left"]').press('Enter');
  const moved = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getProject().furniture.find((item) => item.id === 'wall-socket')!;
  });
  expect([moved.cx, moved.cy, moved.elev]).toEqual([2900, 2880, 1060]);
  await panel.locator('[data-furniture-property="socketLayout"]').selectOption('vertical');
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    await host.applyBatch({
      requestId: 'stacked-switch',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addFurniture',
          id: 'stacked-switch',
          catalogId: catalog.find((item) => item.type === 'switch')!.id,
          wall: { id: 's', room: 'room', from: 'end', distance: 1000, height: 1500 },
        },
      ],
    });
  });
  const stackBadge = symbol.locator('[data-service-stack]');
  await expect(stackBadge).toHaveText('×2');
  await stackBadge.click();
  const stack = panel.locator('[data-service-stack-list]');
  await expect(stack).toContainText('+1100 mm');
  await stack.getByRole('button', { name: /1500 mm/ }).click();
  await expect(panel.locator('[data-furniture-property="mountingHeight"]')).toHaveValue('1500');
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Print plan' });
  await choose(dialog.getByTestId('print-phase'), 'services');
  await expect(dialog.locator('[data-print-sheet]')).toContainText('· +1500');
  await page.keyboard.press('Escape');
  const models = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    await host.setView('3d');
    const { sceneController } = await import('/src/services/sceneController.ts');
    return sceneController!.serviceModels();
  });
  const model = models.find((item) => item.id === 'wall-socket')!;
  expect(model.type).toBe('socket');
  expect(model.service).toMatchObject({
    gangs: 2,
    finish: 'anthracite',
    standard: 'eu',
    socketLayout: 'vertical',
  });
  expect(model.meshes).toBeGreaterThan(10);
  expect((model.min[1] + model.max[1]) / 2).toBeCloseTo(1.1, 2);
  expect(model.max[1] - model.min[1]).toBeCloseTo(0.151, 2);
  expect(model.max[0] - model.min[0]).toBeCloseTo(0.08, 2);
  expect(errors).toEqual([]);
});

test('the contractor package downloads from the file menu and the studio', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const before = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getRevision();
  });
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: 'Contractor package', exact: true }).click();
  const section = page.getByTestId('contractor-package');
  await expect(section).toBeVisible();
  await expect(section).toContainText('exactly as you wrote them');
  const fromMenu = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download contractor package' }).click();
  const menuDownload = await fromMenu;
  expect(menuDownload.suggestedFilename()).toBe('contractor-package.zip');
  const bytes = await (await import('node:fs/promises')).readFile(await menuDownload.path());
  expect(bytes.subarray(0, 4).toString('hex')).toBe('504b0304');
  const text = bytes.toString('utf8');
  expect(text).toContain('quote-request.html');
  expect(text).toContain('drawings/01-proposed-plan.svg');
  expect(text).not.toContain('project.floorcery.json');
  await section.getByLabel('Include the editable project file').check();
  const fromStudio = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Download contractor package' }).click();
  const studioBytes = await (
    await import('node:fs/promises')
  ).readFile(await (await fromStudio).path());
  expect(studioBytes.toString('utf8')).toContain('project.floorcery.json');
  const after = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return host.getRevision();
  });
  expect(after).toBe(before);
  const drawings = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const { catalog } = await import('/src/services/catalogIndex.ts');
    await host.applyBatch({
      requestId: 'package-points',
      expectedRevision: host.getRevision(),
      operations: [
        { type: 'captureBaseline' },
        {
          type: 'addFurniture',
          catalogId: catalog.find((item) => item.type === 'waterpoint')!.id,
          cx: 3000,
          cy: 2500,
        },
      ],
    });
    const { contractorPackageFiles } = await import('/src/export/contractorDownload.ts');
    return (await contractorPackageFiles())
      .filter((file) => file.name.endsWith('.svg'))
      .map((file) => [
        file.name,
        new DOMParser()
          .parseFromString(file.content, 'image/svg+xml')
          .getElementsByTagName('parsererror').length,
      ]);
  });
  expect(drawings.map(([name]) => name)).toContain('drawings/04-electrical-and-plumbing-plan.svg');
  expect(drawings.filter(([, invalid]) => invalid)).toEqual([]);
  expect(errors).toEqual([]);
});

test('the studio panel stays on screen without sideways scrolling on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('floorcery:contractor-package')));
  const panel = page.locator('.studio-panel');
  await expect(page.getByTestId('contractor-package')).toBeVisible();
  for (const index of [0, 1, 2, 3]) {
    await panel.locator('.studio-tabs button').nth(index).click();
    const overflow = await panel.evaluate((element) => ({
      left: element.getBoundingClientRect().left,
      sideways: element.scrollWidth - element.clientWidth,
    }));
    expect(overflow.left).toBeGreaterThanOrEqual(0);
    expect(overflow.sideways).toBe(0);
  }
});
