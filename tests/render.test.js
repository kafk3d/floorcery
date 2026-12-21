import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frameRoom, pickView, rayDepth } from '../src/render/renderCamera.js';
import { buildRenderBrief, colorName, pickRenderRoom } from '../src/render/renderBrief.js';
import { renderRequestSchema } from '../src/render/renderRequest.js';
import { createRenderCapture } from '../src/services/renderCapture.js';
import { createEditorApi } from '../src/editor/editorApi.js';

const template = (name) =>
  JSON.parse(readFileSync(new URL(`../src/templates/${name}.json`, import.meta.url))).project;

const inside = ([x, y], poly) => {
  let result = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) result = !result;
  }
  return result;
};

const room = {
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
  assert.ok(views[0].score >= views.at(-1).score);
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
  const shape = {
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

test('the brief describes the framed room, its finishes and only the visible furniture', () => {
  const project = template('one-bed-open-plan');
  const picked = pickRenderRoom(project, {});
  assert.equal(picked.id, 'living');
  assert.equal(pickRenderRoom(project, { selectedRoomId: 'bedroom' }).id, 'bedroom');
  assert.equal(
    pickRenderRoom(project, { roomId: 'bathroom', selectedRoomId: 'bedroom' }).id,
    'bathroom',
  );
  const brief = buildRenderBrief(project, {
    roomId: 'bedroom',
    visibleIds: ['bed', 'wardrobe'],
    camera: { eyeMm: 1350, hfovDeg: 84 },
    materials: { oakwhite: { name: 'Whitewashed Oak', pattern: 'wood', sw: '#e7e1d5' } },
  });
  assert.equal(brief.room.id, 'bedroom');
  assert.equal(brief.room.ceilingMm, 2700);
  assert.match(brief.finishes.floor, /^Whitewashed Oak planks/);
  assert.equal(brief.finishes.walls, 'warm white (#f4eee5)');
  assert.deepEqual(
    brief.furniture.map((item) => item.id),
    ['bed', 'wardrobe'],
  );
  assert.ok(brief.furniture.every((item) => !/^(door|window)/.test(item.type)));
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
  };
  const brief = buildRenderBrief(project, {
    roomId: 'r',
    catalog: [
      {
        id: 'floorcery:product:ikea-60615557',
        type: 'bed',
        product: { brand: 'IKEA', series: 'STORKLINTA', variant: 'white, Standard Double' },
      },
    ],
  });
  assert.equal(
    brief.furniture[0].text,
    'STORKLINTA bed frame (IKEA, white, Standard Double), 1.4 × 2 m',
  );
});

function captureFixture({ active = false, project = template('one-bed-open-plan') } = {}) {
  const shots = [];
  const controller = {
    active: () => active,
    renderShot: async (options) => {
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
  };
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
  assert.ok(shots[0].view.position);
  assert.deepEqual(shots[0].reference, { width: 512, height: 384 });
  assert.equal(result.request.roomId, 'bedroom');
  assert.equal(result.request.camera, 'auto');
  assert.equal(result.request.angle, 1 % result.angles);
  assert.ok(result.angles >= 1);
  assert.equal(result.reference.dataUrl, 'data:image/png;base64,cmVmZXJlbmNl');
  assert.equal(result.brief.room.id, 'bedroom');
  assert.equal(result.brief.camera.mode, 'auto');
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
    scene: async () => ({
      active: () => false,
      animating: () => animating,
      renderShot: async ({ view }) => ({
        mode: 'auto',
        preview: 'data:image/jpeg;base64,AA==',
        reference: 'data:image/png;base64,AA==',
        visibleIds: [],
        camera: { positionMm: view.position, eyeMm: 1350, vfovDeg: 55, hfovDeg: 70 },
      }),
    }),
  });
  const result = await prepare({});
  assert.equal(waits, 4);
  assert.equal(result.request.camera, 'auto');
  const stuck = createRenderCapture({
    getProject: () => template('studio-flat'),
    isBusy: () => true,
    settleMs: 300,
    pause: async () => {},
    scene: async () => ({}),
  });
  await assert.rejects(stuck({}), { code: 'BUSY' });
});

test('render captures run one at a time', async () => {
  const order = [];
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const prepare = createRenderCapture({
    getProject: () => template('studio-flat'),
    scene: async () => ({
      active: () => false,
      renderShot: async ({ view }) => {
        order.push(`start:${view.position}`);
        if (order.length === 1) await gate;
        order.push('end');
        return {
          mode: 'auto',
          preview: 'data:image/jpeg;base64,AA==',
          reference: 'data:image/png;base64,AA==',
          visibleIds: [],
          camera: { positionMm: view.position, eyeMm: 1350, vfovDeg: 55, hfovDeg: 70 },
        };
      },
    }),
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
  const without = createEditorApi(base);
  await assert.rejects(without.prepare_render({}), { code: 'UNAVAILABLE' });
  const calls = [];
  const api = createEditorApi({
    ...base,
    prepareRender: async (input) => {
      calls.push(input);
      return {
        request: { ...input, roomId: 'living' },
        angles: 3,
        reference: { width: 512, height: 384, dataUrl: 'data:image/png;base64,UE5H' },
        preview: { width: 1024, height: 768, dataUrl: 'data:image/jpeg;base64,SlBH' },
        brief: { version: 1 },
      };
    },
  });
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
