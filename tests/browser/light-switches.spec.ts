import { expect, test, type Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { SceneController } from '../../src/services/sceneController.ts';
import type { Polygon, Project } from '../../src/types/project.ts';

const wall = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  id,
  start: { x: x0, y: y0 },
  end: { x: x1, y: y1 },
  thickness: 100,
  height: 2500,
  type: 'partition',
});
const room = (id: string, name: string, x0: number, x1: number) => ({
  id,
  name,
  mat: 'tile600',
  at: [(x0 + x1) / 2, 2000],
  poly: [
    [x0, 50],
    [x1, 50],
    [x1, 3950],
    [x0, 3950],
  ] as Polygon,
});
const point = (id: string, type: string, cx: number, cy: number, rot: number, system: string) => ({
  id,
  type,
  name: id,
  cx,
  cy,
  rot,
  system,
  ...(type === 'switch'
    ? { w: 80, d: 30, h: 80, elev: 1010 }
    : { w: 300, d: 300, h: 100, elev: 2390 }),
});
const project = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  systems: [
    { id: 'living-lights', kind: 'circuit', name: 'Living room lights', label: 'C1' },
    { id: 'study-lights', kind: 'circuit', name: 'Study lights', label: 'C2' },
  ],
  furniture: [
    { id: 'door', type: 'door', name: 'Door', cx: 4000, cy: 3300, w: 830, d: 100, rot: 90 },
    point('living-lamp', 'ceilinglight', 3400, 2000, 0, 'living-lights'),
    point('living-switch', 'switch', 65, 1500, 270, 'living-lights'),
    point('study-lamp', 'ceilinglight', 6000, 2000, 0, 'study-lights'),
    point('study-switch', 'switch', 7935, 1500, 90, 'study-lights'),
  ],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [],
    angledWalls: [
      wall('north', 0, 0, 8000, 0),
      wall('east', 8000, 0, 8000, 4000),
      wall('south', 8000, 4000, 0, 4000),
      wall('west', 0, 4000, 0, 0),
      wall('middle', 4000, 0, 4000, 4000),
    ],
    windows: [],
    doors: [],
    slides: [],
    rooms: [room('living', 'Living room', 50, 3950), room('study', 'Study', 4050, 7950)],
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
const lit = (page: Page) =>
  scene(page, (s) => Object.fromEntries(s.lights().map(({ id, lit }) => [id, lit])), null);
const drawn = (page: Page): Promise<void> =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
const stand = async (page: Page, x: number, toward: { x: number; y: number; height: number }) => {
  await scene(page, (s, a) => void s.walkTo(a.x, 1500, a.toward), { x, toward });
  await drawn(page);
};
const centre = async (page: Page): Promise<[number, number]> => {
  const box = (await page.locator('#stage canvas').first().boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const aboveAim = { x: -90, y: -90, width: 180, height: 60 },
  besideAim = { x: 12, y: -20, width: 10, height: 8 };
const brightness = async (page: Page, area = aboveAim): Promise<number> => {
  const [x, y] = await centre(page),
    image = await page.screenshot({ clip: { ...area, x: x + area.x, y: y + area.y } });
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
const open3d = async (page: Page, plan: unknown): Promise<void> => {
  await page.evaluate(async (plan) => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(plan as unknown as Project);
    editor.setView('3d');
  }, plan);
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  await patient.poll(() => scene(page, (s) => s.animating(), null)).toBe(false);
};
const unswitched = { ...project, systems: [], furniture: project.furniture.slice(0, 1) };
const walkAtNight = async (
  page: Page,
  plan: unknown = project,
  opened?: unknown,
): Promise<void> => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  if (opened) await open3d(page, opened);
  await open3d(page, plan);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#toggles3d [data-t="night"]')!.click();
    document.querySelector<HTMLElement>('#modes3d [data-mode="walk"]')!.click();
  });
  await patient.poll(() => scene(page, (s) => s.walking(), null)).toBe(true);
  await page.locator('#walkOverlay').click();
  await expect(page.locator('#walkOverlay')).toBeHidden();
};
const studySwitch = { x: 7935, y: 1500, height: 1050 };
const saved = (page: Page) =>
  page.evaluate(async () => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return JSON.stringify(editor.getProject());
  });

test('a switch turns the lights of its circuit on and off while walking', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    if (!error.message.includes('pointer lock')) errors.push(error.message);
  });
  await walkAtNight(page);
  await expect(page.locator('#hint3d')).toContainText('a light or its switch');
  const before = await saved(page);
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': true });

  await stand(page, 7000, studySwitch);
  const bright = await brightness(page);
  await page.keyboard.press('KeyE');
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': false });
  await patient.poll(() => brightness(page)).toBeLessThan(bright * 0.6);

  await page.mouse.click(...(await centre(page)));
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': true });
  await patient.poll(() => brightness(page)).toBeGreaterThan(bright * 0.9);

  await stand(page, 6000, { ...studySwitch, x: 7935, y: 2600 });
  await page.keyboard.press('KeyE');
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': true });

  expect(await saved(page)).toBe(before);
  await expect(page.locator('#undo')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('walls, closed doors and the wall above a door keep the light of the next room out', async ({
  page,
}) => {
  await walkAtNight(page, project, unswitched);
  const behindWall = { x: 4600, y: 1500, height: 0 },
    behindDoor = { x: 4500, y: 3950, height: 1000 },
    aboveDoor = { ...behindDoor, height: 2100 };
  await page.keyboard.press('Minus');
  await stand(page, 5600, behindWall);
  const bright = await brightness(page);
  await stand(page, 7000, studySwitch);
  await page.keyboard.press('KeyE');
  await stand(page, 5600, behindWall);
  await patient.poll(() => brightness(page)).toBeLessThan(bright * 0.35);

  const doorway = async (open: boolean): Promise<{ below: number; above: number }> => {
    await patient
      .poll(async () => {
        const [door] = await scene(page, (s) => s.walkDoors(), null);
        return Math.abs(door.leaves[0].amount - Number(open)) < 0.01;
      })
      .toBe(true);
    await stand(page, 5600, behindDoor);
    const below = await brightness(page);
    await stand(page, 5600, aboveDoor);
    return { below, above: await brightness(page) };
  };
  const open = await scene(page, (s) => s.walkDoors()[0].leaves[0].open, null),
    first = await doorway(open);
  await scene(page, (s) => void s.walkTo(4900, 3300, { x: 4000, y: 3300, height: 1000 }), null);
  await drawn(page);
  await page.keyboard.press('KeyE');
  const second = await doorway(!open);
  const [through, stopped] = open ? [first, second] : [second, first];
  expect(through.below).toBeGreaterThan(stopped.below * 1.5);
  expect(through.above).toBeLessThan(stopped.above * 1.1);
});

test('walking keys switch every light and set how dark it gets', async ({ page }) => {
  await walkAtNight(page);
  const all = (on: boolean) => ({ 'living-lights': on, 'study-lights': on });
  await stand(page, 7000, studySwitch);
  const bright = await brightness(page);
  await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyL');
  expect(await lit(page)).toEqual(all(true));
  await page.keyboard.press('Control+KeyL');
  expect(await lit(page)).toEqual(all(true));
  await page.keyboard.press('KeyL');
  expect(await lit(page)).toEqual(all(false));

  await patient.poll(() => brightness(page)).toBeLessThan(bright * 0.6);
  const dark = await brightness(page);
  await page.keyboard.press('+');
  await patient.poll(() => brightness(page)).toBeGreaterThan(dark * 1.2);
  await page.keyboard.press('-');
  await patient.poll(() => brightness(page)).toBeCloseTo(dark, 0);
  await page.keyboard.press('-');
  await patient.poll(() => brightness(page)).toBeLessThan(dark * 0.6);
  const darkest = await brightness(page);
  await page.keyboard.press('-');
  await drawn(page);
  expect(await brightness(page)).toBeCloseTo(darkest, 0);
});

test('a switch can be found in a dark room but does not glow', async ({ page }) => {
  await walkAtNight(page);
  await stand(page, 7000, studySwitch);
  const bright = await brightness(page),
    againstWall = async () => (await brightness(page, besideAim)) / (await brightness(page));
  await page.keyboard.press('KeyE');
  await patient.poll(() => brightness(page)).toBeLessThan(bright * 0.6);
  expect(await againstWall()).toBeGreaterThan(1.1);
  expect(await againstWall()).toBeLessThan(1.6);

  await scene(
    page,
    (s) =>
      s.setSunStudy({
        active: true,
        date: '2026-06-21',
        minutes: 780,
        site: { latitude: 48, longitude: 2, timeZone: 'Europe/Paris' },
      }),
    null,
  );
  await drawn(page);
  expect(await againstWall()).toBeLessThan(1.6);
});

test('side by side switches and a door handle next to a switch stay distinct', async ({ page }) => {
  const plate = (id: string, y: number, w: number, system: string) => ({
    ...point(id, 'switch', 7935, y, 90, system),
    w,
  });
  await walkAtNight(page, {
    ...project,
    furniture: [
      ...project.furniture.filter(({ id }) => id !== 'study-switch'),
      { ...plate('double', 1500, 150, 'study-lights'), gangs: 2 },
      plate('single', 1616, 80, 'living-lights'),
      { ...plate('unwired', 1700, 80, 'study-lights'), system: undefined },
      { ...point('by-door', 'switch', 4065, 3800, 270, 'study-lights') },
    ],
  });
  const press = async (x: number, from: number, to: { x: number; y: number; height: number }) => {
    await scene(page, (s, a) => void s.walkTo(a.x, a.from, a.to), { x, from, to });
    await drawn(page);
    await page.keyboard.press('KeyE');
    const door = await scene(page, (s) => s.walkDoors()[0].leaves[0].open, null);
    return { ...(await lit(page)), door };
  };
  const beside = (y: number) => press(7000, 1560, { x: 7920, y, height: 1050 });
  const start = { 'living-lights': true, 'study-lights': true, door: false };
  expect(await beside(1568)).toEqual({ ...start, 'study-lights': false });
  expect(await beside(1584)).toEqual({ ...start, 'study-lights': false, 'living-lights': false });
  expect(await beside(1500)).toEqual({ ...start, 'living-lights': false });
  expect(await beside(1650)).toEqual(start);
  expect(await beside(1690)).toEqual(start);

  const near = (x: number, y: number) => press(4900, 3300, { x, y, height: 1050 });
  expect(await near(4016, 3695)).toEqual({ ...start, door: true });
  await patient
    .poll(() => scene(page, (s) => s.walkDoors()[0].leaves[0].amount > 0.99, null))
    .toBe(true);
  expect(await near(4080, 3790)).toEqual({ ...start, door: true, 'study-lights': false });
});

test('a click works the aimed switch while the mouse is captured', async ({ page }) => {
  await page.addInitScript(() => {
    let captured: Element | null = null;
    Object.defineProperty(document, 'pointerLockElement', { get: () => captured });
    Element.prototype.requestPointerLock = async function () {
      captured = this;
      document.dispatchEvent(new Event('pointerlockchange'));
    };
  });
  await walkAtNight(page);
  await expect(page.locator('#joy')).toBeHidden();
  await expect(page.locator('#hint3d')).toContainText('click a light or its switch');
  await expect(page.locator('#hint3d')).toContainText('L switches all lights');
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': true });
  await stand(page, 7000, studySwitch);
  await page.mouse.click(...(await centre(page)));
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': false });
  await page.mouse.click(...(await centre(page)), { button: 'right' });
  expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': false });
  await stand(page, 1000, { x: 65, y: 1500, height: 1050 });
  await page.mouse.click(...(await centre(page)));
  expect(await lit(page)).toEqual({ 'living-lights': false, 'study-lights': false });
});

test('lamps without a circuit are clicked on and off one by one', async ({ page }) => {
  const plan = {
    ...unswitched,
    furniture: [
      ...unswitched.furniture,
      { ...point('spot', 'ceilinglight', 3600, 1500, 0, ''), system: undefined },
      { id: 'bedside', type: 'nightstand', name: 'Bedside', cx: 7600, cy: 1500, w: 450, d: 400 },
    ],
    architecture: {
      ...project.architecture,
      walls: [[900, 2100, 1000, 3000]],
      doors: [{ rect: [3950, 200, 4050, 1000], h: [3950, 200], c: [0, 1], o: [-1, 0], len: 800 }],
    },
  };
  await walkAtNight(page, plan);
  await expect(page.locator('#hint3d')).toContainText('a light or its switch');
  const before = await saved(page),
    lights = (spot: boolean, study: boolean, bedside: boolean) => ({
      spot,
      'room:study': study,
      bedside,
    });
  expect(await lit(page)).toEqual(lights(true, true, true));

  await stand(page, 400, { x: 3600, y: 1500, height: 2440 });
  const bright = await brightness(page);
  await page.keyboard.press('KeyE');
  expect(await lit(page)).toEqual(lights(false, true, true));
  await patient.poll(() => brightness(page)).toBeLessThan(bright * 0.6);
  await page.mouse.click(...(await centre(page)));
  expect(await lit(page)).toEqual(lights(true, true, true));
  await patient.poll(() => brightness(page)).toBeGreaterThan(bright * 0.9);

  await scene(
    page,
    (s) => {
      s.walkTo(5000, 1500, { x: 6000, y: 2000, height: 2480 });
      document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
    },
    null,
  );
  expect(await lit(page)).toEqual(lights(true, false, true));

  await stand(page, 6400, { x: 7600, y: 1500, height: 0 });
  await page.keyboard.press('KeyE');
  expect(await lit(page)).toEqual(lights(true, false, true));
  await stand(page, 6400, { x: 7546, y: 1452, height: 800 });
  await page.keyboard.press('KeyE');
  expect(await lit(page)).toEqual(lights(true, false, false));

  await page.keyboard.press('KeyL');
  expect(await lit(page)).toEqual(lights(true, true, true));
  await page.keyboard.press('KeyL');
  expect(await lit(page)).toEqual(lights(false, false, false));
  expect(await saved(page)).toBe(before);
});

test('nothing looks lit in a room without light at sunset or at noon', async ({ page }) => {
  await walkAtNight(page, {
    ...unswitched,
    furniture: [
      { id: 'washer', type: 'washer', name: 'Washer', cx: 7600, cy: 1500, w: 600, d: 600, rot: 90 },
      { id: 'vanity', type: 'vanity', name: 'Vanity', cx: 6000, cy: 290, w: 800, d: 480 },
      { id: 'window', type: 'window', name: 'Window', cx: 2000, cy: 0, w: 1600, d: 100 },
    ],
  });
  await page.keyboard.press('KeyL');
  const spot = { x: -5, y: -4, width: 10, height: 8 },
    seen = async (x: number, toward: { x: number; y: number; height: number }) => {
      await stand(page, x, toward);
      return brightness(page, spot);
    };
  for (const [date, minutes] of [
    ['2026-12-27', 1035],
    ['2026-06-21', 780],
  ] as const) {
    await scene(
      page,
      (s, a) =>
        s.setSunStudy({
          active: true,
          ...a,
          site: { latitude: 48, longitude: 2, timeZone: 'Europe/Paris' },
        }),
      { date, minutes },
    );
    const wall = await seen(6000, { x: 7950, y: 2600, height: 1200 }),
      found = {
        ceiling: await seen(6000, { x: 7000, y: 2600, height: 2500 }),
        washer: await seen(6000, { x: 7300, y: 1240, height: 120 }),
        mirror: await seen(6000, { x: 6000, y: 80, height: 1500 }),
      };
    for (const [name, value] of Object.entries(found))
      expect(value, `${name} at ${minutes}`).toBeLessThan(wall * 1.6);
    if (minutes === 780)
      expect(await seen(1000, { x: 2000, y: 2600, height: 2500 })).toBeGreaterThan(
        found.ceiling * 1.5,
      );
  }
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('tapping a switch works its lights', async ({ page }) => {
    await walkAtNight(page);
    await expect(page.locator('#hint3d')).toContainText('tap a light or its switch');
    await stand(page, 7000, studySwitch);
    await page.touchscreen.tap(...(await centre(page)));
    expect(await lit(page)).toEqual({ 'living-lights': true, 'study-lights': false });
  });
});
