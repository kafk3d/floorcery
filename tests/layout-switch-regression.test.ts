import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type {
  Furniture,
  LegacyDoor,
  LegacySlide,
  LegacyWall,
  Project,
  Rect,
  Room,
} from '../src/types/project.ts';

test('bedroom presets contain distinct architecture and furniture data', () => {
  const plans = ['1', '2', '3', '4'].map((number) => {
    const names: Record<string, string> = {
      1: 'OneBedroom',
      2: 'TwoBedroom',
      3: 'ThreeBedroom',
      4: 'FourBedroom',
    };
    const data = JSON.parse(
      readFileSync(new URL(`../src/layouts/${names[number]}.json`, import.meta.url), 'utf8'),
    );
    assert.equal(String(data.layoutType), number);
    const architecture = data.architecture ?? data.geometry ?? data;
    assert.ok(architecture.walls.length > 0);
    assert.ok(architecture.rooms.length > 0);
    return JSON.stringify([architecture.walls, architecture.rooms, data.furniture]);
  });
  assert.equal(new Set(plans).size, 4);
});

test('room selector switch explicitly restores architectural geometry before rendering', () => {
  const source = readFileSync(new URL('../src/editor/planEditor.ts', import.meta.url), 'utf8');
  const handler = source.slice(
    source.indexOf('function switchRoomLayout('),
    source.indexOf("$('#splitWall').onclick"),
  );
  assert.ok(handler.includes('restoreArchitecture(state.architecture)'));
  assert.ok(handler.includes('setPlanBounds(next)'));
  assert.ok(handler.includes('svgRenderer.invalidate()'));
  assert.ok(handler.includes('fitView()'));
  assert.ok(handler.includes('renderAll()'));
});

test('layout switching must snapshot reactive Proxy state before cloning', async () => {
  const { createProjectStore } = await import('../src/stores/projectStore.ts');
  const store = createProjectStore({
    layoutType: '3',
    furniture: [] as Furniture[],
    architecture: {
      walls: [[0, 0, 100, 20, 'n']] as LegacyWall[],
      windows: [] as Rect[],
      doors: [] as LegacyDoor[],
      slides: [] as LegacySlide[],
      rooms: [] as Room[],
    },
  } as Project);
  const state = store.getState();
  assert.throws(() => structuredClone(state), { name: 'DataCloneError' });
  assert.throws(() => structuredClone(state.architecture!.walls), { name: 'DataCloneError' });
  const snapshot = JSON.stringify(state);
  const previous = JSON.parse(snapshot);
  assert.equal(previous.layoutType, '3');
  const architecture = JSON.parse(JSON.stringify(state.architecture!));
  assert.deepEqual(structuredClone(architecture.walls), [[0, 0, 100, 20, 'n']]);
  store.replace({ ...previous, layoutType: '1' });
  assert.equal(store.getState().layoutType, '1');
});

test('layout change never directly structuredClone()s reactive state or architecture', () => {
  const source = readFileSync(new URL('../src/editor/planEditor.ts', import.meta.url), 'utf8');
  const switcher = source.slice(
    source.indexOf('function switchRoomLayout('),
    source.indexOf("$('#splitWall').onclick"),
  );
  assert.ok(/const previous(: \w+)? = JSON\.parse\(before\)/.test(switcher));
  assert.doesNotMatch(switcher, /structuredClone\(state\)/);
  const restoration = source.slice(
    source.indexOf('function restoreArchitecture('),
    source.indexOf('function syncArchitecture()'),
  );
  assert.ok(restoration.includes('JSON.parse(JSON.stringify(a))'));
  assert.ok(restoration.includes('normalizeArchitecture(architecture)'));
});
