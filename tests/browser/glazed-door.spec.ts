import { expect, test, type Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { SceneController } from '../../src/services/sceneController.ts';
import type { Project } from '../../src/types/project.ts';

const wall = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  id,
  start: { x: x0, y: y0 },
  end: { x: x1, y: y1 },
  thickness: 100,
  height: 2500,
  type: 'partition',
});
const room = (id: string, x0: number, x1: number) => ({
  id,
  name: id,
  mat: 'tile600',
  at: [(x0 + x1) / 2, 2000],
  poly: [
    [x0, 50],
    [x1, 50],
    [x1, 3950],
    [x0, 3950],
  ],
});
const door = (id: string, type: string, cy: number) => ({
  id,
  type,
  name: id,
  cx: 4000,
  cy,
  w: 830,
  d: 100,
  rot: 90,
  wallId: 'middle',
  startsClosed: true,
});
const lamp = (id: string, cx: number) => ({
  id,
  type: 'ceilinglight',
  name: id,
  cx,
  cy: 2000,
  w: 300,
  d: 300,
  h: 400,
  elev: 1700,
  rot: 0,
});
const project = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [
    door('glazed', 'doorglazed', 1000),
    door('plain', 'dooropen', 3000),
    lamp('living-lamp', 1000),
    lamp('study-lamp', 5000),
  ],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [
      [0, 5950, 1000, 6050, 'n'],
      [1830, 5950, 4000, 6050, 'n'],
    ],
    angledWalls: [
      wall('north', 0, 0, 8000, 0),
      wall('east', 8000, 0, 8000, 4000),
      wall('south', 8000, 4000, 0, 4000),
      wall('west', 0, 4000, 0, 0),
      wall('middle', 4000, 0, 4000, 4000),
    ],
    windows: [],
    doors: [
      {
        name: 'Kitchen',
        rect: [1000, 5950, 1830, 6050],
        h: [1000, 5950],
        c: [1, 0],
        o: [0, -1],
        len: 830,
      },
    ],
    slides: [],
    rooms: [room('living', 50, 3950), room('study', 4050, 7950)],
  },
};

const patient = expect.configure({ timeout: 15000 });
const scene = <R, A>(page: Page, run: (scene: SceneController, arg: A) => R, arg: A): Promise<R> =>
  page.evaluate(
    async ({ source, arg }) => {
      const { sceneController } = await import('/src/services/sceneController.ts');
      return new Function('scene', 'arg', `return (${source})(scene, arg)`)(sceneController, arg);
    },
    { source: run.toString(), arg },
  );
const drawn = (page: Page): Promise<void> =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
const stand = async (page: Page, x: number, y: number, toward: [number, number, number]) => {
  await scene(
    page,
    (s, { x, y, toward }) => void s.walkTo(x, y, { x: toward[0], y: toward[1], height: toward[2] }),
    { x, y, toward },
  );
  await drawn(page);
};
const brightness = async (page: Page): Promise<number> => {
  const box = (await page.locator('#stage canvas').first().boundingBox())!,
    clip = { x: box.x + box.width / 2 - 20, y: box.y + box.height / 2 + 12, width: 40, height: 20 },
    image = await page.screenshot({ clip });
  return page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
      return sum / (data.length / 4) / 3;
    },
    `data:image/png;base64,${image.toString('base64')}`,
  );
};
const editor = <R>(page: Page, run: (host: EditorHost, plan: Project) => R): Promise<R> =>
  page.evaluate(
    async ({ source, plan }) => {
      const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
      return new Function('host', 'plan', `return (${source})(host, plan)`)(host, plan);
    },
    { source: run.toString(), plan: project },
  ) as Promise<R>;

test('a door gets a glass pane that lets light through and still opens when aimed at', async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    if (!error.message.includes('pointer lock')) errors.push(error.message);
  });
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await editor(page, (host, plan) => void host.openProject(plan));

  await expect(page.locator('[data-fid="glazed"] [data-door-glass]')).toHaveAttribute(
    'height',
    '500',
  );
  await expect(page.locator('[data-fid="plain"] [data-door-glass]')).toHaveCount(0);
  const existing = page.locator('[data-door="0"]').first();
  for (const type of ['pointerdown', 'pointerup'])
    await existing.dispatchEvent(type, { pointerType: 'mouse', pointerId: 1, button: 0 });
  await expect(page.locator('polygon[data-door-glass]')).toHaveCount(0);
  await page.locator('#dGlazed').check({ force: true });
  await expect(page.locator('polygon[data-door-glass]')).toHaveCount(1);
  const width = page.locator('[data-door-glass-field="glassWidth"]');
  await expect(width).toHaveValue('500');
  await width.fill('1200');
  await width.press('Tab');
  await expect(width).toHaveValue('710');
  expect(
    await editor(page, (host) => {
      const { glazed, glassWidth } = host.getProject().architecture!.doors![0];
      return { glazed, glassWidth };
    }),
  ).toEqual({ glazed: true, glassWidth: 1200 });

  await editor(page, (host) => void host.setView('3d'));
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  await patient.poll(() => scene(page, (s) => s.animating(), null)).toBe(false);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#toggles3d [data-t="night"]')!.click();
    document.querySelector<HTMLElement>('#modes3d [data-mode="walk"]')!.click();
  });
  await patient.poll(() => scene(page, (s) => s.walking(), null)).toBe(true);
  await page.locator('#walkOverlay').click();
  await expect(page.locator('#walkOverlay')).toBeHidden();

  const lit = () =>
    scene(page, (s) => Object.fromEntries(s.lights().map(({ id, lit }) => [id, lit])), null);
  await stand(page, 1900, 2000, [1000, 2000, 1900]);
  await page.keyboard.press('KeyE');
  expect(await lit()).toEqual({ 'living-lamp': false, 'study-lamp': true });
  await page.keyboard.press('Minus');

  const floorBehind = async (y: number): Promise<number> => {
    await stand(page, 2300, y, [3300, y, 0]);
    return brightness(page);
  };
  const dark = await floorBehind(3600);
  await patient.poll(() => floorBehind(400)).toBeGreaterThan(dark * 1.5);

  await stand(page, 3400, 400, [5000, 2000, 1900]);
  await page.keyboard.press('KeyE');
  expect(await lit()).toEqual({ 'living-lamp': false, 'study-lamp': true });
  await patient
    .poll(() =>
      scene(page, (s) => s.walkDoors().find(({ id }) => id === 'glazed')!.leaves[0].amount, null),
    )
    .toBeGreaterThan(0.99);
  expect(errors).toEqual([]);
});
