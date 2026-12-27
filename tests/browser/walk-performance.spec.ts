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

test('walk mode keeps its frame rate, shadow and shader budget', async ({ page }) => {
  await walkIn(page, plan);
  const seen = await page.evaluate(async () => {
    const scene = (await import('/src/services/sceneController.ts')).sceneController!,
      { step } = window.walkFrames,
      frames = (count: number) => Array.from({ length: count }, () => step(1000 / 60)),
      press = (code: string, key: string) => {
        for (const type of ['keydown', 'keyup'])
          document.body.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true }));
      },
      open = () => scene.walkDoors()[0].leaves[0].open,
      sum = (list: ReturnType<typeof step>[], key: 'shadowDraws' | 'programs') =>
        list.reduce((total, frame) => total + frame[key], 0);
    scene.walkTo(3000, 2000, { x: 4000, y: 2000, height: 1000 });
    frames(6);
    const still = frames(30),
      before = open();
    press('KeyE', 'e');
    const door = frames(6),
      moved = open() !== before;
    frames(60);
    press('KeyL', 'l');
    const lamp = frames(6);
    return {
      shown: still.filter(({ shown }) => shown).length,
      stillShadows: sum(still, 'shadowDraws'),
      moved,
      doorShadows: sum(door, 'shadowDraws'),
      lampLit: scene.lights().every(({ lit }) => lit),
      lampPrograms: sum(lamp, 'programs'),
    };
  });

  expect(seen.shown, 'frames shown out of 30 on a 60 Hz screen').toBeGreaterThanOrEqual(20);

  expect(seen.stillShadows, 'shadow draws while nothing moves').toBeLessThanOrEqual(1900);

  expect(seen.moved).toBe(true);
  expect(seen.doorShadows, 'shadow draws while a door opens').toBeGreaterThan(0);

  expect(seen.lampLit).toBe(true);
  expect(seen.lampPrograms, 'shaders built by the first lamp').toBeLessThanOrEqual(6);
});
