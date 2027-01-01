import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { daylitRooms } from '../src/architecture/core/daylitRooms.ts';
import {
  castLamp,
  lampMap,
  lampRays,
  lampSlots,
  wallBlocker,
} from '../src/architecture/core/lampReach.ts';
import { lightCircuits, switchBeside } from '../src/furniture/models/lightCircuits.ts';
import {
  blockLamps,
  castLampShadows,
  lampAnchor,
  lampEnd,
  prepareLampShadows,
  warmLampShadows,
} from '../src/scenes/lampShadows.ts';
import type { Furniture, Polygon } from '../src/types/project.ts';

const room = (id: string, x: number): { id: string; poly: Polygon } => ({
  id,
  poly: [
    [x, 0],
    [x + 4000, 0],
    [x + 4000, 4000],
    [x, 4000],
  ],
});
const item = (id: string, type: string, cx: number, system?: string): Furniture => ({
  id,
  type,
  name: id,
  cx,
  cy: 2000,
  w: 80,
  d: 30,
  rot: 0,
  ...(system ? { system } : {}),
});
const rooms = [room('living', 0), room('study', 4100)];
const systems = [
  { id: 'c1', kind: 'circuit' },
  { id: 'c2', kind: 'circuit' },
  { id: 'w1', kind: 'water' },
] as const;

test('a circuit is switched only when it has a switch and a light point', () => {
  const furniture = [
    item('lamp-1', 'ceilinglight', 2000, 'c1'),
    item('switch-1', 'switch', 100, 'c1'),
    item('lamp-2', 'sconce', 6000, 'c2'),
  ];
  const found = lightCircuits({ rooms, furniture, systems });
  assert.deepEqual([...found.circuits], ['c1']);
  assert.deepEqual(
    [...found.lights],
    [
      ['lamp-1', { light: 'c1', share: 1 }],
      ['lamp-2', { light: 'lamp-2', share: 1 }],
    ],
  );
  assert.deepEqual([...found.rooms], ['living', 'study']);
  assert.equal(lightCircuits({ rooms, furniture, systems: [] }).circuits.size, 0);
  assert.equal(lightCircuits({ rooms, furniture }).circuits.size, 0);
});

test('only a room without any light point keeps its automatic lamp', () => {
  const furniture = [item('lamp-1', 'sconce', 3000), item('switch-1', 'switch', 6000, 'c1')],
    found = lightCircuits({ rooms, furniture, systems });
  assert.deepEqual([...found.rooms], ['living']);
  assert.deepEqual([...found.lights], [['lamp-1', { light: 'lamp-1', share: 1 }]]);
});

test('a light point outside every room shines at full strength', () => {
  const found = lightCircuits({ rooms, furniture: [item('porch', 'sconce', 9000)], systems });
  assert.deepEqual([...found.lights], [['porch', { light: 'porch', share: 1 }]]);
  assert.equal(found.rooms.size, 0);
});

test('many light points in one room share its light', () => {
  const spots = (count: number) =>
      Array.from({ length: count }, (_, i) => item(`spot-${i}`, 'ceilinglight', 500 + i * 400)),
    shares = (count: number) => [
      ...new Set(
        [...lightCircuits({ rooms, furniture: spots(count) }).lights.values()].map(
          ({ share }) => share,
        ),
      ),
    ];
  assert.deepEqual(shares(2), [1]);
  assert.deepEqual(shares(8), [0.5]);
});

test('daylight reaches a room through a window or a glass door to the outside', () => {
  const opening = (type: string, cx: number, cy: number, rot = 0, d = 100) => ({
      type,
      cx,
      cy,
      d,
      rot,
    }),
    lit = (options: Partial<Parameters<typeof daylitRooms>[0]>) => [
      ...daylitRooms({ rooms, ...options }),
    ];
  assert.deepEqual(lit({}), []);
  assert.deepEqual(lit({ openings: [[1000, -200, 2200, 0]] }), ['living']);
  assert.deepEqual(lit({ openings: [[8100, 1000, 8300, 2200]] }), ['study']);
  assert.deepEqual(lit({ furniture: [opening('window', 6000, 4100)] }), ['study']);
  assert.deepEqual(lit({ furniture: [opening('doorglass', 2000, -150)] }), ['living']);
  assert.deepEqual(lit({ furniture: [opening('door', 2000, -150)] }), []);
  const between = [opening('doorslide', 4050, 2000, 90)];
  assert.deepEqual(lit({ furniture: between }), []);
  assert.deepEqual(lit({ furniture: between, outdoor: (id) => id === 'study' }), ['living']);
});

test('daylight crosses a gap of up to 420 mm between a window and the room', () => {
  const lit = (cy: number) => [
    ...daylitRooms({ rooms, furniture: [{ type: 'window', cx: 2000, cy, d: 100, rot: 0 }] }),
  ];
  assert.deepEqual(lit(-450), ['living']);
  assert.deepEqual(lit(-480), []);
});

test('a switch on another level works the lights of this one', () => {
  const lamp = item('lamp-1', 'ceilinglight', 2000, 'c1'),
    away = item('switch-1', 'switch', 100, 'c1');
  assert.equal(lightCircuits({ rooms, furniture: [lamp], systems }).circuits.size, 0);
  const found = lightCircuits({ rooms, furniture: [lamp], homeFurniture: [lamp, away], systems });
  assert.deepEqual([...found.rooms], ['living']);
});

test('bare wall close to a switch plate counts as the nearest plate', () => {
  const plate = (id: string, cx: number, w: number, extra: Partial<Furniture> = {}) => ({
      ...item(id, 'switch', cx, 'c1'),
      w,
      h: 80,
      elev: 1010,
      ...extra,
    }),
    pair = [plate('wide', 1000, 150), plate('narrow', 1125, 80)],
    at = (x: number, height = 1050, furniture: Furniture[] = pair) =>
      switchBeside({ x, y: 2000, height }, furniture)?.id;
  assert.equal(at(1070), 'wide');
  assert.equal(at(1090), 'narrow');
  assert.equal(at(870), 'wide');
  assert.equal(at(860), undefined);
  assert.equal(at(1220), 'narrow');
  assert.equal(at(1230), undefined);
  assert.equal(at(1000, 1140), 'wide');
  assert.equal(at(1000, 1160), undefined);

  const stacked = [plate('low', 1000, 80), plate('high', 1000, 80, { elev: 1110 })];
  assert.equal(at(1000, 1095, stacked), 'low');
  assert.equal(at(1000, 1105, stacked), 'high');

  const turned = [plate('turned', 1000, 80, { rot: 90 })];
  assert.equal(switchBeside({ x: 1000, y: 2090, height: 1050 }, turned)?.id, 'turned');
  assert.equal(at(1090, 1050, turned), undefined);
  assert.equal(at(1000, 1050, [item('plain', 'switch', 1000)]), 'plain');
  assert.equal(at(1000, 1050, [item('socket', 'socket', 1000)]), undefined);
});

test('a switch plate placed at floor level is found there and not at the usual height', () => {
  const plate = { ...item('floor', 'switch', 1000), h: 80, elev: 0 },
    at = (height: number) => switchBeside({ x: 1000, y: 2000, height }, [plate])?.id;
  assert.equal(at(40), 'floor');
  assert.equal(at(1050), undefined);
});

const seen = (map: Float32Array, degrees: number): number[][] => {
  const ray = Math.floor((((degrees + 360) % 360) / 360) * lampRays);
  return Array.from({ length: lampSlots }, (_, slot) => {
    const at = (slot * lampRays + ray) * 4;
    return [...map.slice(at, at + 4)].map((value) =>
      Math.abs(value) > 90 ? Math.sign(value) * 99 : Math.round(value * 100) / 100,
    );
  }).filter(([enter]) => enter < 14);
};
const look = (map: Float32Array, degrees: number): number => seen(map, degrees)[0]?.[0] ?? 14;
const lamp = { x: 0, y: 2.4, z: 0 };

test('a wall stops a lamp and an opening lets it through', () => {
  const wall = [wallBlocker([2, -3, 2.1, -0.5, 0.1]), wallBlocker([2.05, 0.55, 2.05, 2.95, 0.1])],
    reach = castLamp(lamp, wall, lampMap());
  assert.equal(look(reach, 0), 14);
  assert.equal(look(reach, 180), 14);
  assert.ok(Math.abs(look(reach, -45) - 2 * Math.SQRT2) < 0.02);
  assert.ok(Math.abs(look(reach, 45) - 2 * Math.SQRT2) < 0.02);
  castLamp(lamp, [wallBlocker([2, -0.5, 2, 0.5, 0.04])], reach);
  assert.ok(Math.abs(look(reach, 0) - 1.98) < 0.01);
});

test('light passes under the wall above a door and over a low wall', () => {
  const across = (x: number) => wallBlocker([x, -1, x + 0.1, 1, 0.1]),
    lintel = { ...across(2), high: 2.1 },
    low = { ...across(4), low: 1 };
  assert.deepEqual(seen(castLamp(lamp, [low, lintel], lampMap()), 0), [
    [2, 2.1, -99, -0.3],
    [4, 4.1, -1.4, 99],
  ]);
  assert.deepEqual(seen(castLamp(lamp, [low, across(3), lintel], lampMap()), 0), [
    [2, 2.1, -99, -0.3],
    [3, 3.1, 99, -99],
    [4, 4.1, -1.4, 99],
  ]);
});

test('an opening that ends at height zero lets light through only below it', () => {
  const sunken = { ...wallBlocker([2, -1, 2.1, 1, 0.1]), high: 0 };
  assert.deepEqual(seen(castLamp(lamp, [sunken], lampMap()), 0), [[2, 2.1, -99, -2.4]]);
});

test('a lamp that looks through too many openings stops at the last one it can keep', () => {
  const doors = [1, 2, 3, 4, 5].map((x) => ({
      ...wallBlocker([x, -1, x + 0.1, 1, 0.1]),
      high: 2.1,
    })),
    expected = [
      [1, 1.1, -99, -0.3],
      [2, 2.1, -99, -0.3],
      [3, 3.1, -99, -0.3],
      [4, 4.1, 99, -99],
    ];
  assert.deepEqual(seen(castLamp(lamp, doors, lampMap()), 0), expected);
  assert.deepEqual(seen(castLamp(lamp, [...doors].reverse(), lampMap()), 0), expected);
});

test('the blocker of an angled wall keeps its square ends', () => {
  const { length, thickness, ux, uz } = wallBlocker([0, 0, 3, 4, 0.2]);
  assert.ok(Math.abs(length - 5.2) < 1e-9);
  assert.equal(thickness, 0.2);
  assert.ok(Math.abs(ux - 0.6) < 1e-9 && Math.abs(uz - 0.8) < 1e-9);
});

test('three.js still has the shader lines that lamps extend', () => {
  const [, afterLamp] = THREE.ShaderChunk.lights_fragment_begin.split(lampAnchor);
  assert.equal(THREE.ShaderChunk.lights_fragment_begin.split(lampAnchor).length, 2);
  assert.ok(afterLamp.split('#pragma unroll_loop_end')[0].includes(lampEnd));
  assert.ok(
    THREE.ShaderChunk.lights_pars_begin.includes('light.visible = ( light.color != vec3( 0.0 ) );'),
  );
});

test('a visible lamp still adds its direct light in the extended shader', () => {
  const material = new THREE.MeshStandardMaterial(),
    shader = {
      uniforms: {},
      fragmentShader: '#include <lights_fragment_begin>',
    } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as Parameters<typeof material.onBeforeCompile>[1]);
  const [, afterLamp] = shader.fragmentShader.split(lampAnchor),
    [body] = afterLamp.split('#pragma unroll_loop_end'),
    guard = body.indexOf('if ( directLight.visible ) {');
  assert.ok(guard >= 0);
  assert.ok(body.indexOf(lampEnd) > guard);
  assert.equal(body.split(lampEnd).length, 2);
});

const compiledUniforms = () => {
  const material = new THREE.MeshStandardMaterial(),
    shader = { uniforms: {}, fragmentShader: '' } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as Parameters<typeof material.onBeforeCompile>[1]);
  return shader.uniforms;
};

test('lamp light follows a lamp that moves and a wall that changes', () => {
  const scene = new THREE.Scene(),
    light = new THREE.PointLight(),
    wall = (x: number) => wallBlocker([x, -1, x + 0.1, 1, 0.1]),
    ahead = (): number => {
      scene.updateMatrixWorld();
      castLampShadows.call(scene);
      return look(compiledUniforms().lampReach.value.image.data, 0);
    };
  light.position.set(0, 2.4, 0);
  scene.add(light);
  blockLamps([wall(2)], []);
  assert.equal(ahead(), 2);
  light.position.x = 1;
  assert.equal(ahead(), 1);
  blockLamps([wall(4)], []);
  assert.equal(ahead(), 3);
  blockLamps(null, []);
  castLampShadows.call(scene);
});

test('an object with mixed materials gets lamp shaders prepared for those that need them', async () => {
  const scene = new THREE.Scene(),
    basic = new THREE.MeshBasicMaterial(),
    materials = [new THREE.MeshStandardMaterial(), basic],
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), materials);
  scene.add(mesh);
  blockLamps(null, []);
  castLampShadows.call(scene);
  let compiled = mesh.material;
  const renderer = {
    extensions: { has: () => true },
    properties: { get: (twin: object) => ({ currentProgram: twin }) },
    compileAsync: async () => {
      compiled = mesh.material;
    },
  } as unknown as Parameters<typeof prepareLampShadows>[0];
  await prepareLampShadows(renderer, scene, new THREE.PerspectiveCamera());
  assert.equal(compiled[0].customProgramCacheKey(), 'lamps');
  assert.ok(compiled[1] === basic);
  assert.ok(mesh.material === materials);
  assert.equal(mesh.frustumCulled, true);
});

test('each lamp shader that finished compiling is warmed in a draw of its own', async () => {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera();
  for (let i = 0; i < 2; i++)
    scene.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()));
  blockLamps(null, []);
  castLampShadows.call(scene);
  let compiled = false,
    draws = 0;
  const renderer = {
    extensions: { has: () => true },
    properties: { get: (twin: object) => ({ currentProgram: compiled ? twin : undefined }) },
    compileAsync: () =>
      Promise.resolve().then(() => {
        compiled = true;
      }),
    shadowMap: { autoUpdate: true },
    setScissorTest: () => {},
    setScissor: () => {},
    render: () => {
      draws++;
    },
  } as unknown as Parameters<typeof prepareLampShadows>[0];
  await prepareLampShadows(renderer, scene, camera);
  for (let i = 0; i < 3; i++) warmLampShadows(renderer, scene, camera);
  assert.equal(draws, 2);
});

test('a new number of lamps replaces the reach texture and frees the old one', () => {
  const scene = new THREE.Scene(),
    reachTexture = () => {
      castLampShadows.call(scene);
      return compiledUniforms().lampReach.value as THREE.DataTexture;
    };
  let freed = 0;
  blockLamps([], []);
  scene.add(new THREE.PointLight());
  const single = reachTexture();
  single.addEventListener('dispose', () => {
    freed++;
  });
  assert.equal(single.image.height, lampSlots);
  assert.ok(reachTexture() === single);
  assert.equal(freed, 0);
  scene.add(new THREE.PointLight());
  assert.equal(reachTexture().image.height, lampSlots * 2);
  assert.equal(freed, 1);
  blockLamps(null, []);
  castLampShadows.call(scene);
});
