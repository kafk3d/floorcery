import { expect, test } from '@playwright/test';
import type { Furniture, Polygon, Project } from '../../src/types/project.ts';

const wall = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  id,
  start: { x: x0, y: y0 },
  end: { x: x1, y: y1 },
  thickness: 100,
  height: 2500,
  type: 'partition',
});
const piece = (id: string, type: string, cx: number, cy: number, w: number, d: number) => ({
  id,
  type,
  name: id,
  cx,
  cy,
  w,
  d,
  rot: 0,
});
const plan = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [
    piece('stool', 'stool', 7400, 3400, 400, 400),
    piece('bed', 'bed', 1200, 1300, 1600, 2000),
    piece('table', 'table', 4000, 1400, 1400, 800),
    piece('chair', 'chair', 7000, 2600, 500, 500),
    piece('counter', 'counter', 4500, 3600, 2400, 600),
    piece('sink', 'ksink', 6800, 3600, 600, 500),
    piece('lamp', 'floorlamp', 600, 3400, 400, 400),
    piece('ceiling', 'ceilinglight', 2500, 2000, 300, 300),
    piece('sofa', 'sofa', 6600, 900, 2000, 900),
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
    ],
    windows: [],
    doors: [],
    slides: [],
    rooms: [
      {
        id: 'studio',
        name: 'studio',
        mat: 'tile600',
        at: [4000, 2000],
        poly: [
          [50, 50],
          [7950, 50],
          [7950, 3950],
          [50, 3950],
        ] as Polygon,
      },
    ],
  },
};

test('editing a piece of furniture rebuilds only what looks different', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
    const { prototype } = WebGL2RenderingContext,
      { bufferData } = prototype;
    window.gpuUploads = 0;
    Object.assign(prototype, {
      bufferData(this: WebGL2RenderingContext, ...args: unknown[]) {
        window.gpuUploads++;
        Reflect.apply(bufferData, this, args);
      },
    });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const seen = await page.evaluate(async (project) => {
    const { getEditorHost } = await import('/src/services/editorHost.ts');
    const editor = await getEditorHost();
    editor.openProject(project as unknown as Project);
    await editor.setView('3d');
    const { sceneController } = await import('/src/services/sceneController.ts');
    const scene = sceneController!;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const drawn = async () => {
      for (let i = 0; i < 3; i++) await frame();
    };
    while (scene.animating()) await frame();
    await drawn();
    const cost = async (run: () => void) => {
      const uploads = window.gpuUploads,
        builds = scene.furnitureBuilds();
      run();
      await drawn();
      return { uploads: window.gpuUploads - uploads, builds: scene.furnitureBuilds() - builds };
    };
    const edit = (changes: Record<string, Partial<Furniture>>, removed = '') =>
      cost(() => {
        const next = structuredClone(editor.getProject());
        next.furniture = next.furniture
          .filter(({ id }) => id !== removed)
          .map((item) => ({ ...item, ...changes[item.id] }));
        editor.replace(next);
      });
    const picture = async () => {
      const image = new Image();
      image.src = await scene.capture();
      await image.decode();
      const { width, height } = image,
        context = new OffscreenCanvas(width, height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, width, height).data;
    };
    const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
      a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
    const original = await picture();
    const bed = { cx: 1200, cy: 1300 };
    await edit({}, 'stool');
    const colour = await edit({ sofa: { color: '#7a3b2e' } }),
      resize = await edit({ sofa: { w: 1600 } }),
      chair = await edit({ chair: { cx: 4000, cy: 2050 } });
    await edit({ sink: { cx: 4500, cy: 3600 } });
    await edit({ bed: { cx: 2000, cy: 2400 } });
    await edit({ bed, table: { color: '#446655' } });
    const edited = await picture();
    const all = await cost(() =>
      window.dispatchEvent(new CustomEvent('floorplan:render-style-changed')),
    );
    return {
      colour,
      resize,
      chair,
      all,
      changed: difference(original, edited),
      gap: difference(edited, await picture()),
    };
  }, plan);

  expect(seen.all.uploads, 'uploads when everything is rebuilt').toBeGreaterThan(100);
  expect(seen.colour.uploads, 'uploads for a new colour').toBeLessThan(seen.all.uploads / 3);
  expect(seen.resize.uploads, 'uploads for a new size').toBeLessThan(seen.all.uploads / 3);
  expect(seen.colour.builds).toBe(1);
  expect(seen.resize.builds).toBe(1);
  expect(seen.chair.builds, 'the chair and the table it is pulled up to').toBe(2);
  expect(seen.all.builds).toBe(8);

  expect(seen.changed, 'the edits show').toBeGreaterThan(50);
  expect(seen.gap, 'largest gap with a full rebuild').toBeLessThanOrEqual(2);
});
