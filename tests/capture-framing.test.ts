import test from 'node:test';
import assert from 'node:assert/strict';
import { planViewFor } from '../src/scenes/cameraPoses.ts';

test('planViewFor fills the limiting dimension and centres the home', () => {
  const bounds = { minX: 1000, minY: -2000, maxX: 9000, maxY: 2000 };
  const width = 880,
    height = 924;
  const view = planViewFor(bounds, { width, height, fill: 0.9 });
  const spanX = 8000,
    spanY = 4000;
  assert.ok(Math.abs(view.s - (width * 0.9) / spanX) < 1e-12);
  assert.ok(Math.abs(view.x0 + width / (2 * view.s) - 5000) < 1e-9);
  assert.ok(Math.abs(view.y0 + height / (2 * view.s) - 0) < 1e-9);
  assert.ok(spanY * view.s <= height * 0.9 + 1e-9);
});

test('planViewFor fits a tall home by height and keeps it centred', () => {
  const view = planViewFor(
    { minX: 0, minY: 0, maxX: 6000, maxY: 16000 },
    { width: 880, height: 924, fill: 0.9 },
  );
  assert.ok(Math.abs(view.s - (924 * 0.9) / 16000) < 1e-12);
  assert.ok(Math.abs(view.x0 + 880 / (2 * view.s) - 3000) < 1e-9);
  assert.ok(Math.abs(view.y0 + 924 / (2 * view.s) - 8000) < 1e-9);
});

test('planViewFor copes with a single point', () => {
  const view = planViewFor({ minX: 5, minY: 5, maxX: 5, maxY: 5 }, { width: 400, height: 300 });
  assert.ok(Number.isFinite(view.s) && view.s > 0);
});

test('isoFrame centres an off-centre silhouette and fills about the requested share', async () => {
  const THREE = await import('three');
  const { isoFrame } = await import('../src/scenes/cameraPoses.ts');
  const cut = 1200;
  const rects = [
    [0, 0, 6000, 1500],
    [0, 1500, 1500, 16000],
  ];
  const points = rects.flatMap(([x0, y0, x1, y1]) =>
    [0, cut].flatMap((h) => [
      [x0, h, y0],
      [x1, h, y0],
      [x1, h, y1],
      [x0, h, y1],
    ]),
  );
  const aspect = 880 / 924;
  const frame = isoFrame(
    { minX: 0, minY: 0, maxX: 6000, maxY: 16000 },
    { aspect, fovDeg: 45, ceilingMm: cut, margin: 1 / 0.9, points },
  );
  const camera = new THREE.PerspectiveCamera(45, aspect, 1, 1e6);
  camera.position.set(frame.position.x / 1000, frame.position.h / 1000, frame.position.y / 1000);
  camera.lookAt(frame.target.x / 1000, frame.target.h / 1000, frame.target.y / 1000);
  camera.updateMatrixWorld();
  const projected = points.map(([x, h, y]) =>
    new THREE.Vector3(x / 1000, h / 1000, y / 1000).project(camera),
  );
  const xs = projected.map((p) => p.x),
    ys = projected.map((p) => p.y);
  const centreX = (Math.min(...xs) + Math.max(...xs)) / 2,
    centreY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const fill = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
  assert.ok(Math.abs(centreX) < 0.02, `horizontal centre ${centreX}`);
  assert.ok(Math.abs(centreY) < 0.02, `vertical centre ${centreY}`);
  assert.ok(fill > 0.87 && fill < 0.93, `fill ${fill}`);
});
