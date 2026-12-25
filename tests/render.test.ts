import test from 'node:test';
import assert from 'node:assert/strict';
import { aabb } from '../src/editor/planMetrics.ts';
import { readFileSync } from 'node:fs';
import { frameRoom, pickView, rayDepth, roomInView } from '../src/render/renderCamera.ts';
import {
  buildRenderBrief,
  colorName,
  colorsDiffer,
  pickRenderRoom,
} from '../src/render/renderBrief.ts';
import { renderRequestSchema } from '../src/render/renderRequest.ts';
import { createRenderCapture } from '../src/services/renderCapture.ts';
import { createEditorApi } from '../src/editor/editorApi.ts';
import type { Pair, Polygon, Project } from '../src/types/project.ts';
import type { RoomShape } from '../src/render/renderCamera.ts';
import type { RenderShotOptions, SceneController } from '../src/services/sceneController.ts';
import type { CatalogItem } from '../src/types/catalog.ts';
import type { RenderRequest } from '../src/render/renderRequest.ts';

const template = (name: string): Project =>
  JSON.parse(readFileSync(new URL(`../src/templates/${name}.json`, import.meta.url), 'utf8'))
    .project;

const inside = ([x, y]: Pair, poly: Polygon): boolean => {
  let result = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) result = !result;
  }
  return result;
};

const room: RoomShape & { poly: Polygon } = {
  poly: [
    [0, 0],
    [4000, 0],
    [4000, 5000],
    [0, 5000],
  ],
};
const sofa = { id: 'sofa', type: 'sofa', cx: 2000, cy: 4400, w: 2200, d: 900, rot: 0, h: 850 };
const wardrobe = {
  id: 'wardrobe',
  type: 'wardrobe',
  cx: 3600,
  cy: 600,
  w: 600,
  d: 1200,
  rot: 0,
  h: 2200,
};

test('render requests have safe defaults and reject anything else', () => {
  assert.deepEqual(renderRequestSchema.parse({}), { camera: 'auto', angle: 0 });
  assert.throws(() => renderRequestSchema.parse({ roomId: '<script>' }));
  assert.throws(() => renderRequestSchema.parse({ angle: 99 }));
  assert.throws(() => renderRequestSchema.parse({ style: 'japandi' }));
  assert.throws(() => renderRequestSchema.parse({ prompt: 'anything' }));
});

test('auto framing places an eye-level camera inside the room and clear of tall furniture', () => {
  const views = frameRoom(room, [sofa, wardrobe]);
  assert.ok(views.length >= 2);
  for (const view of views) {
    assert.ok(inside(view.position, room.poly), JSON.stringify(view));
    assert.equal(view.eyeMm, 1350);
    assert.ok(view.vfovDeg > 40 && view.vfovDeg < 75);
    const [x, y] = view.position;
    assert.ok(Math.abs(x - wardrobe.cx) > 560 || Math.abs(y - wardrobe.cy) > 860);
  }
  assert.ok(views[0].score >= views.at(-1)!.score);
  assert.deepEqual(pickView(views, views.length), views[0]);
  assert.deepEqual(pickView(views, -1), views.at(-1));
  assert.equal(pickView([], 0), null);
});

test('auto framing looks across the room rather than into a nearby wall', () => {
  const [best] = frameRoom(room, [sofa]);
  const yaw = Math.atan2(best.target[1] - best.position[1], best.target[0] - best.position[0]);
  const depth = rayDepth({ x: best.position[0], y: best.position[1] }, yaw, [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 5000 },
    { x: 0, y: 5000 },
  ]);
  assert.ok(depth > 3500, `depth ${depth}`);
});

test('auto framing skips reflex corners of an L-shaped room', () => {
  const shape: RoomShape & { poly: Polygon } = {
    poly: [
      [0, 0],
      [6000, 0],
      [6000, 3000],
      [3000, 3000],
      [3000, 6000],
      [0, 6000],
    ],
  };
  const views = frameRoom(shape, []);
  assert.ok(views.length >= 3);
  for (const view of views) assert.ok(inside(view.position, shape.poly));
  assert.ok(
    views.every((view) => Math.hypot(view.position[0] - 3000, view.position[1] - 3000) > 400),
  );
});

test('degenerate rooms produce no views', () => {
  assert.deepEqual(frameRoom({ poly: [] }, []), []);
  assert.deepEqual(frameRoom(null, []), []);
});

test('colour names keep the hue of saturated and mid-tone colours', () => {
  const expected = [
    ['#ca896b', 'terracotta'],
    ['#b96546', 'rust'],
    ['#b4815e', 'tan brown'],
    ['#789688', 'sage green'],
    ['#92afa9', 'sage green'],
    ['#f59e0b', 'orange'],
    ['#006d77', 'dark teal'],
    ['#c9a227', 'mustard'],
    ['#ff0000', 'red'],
    ['#d4b8af', 'dusty pink'],
    ['#8b987b', 'olive green'],
    ['#bac8ca', 'misty blue-grey'],
    ['#c7bfb1', 'greige'],
    ['#e3d9c8', 'greige'],
    ['#505652', 'charcoal'],
    ['#303631', 'charcoal'],
    ['#7f7f7f', 'grey'],
    ['#c8c8c8', 'light grey'],
    ['#faf7f0', 'warm white'],
    ['#f4eee5', 'warm white'],
    ['#ffffff', 'white'],
    ['#e0e5e3', 'off-white'],
    ['#1d1d1f', 'black'],
    ['#755942', 'brown'],
    ['#465a4d', 'forest green'],
    ['#b5c1ac', 'sage green'],
    ['#75868b', 'slate blue-grey'],
    ['#f4f1eb', 'warm white'],
    ['#c4a18c', 'terracotta'],
  ];
  for (const [hex, name] of expected) assert.equal(colorName(hex), name, hex);
  assert.ok(expected.length >= 25);
});

test('every paint preset gets a paint name and keeps its family', () => {
  const presets: { id: string; color: string }[] = JSON.parse(
    readFileSync(new URL('../src/data/paintPresets.json', import.meta.url), 'utf8'),
  );
  const names = Object.fromEntries(presets.map((preset) => [preset.id, colorName(preset.color)]));
  assert.deepEqual(names, {
    chalk: 'warm white',
    linen: 'greige',
    stone: 'greige',
    clay: 'terracotta',
    sage: 'sage green',
    olive: 'olive green',
    forest: 'forest green',
    mist: 'misty blue-grey',
    slate: 'slate blue-grey',
    graphite: 'charcoal',
    charcoal: 'charcoal',
    blush: 'dusty pink',
  });
});

test('a plan colour and its sampled colour are compared by hue only when both are saturated', () => {
  assert.equal(colorsDiffer('#789688', '#ca896b'), true);
  assert.equal(colorsDiffer('#ca896b', '#c08a6a'), false);
  assert.equal(colorsDiffer('#f4eee5', '#789688'), false);
  assert.equal(colorsDiffer('#92afa9', '#f2f1ee'), true);
});

test('colour names read like paint names', () => {
  assert.equal(colorName('#f4eee5'), 'warm white');
  assert.equal(colorName('#ffffff'), 'white');
  assert.equal(colorName('#b5c1ac'), 'sage green');
  assert.equal(colorName('#465a4d'), 'forest green');
  assert.equal(colorName('#75868b'), 'slate blue-grey');
  assert.equal(colorName('#755942'), 'brown');
  assert.equal(colorName('#1d1d1f'), 'black');
  assert.equal(colorName('#e0e5e3'), 'off-white');
  assert.equal(colorName('nope'), '');
});

test('a room left out of the floor area is framed only when it is asked for', () => {
  const project = template('one-bed-open-plan');
  const living = project.architecture!.rooms!.find((room) => room.id === 'living')!;
  living.counted = false;
  assert.notEqual(pickRenderRoom(project, {})!.id, 'living');
  assert.equal(pickRenderRoom(project, { roomId: 'living' })!.id, 'living');
  assert.equal(pickRenderRoom(project, { selectedRoomId: 'living' })!.id, 'living');
});

test('furniture saved without a rotation keeps finite bounds', () => {
  assert.deepEqual(aabb({ w: 800, d: 600 }), { hw: 400, hh: 300 });
});

test('the brief describes the framed room, its finishes and only the visible furniture', () => {
  const project = template('one-bed-open-plan');
  const picked = pickRenderRoom(project, {});
  assert.equal(picked!.id, 'living');
  assert.equal(pickRenderRoom(project, { selectedRoomId: 'bedroom' })!.id, 'bedroom');
  assert.equal(
    pickRenderRoom(project, { roomId: 'bathroom', selectedRoomId: 'bedroom' })!.id,
    'bathroom',
  );
  const brief = buildRenderBrief(project, {
    roomId: 'bedroom',
    visibleIds: ['bed', 'wardrobe'],
    camera: { eyeMm: 1350, hfovDeg: 84 },
    materials: { oakwhite: { name: 'Whitewashed Oak', pattern: 'wood', sw: '#e7e1d5' } },
  });
  assert.equal(brief.room!.id, 'bedroom');
  assert.equal(brief.room!.ceilingMm, 2700);
  assert.match(brief.finishes.floor!, /^Whitewashed Oak planks/);
  assert.equal(brief.finishes.walls, 'warm white (#f4eee5)');
  assert.deepEqual(
    brief.furniture.map((item) => item.id),
    ['bed', 'wardrobe'],
  );
  assert.ok(brief.furniture.every((item) => !/^(door|window)/.test(item.type)));
});

test('custom view requests need a pose inside the allowed ranges', () => {
  const pose = { x: 2000, y: 2000, yawDeg: 90, eyeMm: 1400, hfovDeg: 70 };
  assert.equal(renderRequestSchema.parse({ camera: 'custom', view: pose }).view!.pitchDeg, 0);
  assert.ok(renderRequestSchema.shape.view);
  assert.throws(() => renderRequestSchema.parse({ camera: 'custom' }));
  assert.throws(() => renderRequestSchema.parse({ view: pose }));
  assert.throws(() => renderRequestSchema.parse({ camera: 'auto', view: pose }));
  assert.throws(() =>
    renderRequestSchema.parse({ camera: 'custom', view: { ...pose, pitchDeg: 45 } }),
  );
  assert.throws(() =>
    renderRequestSchema.parse({ camera: 'custom', view: { ...pose, eyeMm: 300 } }),
  );
  assert.throws(() =>
    renderRequestSchema.parse({ camera: 'custom', view: { ...pose, hfovDeg: 120 } }),
  );
  assert.throws(() => renderRequestSchema.parse({ camera: 'custom', view: { ...pose, extra: 1 } }));
});

test('a camera outside every room looks at the room in front of it', () => {
  const rooms: { id: string; poly: Polygon }[] = [
    {
      id: 'a',
      poly: [
        [0, 0],
        [4000, 0],
        [4000, 4000],
        [0, 4000],
      ],
    },
    {
      id: 'b',
      poly: [
        [6000, 0],
        [9000, 0],
        [9000, 4000],
        [6000, 4000],
      ],
    },
  ];
  assert.equal(roomInView(rooms, { x: 2000, y: 2000 }, 0)!.id, 'a');
  assert.equal(roomInView(rooms, { x: 5000, y: 2000 }, 0)!.id, 'b');
  assert.equal(roomInView(rooms, { x: 5000, y: 2000 }, 180)!.id, 'a');
  assert.equal(roomInView(rooms, { x: 7500, y: -1000 }, 90)!.id, 'b');
  assert.equal(roomInView(rooms, { x: 7500, y: -1000 }, 270), null);
  assert.equal(roomInView(rooms, { x: 5000, y: 2000 }, 90), null);
});

test('the brief lists visible furniture grouped, with colour, frame position and partial flags', () => {
  const chair = (id: string, cx: number) => ({
    id,
    type: 'chair',
    name: 'Dining Chair',
    cx,
    cy: 1500,
    w: 500,
    d: 500,
    h: 900,
    color: '#ca896b',
  });
  const project = {
    furniture: [
      chair('chair-1', 1000),
      chair('chair-2', 1800),
      chair('chair-3', 2600),
      chair('chair-4', 3400),
      {
        id: 'sofa',
        type: 'sofa',
        name: 'Sofa',
        cx: 2000,
        cy: 3500,
        w: 2000,
        d: 900,
        h: 850,
        color: '#789688',
      },
      { id: 'hidden', type: 'sofa', name: 'Sofa', cx: 2000, cy: 900, w: 2000, d: 900, h: 850 },
    ],
    rooms: { r: { name: 'Dining', use: 'living' } },
    architecture: {
      rooms: [
        {
          id: 'r',
          poly: [
            [0, 0],
            [6000, 0],
            [6000, 4000],
            [0, 4000],
          ],
        },
      ],
      wallSegments: [],
    },
  } as unknown as Project;
  const brief = buildRenderBrief(project, {
    roomId: 'r',
    camera: { positionMm: [500, 2000] },
    observed: [
      { id: 'chair-1', share: 0.02, bbox: [0.05, 0.4, 0.2, 0.9], partial: true },
      { id: 'chair-2', share: 0.02, bbox: [0.3, 0.4, 0.4, 0.9] },
      { id: 'chair-3', share: 0.02, bbox: [0.45, 0.4, 0.55, 0.9] },
      { id: 'chair-4', share: 0.02, bbox: [0.6, 0.4, 0.7, 0.9] },
      { id: 'sofa', share: 0.1, bbox: [0.7, 0.5, 1, 0.95], partial: true, sampledHex: '#ca896b' },
    ],
  });
  assert.deepEqual(brief.furniture.map((item) => item.label).sort(), ['4 Dining Chairs', 'Sofa']);
  const chairs = brief.furniture.find((item) => item.count === 4)!;
  assert.equal(chairs.count, 4);
  assert.deepEqual(chairs.ids, ['chair-1', 'chair-2', 'chair-3', 'chair-4']);
  assert.equal(chairs.partial, true);
  assert.equal(chairs.colorHex, '#ca896b');
  assert.equal(chairs.color, 'terracotta');
  assert.deepEqual(chairs.sizeMm, [500, 500, 900]);
  assert.match(chairs.position!, /^(left|centre|right) (foreground|middle|background)$/);
  assert.equal(chairs.text, '4 Dining Chairs, terracotta (#ca896b)');
  const sofa = brief.furniture.find((item) => item.name === 'Sofa')!;
  assert.equal(sofa.partial, true);
  assert.match(sofa.position!, /^right /);
  assert.ok(brief.furniture.every((item) => item.id !== 'hidden' && !item.ids?.includes('hidden')));
  assert.ok(brief.furniture.every((item) => !/\d\.\d+ m|\d m\b/.test(item.text)));
});

test('an object with no plan colour takes its colour from the sampled pixels', () => {
  const project = {
    furniture: [{ id: 'rug', type: 'rug', name: 'Rug', cx: 1000, cy: 1000, w: 2000, d: 1500 }],
    rooms: { r: { name: 'Room' } },
    architecture: {
      rooms: [
        {
          id: 'r',
          poly: [
            [0, 0],
            [4000, 0],
            [4000, 4000],
            [0, 4000],
          ],
        },
      ],
      wallSegments: [],
    },
  } as unknown as Project;
  const [rug] = buildRenderBrief(project, {
    roomId: 'r',
    observed: [
      { id: 'rug', share: 0.05, bbox: [0, 0.5, 0.5, 1], partial: false, sampledHex: '#ca896b' },
    ],
  }).furniture;
  assert.equal(rug.colorSource, 'sample');
  assert.equal(rug.color, 'terracotta');
  assert.equal(rug.colorHex, '#ca896b');
});

test('branded products are named by brand and series', () => {
  const project = {
    furniture: [
      {
        id: 'bed',
        type: 'bed',
        name: 'STORKLINTA bed frame',
        catalogItemId: 'floorcery:product:ikea-60615557',
        cx: 1000,
        cy: 1000,
        w: 1440,
        d: 1990,
        rot: 0,
        color: '#f2f0ea',
      },
    ],
    rooms: { r: { name: 'Bedroom', use: 'bedroom' } },
    architecture: {
      rooms: [
        {
          id: 'r',
          poly: [
            [0, 0],
            [3000, 0],
            [3000, 3000],
            [0, 3000],
          ],
        },
      ],
      wallSegments: [],
    },
  } as unknown as Project;
  const brief = buildRenderBrief(project, {
    roomId: 'r',
    catalog: [
      {
        id: 'floorcery:product:ikea-60615557',
        type: 'bed',
        product: { brand: 'IKEA', series: 'STORKLINTA', variant: 'white, Standard Double' },
      } as CatalogItem,
    ],
  });
  assert.equal(
    brief.furniture[0].text,
    'STORKLINTA bed frame (IKEA, white, Standard Double), white (#f2f0ea)',
  );
  assert.deepEqual(brief.furniture[0].sizeMm, [1440, 1990]);
});

function neutralMeasure(views: readonly unknown[]) {
  return views.map(() => ({
    classes: { wall: 0.3, floor: 0.2, ceiling: 0.1, glass: 0.05, other: 0, empty: 0 },
    objects: [
      {
        id: 'sofa',
        share: 0.15,
        bbox: [0.2, 0.3, 0.8, 0.9],
        partial: false,
        facing: 1,
        distance: 2,
      },
    ],
  }));
}

function captureFixture({
  active = false,
  project = template('one-bed-open-plan'),
}: { active?: boolean; project?: Project } = {}) {
  const shots: RenderShotOptions[] = [];
  const controller = {
    active: () => active,
    measureViews: async (views: readonly unknown[]) => neutralMeasure(views),
    renderShot: async (options: RenderShotOptions) => {
      shots.push(options);
      return {
        mode: options.view ? 'auto' : 'current',
        preview: 'data:image/jpeg;base64,cHJldmlldw==',
        reference: 'data:image/png;base64,cmVmZXJlbmNl',
        visibleIds: ['sofa'],
        camera: {
          positionMm: options.view ? options.view.position : [5000, 2500],
          eyeMm: options.view ? options.view.eyeMm : 1600,
          vfovDeg: 55,
          hfovDeg: 70,
        },
      };
    },
  } as unknown as SceneController;
  const prepare = createRenderCapture({
    getProject: () => project,
    scene: async () => controller,
  });
  return { prepare, shots };
}

test('render capture frames the chosen room and describes what the camera sees', async () => {
  const { prepare, shots } = captureFixture();
  const result = await prepare({ roomId: 'bedroom', angle: 1 });
  assert.equal(shots.length, 1);
  assert.ok(shots[0].view!.position);
  assert.deepEqual(shots[0].reference, { width: 512, height: 384 });
  assert.equal(result.request.roomId, 'bedroom');
  assert.equal(result.request.camera, 'auto');
  assert.equal(result.request.angle, 1 % result.angles);
  assert.ok(result.angles >= 1);
  assert.equal(result.reference.dataUrl, 'data:image/png;base64,cmVmZXJlbmNl');
  assert.equal(result.brief.room!.id, 'bedroom');
  assert.equal(result.brief.camera!.mode, 'auto');
  assert.equal('prompt' in result, false);
});

test('render capture falls back to auto framing when the 3D view is closed', async () => {
  const { prepare, shots } = captureFixture({ active: false });
  const result = await prepare({ camera: 'current' });
  assert.ok(shots[0].view);
  assert.equal(result.request.camera, 'auto');
  assert.equal(result.request.roomId, 'living');
});

test('render capture keeps the current 3D view and finds the room around the camera', async () => {
  const { prepare, shots } = captureFixture({ active: true });
  const result = await prepare({ camera: 'current' });
  assert.equal(shots[0].view, null);
  assert.equal(result.request.camera, 'current');
  assert.equal(result.angles, 0);
  assert.equal(result.brief.room?.id, 'living');
  assert.deepEqual(
    result.brief.furniture.map((item) => item.id),
    ['sofa'],
  );
});

test('render capture reports unknown rooms, inactive levels and empty plans', async () => {
  const { prepare } = captureFixture();
  await assert.rejects(prepare({ roomId: 'attic' }), { code: 'NOT_FOUND' });
  await assert.rejects(prepare({ levelId: 'level-9' }), { code: 'LEVEL_NOT_ACTIVE' });
  const empty = captureFixture({
    project: { furniture: [], rooms: {}, architecture: { rooms: [], wallSegments: [] } },
  });
  await assert.rejects(empty.prepare({}), { code: 'NO_ROOM' });
  await assert.rejects(prepare({ camera: 'sideways' }));
});

test('render capture waits for a 3D transition or drag to finish', async () => {
  let animating = true,
    busy = true,
    waits = 0;
  const prepare = createRenderCapture({
    getProject: () => template('studio-flat'),
    isBusy: () => busy,
    pause: async () => {
      waits++;
      if (waits === 2) busy = false;
      if (waits === 4) animating = false;
    },
    scene: async () =>
      ({
        active: () => false,
        animating: () => animating,
        measureViews: async (views: readonly unknown[]) => neutralMeasure(views),
        renderShot: async ({ view }: RenderShotOptions) => ({
          mode: 'auto',
          preview: 'data:image/jpeg;base64,AA==',
          reference: 'data:image/png;base64,AA==',
          visibleIds: [],
          camera: { positionMm: view!.position, eyeMm: 1350, vfovDeg: 55, hfovDeg: 70 },
        }),
      }) as unknown as SceneController,
  });
  const result = await prepare({});
  assert.equal(waits, 4);
  assert.equal(result.request.camera, 'auto');
  const stuck = createRenderCapture({
    getProject: () => template('studio-flat'),
    isBusy: () => true,
    settleMs: 300,
    pause: async () => {},
    scene: async () => ({}) as unknown as SceneController,
  });
  await assert.rejects(stuck({}), { code: 'BUSY' });
});

test('render captures run one at a time', async () => {
  const order: string[] = [];
  let release!: (value?: unknown) => void;
  const gate = new Promise((resolve) => (release = resolve));
  const prepare = createRenderCapture({
    getProject: () => template('studio-flat'),
    scene: async () =>
      ({
        active: () => false,
        measureViews: async (views: readonly unknown[]) => neutralMeasure(views),
        renderShot: async ({ view }: RenderShotOptions) => {
          order.push(`start:${view!.position}`);
          if (order.length === 1) await gate;
          order.push('end');
          return {
            mode: 'auto',
            preview: 'data:image/jpeg;base64,AA==',
            reference: 'data:image/png;base64,AA==',
            visibleIds: [],
            camera: { positionMm: view!.position, eyeMm: 1350, vfovDeg: 55, hfovDeg: 70 },
          };
        },
      }) as unknown as SceneController,
  });
  const first = prepare({ angle: 0 }),
    second = prepare({ angle: 1 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(order.length, 1);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(
    order.map((entry) => entry.split(':')[0]),
    ['start', 'end', 'start', 'end'],
  );
});

test('prepare_render returns the reference image with the brief', async () => {
  const base = {
    getState: () => ({ furniture: [], rooms: {}, architecture: { wallSegments: [] } }),
    getRevision: () => 3,
    getCatalog: () => [],
    materials: {},
    transact() {},
    undo() {},
  };
  const without = createEditorApi(base as never);
  await assert.rejects(without.prepare_render({}), { code: 'UNAVAILABLE' });
  const calls: unknown[] = [];
  const api = createEditorApi({
    ...base,
    prepareRender: async (input: RenderRequest) => {
      calls.push(input);
      return {
        request: { ...input, roomId: 'living' },
        angles: 3,
        reference: { width: 512, height: 384, dataUrl: 'data:image/png;base64,UE5H' },
        preview: { width: 1024, height: 768, dataUrl: 'data:image/jpeg;base64,SlBH' },
        brief: { version: 1 },
      };
    },
  } as never);
  const result = await api.prepare_render({ roomId: 'living' });
  assert.deepEqual(calls[0], { roomId: 'living', camera: 'auto', angle: 0 });
  assert.equal(result.mimeType, 'image/png');
  assert.equal(result.data, 'UE5H');
  assert.equal(result.revision, 3);
  assert.equal(result.angles, 3);
  assert.deepEqual(result.brief, { version: 1 });
  assert.equal('preview' in result, false);
  await assert.rejects(api.prepare_render({ style: 'modern' }));
});
