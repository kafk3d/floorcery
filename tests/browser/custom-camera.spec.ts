import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { Architecture, LegacyWall, Project, Room } from '../../src/types/project.ts';

type PlanFixture = Project & {
  architecture: Architecture & { walls: LegacyWall[]; rooms: Room[] };
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const shift = (value: unknown, dx: number, dy: number, key = ''): unknown => {
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every(Number.isFinite)) return [value[0] + dx, value[1] + dy];
    if (value.length >= 4 && value.slice(0, 4).every(Number.isFinite))
      return [value[0] + dx, value[1] + dy, value[2] + dx, value[3] + dy, ...value.slice(4)];
    return value.map((entry) => shift(entry, dx, dy));
  }
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {};
    for (const [name, entry] of Object.entries(value)) {
      if (Number.isFinite(entry) && ['x', 'cx'].includes(name)) next[name] = entry + dx;
      else if (Number.isFinite(entry) && ['y', 'cy'].includes(name)) next[name] = entry + dy;
      else next[name] = shift(entry, dx, dy, name);
    }
    return next;
  }
  return value;
};

const template = (name: string): PlanFixture =>
  JSON.parse(readFileSync(new URL(`../../src/templates/${name}.json`, import.meta.url), 'utf8'))
    .project;
const farPlan = shift(template('one-bed-open-plan'), 24000, 16000) as PlanFixture;
const wideRoom = (base: Room, id: string, x0: number, x1: number): Room => ({
  ...base,
  id,
  poly: [
    [x0, 0],
    [x1, 0],
    [x1, 5200],
    [x0, 5200],
  ],
});
const widePlan: PlanFixture = (() => {
  const studio = template('studio-flat');
  const living = studio.rooms.living;
  const walls: LegacyWall[] = [
    [-125, -125, 25125, 0, 'e'],
    [-125, 5200, 25125, 5325, 'e'],
    [-125, 0, 0, 5200, 'e'],
    [25000, 0, 25125, 5200, 'e'],
    [12375, 0, 12625, 5200, 'n'],
  ];
  return {
    ...studio,
    rooms: { a: { ...living, name: 'Hall one' }, b: { ...living, name: 'Hall two' } },
    furniture: [],
    architecture: {
      ...studio.architecture,
      ceilingHeight: 2700,
      walls,
      wallSegments: undefined,
      angledWalls: [],
      doors: [],
      rooms: [
        wideRoom(studio.architecture.rooms[0], 'a', 0, 12500),
        wideRoom(studio.architecture.rooms[0], 'b', 12500, 25000),
      ],
    },
  };
})();

const cameraState = (page: Page) =>
  page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const render = await host.prepareRender({ camera: 'current' });
    return {
      visible: render.brief.furniture.length,
      position: render.brief.camera!.positionMm,
      roomId: render.request.roomId ?? null,
    };
  });

test('the 3D camera frames a plan far from the origin in every mode', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (project: PlanFixture) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.openProject(project);
    await host.setView('3d');
  }, farPlan);
  await expect(page.locator('#view3d canvas')).toBeVisible();

  await page.locator('#vIso').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);

  await page.locator('#vTop').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);

  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);
  const walk = await cameraState(page);
  expect(walk.position![0]).toBeGreaterThanOrEqual(24000);
  expect(walk.position![0]).toBeLessThanOrEqual(32100);
  expect(walk.position![1]).toBeGreaterThanOrEqual(14500);
  expect(walk.position![1]).toBeLessThanOrEqual(21600);

  await page.locator('#modes3d [data-mode="orbit"]').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});

test('walking starts in the focused room and resumes where the walker left off', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (project: PlanFixture) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.openProject(project);
    await host.setView('3d');
  }, farPlan);
  await expect(page.locator('#view3d canvas')).toBeVisible();

  await page.locator('#roomList button[data-room="living"]').click();
  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(async () => (await cameraState(page)).roomId).toBe('living');

  await page.evaluate(async () => {
    const scene = (await import('/src/services/sceneController.ts')).sceneController;
    scene!.walkTo(27800, 20000);
  });
  await expect.poll(async () => (await cameraState(page)).position).toEqual([27800, 20000]);

  await page.locator('#modes3d [data-mode="orbit"]').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);

  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(async () => (await cameraState(page)).position).toEqual([27800, 20000]);
});

const matrices = (page: Page) =>
  page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    return sceneController!.cameraMatrices();
  });

const settledMatrices = async (page: Page) => {
  let previous = await matrices(page);
  for (let attempt = 0; attempt < 25; attempt++) {
    await page.waitForTimeout(200);
    const next = await matrices(page);
    if (JSON.stringify(next) === JSON.stringify(previous)) return next;
    previous = next;
  }
  throw new Error('the 3D camera did not settle');
};

const apply = (m: number[], v: number[]): number[] =>
  [0, 1, 2, 3].map((i) => m[i] * v[0] + m[i + 4] * v[1] + m[i + 8] * v[2] + m[i + 12] * v[3]);

const projectToPane = (
  { view, projection }: { view: number[]; projection: number[] },
  [x, h, y]: number[],
) => {
  const eye = apply(view, [(x - 6000) / 1000, h / 1000, (y - 5300) / 1000, 1]);
  const clip = apply(projection, eye);
  return { x: clip[0] / clip[3], y: clip[1] / clip[3], inFront: clip[3] > 0 };
};

const outerCorners = (project: PlanFixture): number[][] => {
  const ceiling = project.architecture.ceilingHeight ?? 2800;
  const corners: number[][] = [];
  for (const [x0, y0, x1, y1] of project.architecture.walls)
    for (const x of [x0, x1])
      for (const y of [y0, y1]) for (const h of [0, ceiling]) corners.push([x, h, y]);
  return corners;
};

const expectCornersInPane = async (page: Page, project: PlanFixture, label: string) => {
  const camera = await settledMatrices(page);
  const outside = outerCorners(project)
    .map((corner) => ({ corner, ...projectToPane(camera, corner) }))
    .filter((p) => !p.inFront || Math.abs(p.x) > 1 || Math.abs(p.y) > 1);
  expect(outside, label).toEqual([]);
};

const openPlan = async (page: Page, project: PlanFixture) => {
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async (value: PlanFixture) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.openProject(value);
    await host.setView('3d');
  }, project);
  await expect(page.locator('#view3d canvas')).toBeVisible();
};

test('iso and top views keep every outer wall corner, at floor and ceiling height, in the pane', async ({
  page,
}) => {
  test.setTimeout(300000);
  const plans: Record<string, PlanFixture> = {
    'one-bed-open-plan': template('one-bed-open-plan'),
    'custom-far': farPlan,
    'wide-25m': widePlan,
  };
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 900, height: 1000 },
  ]) {
    await page.setViewportSize(viewport);
    for (const [name, project] of Object.entries(plans)) {
      await openPlan(page, project);
      await page.locator('#vIso').click();
      await expectCornersInPane(page, project, `${name} iso ${viewport.width}`);
      await page.locator('#vTop').click();
      await expectCornersInPane(page, project, `${name} top ${viewport.width}`);
    }
  }
});

test('walking starts in the room focused after the last walk, not an older one', async ({
  page,
}) => {
  await openPlan(page, farPlan);
  await page.locator('#roomList button[data-room="bedroom"]').click();
  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(async () => (await cameraState(page)).roomId).toBe('bedroom');

  await page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    sceneController!.walkTo(27800, 20000);
  });
  await expect.poll(async () => (await cameraState(page)).roomId).toBe('living');
  await page.locator('#modes3d [data-mode="orbit"]').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);

  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(async () => (await cameraState(page)).position).toEqual([27800, 20000]);
  expect((await cameraState(page)).roomId).toBe('living');
});

test('a walking spot does not carry over to another plan or level', async ({ page }) => {
  await openPlan(page, farPlan);
  await page.locator('#modes3d [data-mode="walk"]').click();
  await page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    sceneController!.walkTo(27800, 20000);
  });
  await page.locator('#modes3d [data-mode="orbit"]').click();
  await page.evaluate(async (project: Project) => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    host.openProject(project);
    await host.setView('3d');
  }, template('one-bed-open-plan'));
  await page.waitForTimeout(1200);
  await page.locator('#modes3d [data-mode="walk"]').click();
  await expect.poll(async () => (await cameraState(page)).visible).toBeGreaterThan(0);
  expect((await cameraState(page)).position).not.toEqual([27800, 20000]);

  await openPlan(page, template('two-storey-townhouse'));
  await page.locator('#modes3d [data-mode="walk"]').click();
  await page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    sceneController!.walkTo(4000, 4750);
  });
  await page.locator('#modes3d [data-mode="orbit"]').click();
  await page.locator('[data-level-step="up"]').click();
  await page.waitForTimeout(1200);
  await page.locator('#modes3d [data-mode="walk"]').click();
  expect((await cameraState(page)).position).not.toEqual([4000, 4750]);
});
