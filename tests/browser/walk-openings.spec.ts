import { expect, test, type Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { SceneController } from '../../src/services/sceneController.ts';
import type { Project } from '../../src/types/project.ts';

const wall = (id: string, x0: number, y0: number, x1: number, y1: number, type = 'exterior') => ({
  id,
  start: { x: x0, y: y0 },
  end: { x: x1, y: y1 },
  thickness: type === 'low' ? 100 : 300,
  height: type === 'low' ? 1100 : 2500,
  type,
});
const glazing = { d: 300, sillHeight: 0, windowHeight: 2150 };
const project = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [
    {
      id: 'bay',
      type: 'windowslide',
      name: 'Bay',
      cx: 2000,
      cy: 4000,
      w: 2400,
      rot: 180,
      ...glazing,
    },
    {
      id: 'high',
      type: 'window',
      name: 'High window',
      cx: 4800,
      cy: 4000,
      w: 1200,
      d: 300,
      rot: 0,
    },
    {
      id: 'french',
      type: 'window',
      name: 'French window',
      cx: 2000,
      cy: 0,
      w: 1400,
      rot: 0,
      sections: 2,
      ...glazing,
    },
    { id: 'slider', type: 'doorslide', name: 'Slider', cx: 4800, cy: 0, w: 900, d: 200, rot: 0 },
  ],
  architecture: {
    version: 2,
    ceilingHeight: 2500,
    walls: [[0, -100, 6000, 100, 'e']],
    angledWalls: [
      wall('south', 6000, 4000, 0, 4000),
      wall('west', 0, 4000, 0, 0),
      wall('east', 6000, 0, 6000, 4000),
      wall('rail', 0, 5500, 6000, 5500, 'low'),
    ],
    windows: [],
    doors: [],
    slides: [],
    rooms: [
      {
        id: 'living',
        name: 'Living room',
        poly: [
          [150, 100],
          [5850, 100],
          [5850, 3850],
          [150, 3850],
        ],
        mat: 'walnut',
        at: [3000, 2000],
      },
      {
        id: 'balcony',
        name: 'Balcony',
        poly: [
          [0, 4150],
          [6000, 4150],
          [6000, 5450],
          [0, 5450],
        ],
        mat: 'tile600',
        at: [3000, 4800],
      },
    ],
  },
};

const scene = <R, A>(page: Page, run: (scene: SceneController, arg: A) => R, arg: A): Promise<R> =>
  page.evaluate(
    async ({ source, arg }) => {
      const { sceneController } = await import('/src/services/sceneController.ts');
      return new Function('scene', 'arg', `return (${source})(scene, arg)`)(sceneController, arg);
    },
    { source: run.toString(), arg },
  );
const patient = expect.configure({ timeout: 15000 });
const stand = async (page: Page, x: number, y: number, toward: { x: number; y: number }) => {
  await scene(page, (s, a) => void s.walkTo(a.x, a.y, a.toward), { x, y, toward });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
};
const runTowards = async (page: Page, goal: number): Promise<number> => {
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  const reached = await scene(
    page,
    (s, goal) =>
      new Promise<number>((done) => {
        let last = s.walker().y,
          still = 0;
        const south = goal > last;
        const look = (): void => {
          const { y } = s.walker();
          still = Math.abs(y - last) < 1 ? still + 1 : 0;
          last = y;
          if (still > 3 || (south ? y > goal : y < goal)) done(y);
          else requestAnimationFrame(look);
        };
        look();
      }),
    goal,
  );
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  return reached;
};
const expectBetween = (value: number, low: number, high: number): void => {
  expect(value).toBeGreaterThan(low);
  expect(value).toBeLessThan(high);
};
const toggle = async (page: Page, id: string, open: boolean[]): Promise<void> => {
  await page.keyboard.press('KeyE');
  await patient
    .poll(async () => {
      const doors = await scene(page, (s) => s.walkDoors(), null);
      return doors.find((door) => door.id === id)!.leaves.map((leaf) => leaf.amount.toFixed(1));
    })
    .toEqual(open.map((value) => Number(value).toFixed(1)));
};

test('walk mode opens floor-level windows and doors, and walls stay solid beside them', async ({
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
  await page.evaluate(async (project) => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(project as unknown as Project);
    editor.setView('3d');
  }, project);
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  await expect.poll(() => scene(page, (s) => s.animating(), null)).toBe(false);
  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(() => scene(page, (s) => s.walking(), null)).toBe(true);
  await page.locator('#walkOverlay').click();
  await expect(page.locator('#walkOverlay')).toBeHidden();

  const doors = await scene(page, (s) => s.walkDoors().map((door) => door.id), null);
  expect(doors.sort()).toEqual(['bay', 'french', 'slider']);

  await stand(page, 1400, 3000, { x: 1400, y: 4000 });
  expectBetween(await runTowards(page, 4500), 3300, 3950);
  await stand(page, 1400, 3000, { x: 1400, y: 4000 });
  await toggle(page, 'bay', [false, true]);
  await page.screenshot({ path: 'test-results/walk-bay-open.png' });
  expectBetween(await runTowards(page, 5450), 4500, 5450);

  await stand(page, 2600, 3000, { x: 2600, y: 4000 });
  await toggle(page, 'bay', [true, false]);
  await page.screenshot({ path: 'test-results/walk-bay-other-side.png' });
  expect(await runTowards(page, 4500)).toBeGreaterThan(4500);
  await stand(page, 1400, 3000, { x: 1400, y: 4000 });
  expectBetween(await runTowards(page, 4500), 3300, 3950);
  await stand(page, 2600, 3000, { x: 2600, y: 4000 });
  await toggle(page, 'bay', [false, false]);

  await stand(page, 4800, 3000, { x: 4800, y: 4000 });
  await page.keyboard.press('KeyE');
  expectBetween(await runTowards(page, 4500), 3300, 3850);

  await stand(page, 2050, 1200, { x: 2100, y: 0 });
  await toggle(page, 'french', [true, true]);
  expect(await runTowards(page, -300)).toBeLessThan(-300);

  await stand(page, 3500, 900, { x: 3500, y: 0 });
  expectBetween(await runTowards(page, -300), 100, 700);

  await stand(page, 4900, 1000, { x: 4900, y: 0 });
  await toggle(page, 'slider', [true]);
  expect(await runTowards(page, -300)).toBeLessThan(-300);
  expect(errors).toEqual([]);
});
