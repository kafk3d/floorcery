import { expect, test } from '@playwright/test';
import type { Polygon } from '../../src/types/project.ts';
import { walkIn } from './walkFrames.ts';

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
  ] as Polygon,
});
const plan = {
  layoutType: 'empty',
  archVersion: 2,
  demolished: [],
  measures: [],
  rooms: {},
  furniture: [
    { id: 'door', type: 'door', name: 'Door', cx: 4000, cy: 2000, w: 830, d: 100, rot: 90 },
    { id: 'lamp', type: 'floorlamp', name: 'Lamp', cx: 600, cy: 600, w: 400, d: 400, rot: 0 },
    { id: 'table', type: 'table', name: 'Table', cx: 6000, cy: 2000, w: 1400, d: 800, rot: 0 },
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
    rooms: [room('living', 50, 3950), room('dining', 4050, 7950)],
  },
};

const compileInBackground = (): void => {
  const { prototype } = WebGL2RenderingContext,
    { getExtension, getProgramParameter } = prototype,
    done = 0x91b1;
  Object.assign(prototype, {
    getExtension(this: WebGL2RenderingContext, name: string): unknown {
      return name === 'KHR_parallel_shader_compile'
        ? { COMPLETION_STATUS_KHR: done }
        : Reflect.apply(getExtension, this, [name]);
    },
    getProgramParameter(this: WebGL2RenderingContext, program: WebGLProgram, name: number) {
      return name === done || getProgramParameter.call(this, program, name);
    },
  });
};

test('walk mode keeps its frame rate, shadow and shader budget', async ({ page }) => {
  await page.addInitScript(compileInBackground);
  await walkIn(page, plan);
  const seen = await page.evaluate(async () => {
    const scene = (await import('/src/services/sceneController.ts')).sceneController!,
      { step, lampDraws } = window.walkFrames,
      frames = (count: number) => Array.from({ length: count }, () => step(1000 / 60)),
      press = (code: string, key: string) => {
        for (const type of ['keydown', 'keyup'])
          document.body.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true }));
      },
      open = () => scene.walkDoors()[0].leaves[0].open,
      sum = (list: ReturnType<typeof step>[], key: 'shadowDraws' | 'programs') =>
        list.reduce((total, frame) => total + frame[key], 0);
    let prepared = 0;
    for (let tries = 0; tries < 100 && (!prepared || prepared !== lampDraws()); tries++) {
      prepared = lampDraws();
      step(1000 / 60);
      await new Promise((done) => setTimeout(done, 5));
    }
    scene.walkTo(3000, 2000, { x: 4000, y: 2000, height: 1000 });
    frames(6);
    const still = frames(30),
      before = open();
    press('KeyE', 'e');
    const door = frames(6),
      moved = open() !== before;
    frames(60);
    press('KeyL', 'l');
    const unlit = lampDraws(),
      lamp = frames(6);
    return {
      prepared,
      unlitDraws: unlit - prepared,
      litDraws: lampDraws() - unlit,
      shown: still.filter(({ shown }) => shown).length,
      stillShadows: sum(still, 'shadowDraws'),
      moved,
      doorShadows: sum(door, 'shadowDraws'),
      lampLit: scene.lights().every(({ lit }) => lit),
      lampPrograms: sum(lamp, 'programs'),
    };
  });

  expect(seen.shown, 'frames shown out of 30 on a 60 Hz screen').toBe(30);

  expect(seen.stillShadows, 'shadow draws while nothing moves').toBe(0);

  expect(seen.moved).toBe(true);
  expect(seen.doorShadows, 'shadow draws while a door opens').toBeGreaterThan(0);

  expect(seen.lampLit).toBe(true);
  expect(seen.lampPrograms, 'shaders built by the first lamp').toBe(0);
  expect(seen.prepared, 'draws that prepare the lamp shaders').toBeGreaterThan(0);
  expect(seen.unlitDraws, 'draws with the lamp shaders while no lamp is used').toBe(0);
  expect(seen.litDraws, 'draws with the lamp shaders once a lamp is used').toBeGreaterThan(0);
});
