import { chromium, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { createServer } from 'vite';
import { walkIn, type WalkFrame } from '../tests/browser/walkFrames.ts';
import type { Furniture, Project } from '../src/types/project.ts';

type Timing = {
  median: number;
  p95: number;
  worst: number;
  script: number;
  draws: number;
  shadowDraws: number;
};
type Report = {
  machine: string;
  size: string;
  plan: string;
  shown: Record<string, number>;
  timings: Record<string, Timing>;
};

const args: Record<string, string> = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...value] = arg.replace(/^--/, '').split('=');
    return [key, value.join('=') || 'true'];
  }),
);
const size = args.size || '1600x1000',
  [width, height] = size.split('x').map(Number),
  source = args.plan || 'src/templates/three-bed-two-bath.json',
  file: { project?: Project } & Project = JSON.parse(readFileSync(source, 'utf8')),
  plan = file.project || file,
  rooms = plan.architecture!.rooms!.filter((room) => room.at && room.poly?.length),
  isLightPoint = ({ type }: Furniture): boolean => ['ceilinglight', 'sconce'].includes(type),
  unwired: Project = {
    ...plan,
    furniture: plan.furniture.filter((item) => !isLightPoint(item)),
  },
  wired: Project = plan.furniture.some(isLightPoint)
    ? plan
    : {
        ...plan,
        furniture: [
          ...plan.furniture,
          ...rooms.map(({ id, at }) => ({
            id: `light-${id}`,
            type: 'ceilinglight',
            name: `Light ${id}`,
            cx: at![0],
            cy: at![1],
            w: 300,
            d: 300,
            h: 100,
            rot: 0,
          })),
        ],
      };

const summary = (frames: WalkFrame[]): Timing => {
  const shown = frames.filter((frame) => frame.shown),
    at = (key: 'totalMs' | 'scriptMs' | 'draws' | 'shadowDraws', part: number): number => {
      const sorted = shown.map((frame) => frame[key]).toSorted((a, b) => a - b);
      return Math.round(sorted[Math.ceil(sorted.length * part) - 1] * 10) / 10;
    };
  return {
    median: at('totalMs', 0.5),
    p95: at('totalMs', 0.95),
    worst: at('totalMs', 1),
    script: at('scriptMs', 0.5),
    draws: at('draws', 0.5),
    shadowDraws: at('shadowDraws', 0.5),
  };
};

const lookAround = (page: Page, night: boolean): Promise<WalkFrame[]> =>
  page.evaluate(
    async ({ spots, night }) => {
      const scene = (await import('/src/services/sceneController.ts')).sceneController!,
        button = document.querySelector<HTMLElement>('#toggles3d [data-t="night"]')!,
        { step } = window.walkFrames,
        frames: WalkFrame[] = [];
      if (button.classList.contains('on') !== night) button.click();
      for (let i = 0; i < 10; i++) step(17);
      for (const [x, y] of spots)
        for (let turn = 0; turn < 6; turn++) {
          const angle = (turn * Math.PI) / 3 + 0.3;
          scene.walkTo(x, y, {
            x: x + Math.cos(angle) * 1000,
            y: y + Math.sin(angle) * 1000,
            height: 1500,
          });
          step(17);
          for (let i = 0; i < 3; i++) frames.push(step(17));
        }
      return frames;
    },
    { spots: rooms.map(({ at }) => at!), night },
  );

const openDoors = (page: Page): Promise<WalkFrame[]> =>
  page.evaluate(
    async (doors) => {
      const scene = (await import('/src/services/sceneController.ts')).sceneController!,
        { step } = window.walkFrames,
        frames: WalkFrame[] = [],
        state = () => JSON.stringify(scene.walkDoors().map(({ leaves }) => leaves[0]?.open));
      let opened = 0;
      for (const { cx, cy, rot = 0 } of doors)
        for (const side of [1000, -1000]) {
          if (opened === 3) return frames;
          const turn = (rot * Math.PI) / 180;
          scene.walkTo(cx - Math.sin(turn) * side, cy + Math.cos(turn) * side, {
            x: cx,
            y: cy,
            height: 1000,
          });
          for (let i = 0; i < 5; i++) step(17);
          const before = state();
          for (const type of ['keydown', 'keyup'])
            document.body.dispatchEvent(
              new KeyboardEvent(type, { code: 'KeyE', key: 'e', bubbles: true }),
            );
          if (state() === before) continue;
          for (let i = 0; i < 25; i++) frames.push(step(17));
          for (let i = 0; i < 60; i++) step(17);
          opened++;
          break;
        }
      return frames;
    },
    plan.furniture.filter(({ type }) => type.startsWith('door')),
  );

const switchLamps = (page: Page): Promise<WalkFrame[]> =>
  page.evaluate(async ([x, y]) => {
    const scene = (await import('/src/services/sceneController.ts')).sceneController!,
      { step } = window.walkFrames,
      frames: WalkFrame[] = [];
    scene.walkTo(x, y);
    for (let i = 0; i < 5; i++) step(17);
    for (let turn = 0; turn < 4; turn++) {
      for (const type of ['keydown', 'keyup'])
        document.body.dispatchEvent(
          new KeyboardEvent(type, { code: 'KeyL', key: 'l', bubbles: true }),
        );
      for (let i = 0; i < 6; i++) frames.push(step(17));
    }
    return frames;
  }, rooms[0].at!);

const buildShadersAnew = (page: Page): Promise<unknown> =>
  page.addInitScript((mark) => {
    const { prototype } = WebGL2RenderingContext,
      { shaderSource } = prototype;
    prototype.shaderSource = function (shader, source) {
      const painted = this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER,
        start = 'void main() {';
      shaderSource.call(
        this,
        shader,
        painted
          ? source.replace(start, `${start} if ( gl_FragCoord.x < -${mark}.0 ) return;`)
          : source,
      );
    };
  }, Date.now() % 1e7);

const framesPerSecond = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() => {
    const { step } = window.walkFrames,
      rates: Record<string, number> = {};
    for (const hertz of [60, 75, 120, 144]) {
      for (let i = 0; i < 4; i++) step(1000 / hertz);
      const frames = Array.from({ length: hertz * 2 }, () => step(1000 / hertz));
      rates[`${hertz} Hz screen`] = frames.filter(({ shown }) => shown).length / 2;
    }
    return rates;
  });

process.env.FLOORCERY_BRIDGE_CONFIG = '.floorcery/test-bridge.json';
const server = await createServer({
  logLevel: 'silent',
  server: { host: 'localhost', port: Number(args.port || 5287), strictPort: true },
});
await server.listen();
const timings: Record<string, Timing> = {};
let machine = '',
  shown: Record<string, number> = {};
try {
  for (const [label, project] of [
    ['no light point', unwired],
    ['light points', wired],
  ] as const) {
    const browser = await chromium.launch({
      args: [
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
      ],
    });
    try {
      const page = await browser.newPage({
        baseURL: `http://localhost:${server.config.server.port}`,
        viewport: { width, height },
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
      });
      await buildShadersAnew(page);
      await walkIn(page, project);
      machine ||= await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2')!,
          info = gl.getExtension('WEBGL_debug_renderer_info');
        return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      });
      timings[`Look around, day, ${label}`] = summary(await lookAround(page, false));
      timings[`Look around, night, ${label}`] = summary(await lookAround(page, true));
      timings[`Open doors, ${label}`] = summary(await openDoors(page));
      timings[`Switch lamps, ${label}`] = summary(await switchLamps(page));
      shown = await framesPerSecond(page);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}

const report: Report = { machine, size, plan: source, shown, timings },
  against: Report | null = args.against ? JSON.parse(readFileSync(args.against, 'utf8')) : null;
console.log(`${machine} | ${os.cpus()[0].model} | Node ${process.version} | window ${size} at 2x`);
if (/swiftshader|llvmpipe/i.test(machine))
  console.log('No graphics card: compare these timings with nothing but the same machine.');
if (against && (against.machine !== machine || against.size !== size || against.plan !== source))
  console.log('The saved report comes from another machine, window size or plan.');
console.table(
  Object.fromEntries(
    Object.entries(timings).map(([label, timing]) => {
      const before = against?.timings[label];
      return [
        label,
        before
          ? {
              'median before': before.median,
              'median now': timing.median,
              'worst before': before.worst,
              'worst now': timing.worst,
              'shadow draws before': before.shadowDraws,
              'shadow draws now': timing.shadowDraws,
            }
          : timing,
      ];
    }),
  ),
);
console.table({
  ...(against && { 'images per second before': against.shown }),
  'images per second': shown,
});
if (args.save) writeFileSync(args.save, `${JSON.stringify(report, null, 2)}\n`);
