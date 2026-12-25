import test from 'node:test';
import assert from 'node:assert/strict';
import {
  windowSpec,
  windowInfill,
  interiorSign,
  sillBoardRects,
  subtractIntervals,
} from '../src/architecture/core/windowSpec.ts';
import type { LegacyWall } from '../src/types/project.ts';

test('window defaults match the previous hard-coded renderer values', () => {
  assert.deepEqual(windowSpec({ type: 'windowbuilt' }), {
    sill: 850,
    height: 1500,
    head: 2350,
    sections: 2,
    board: null,
  });
  assert.equal(windowSpec({ type: 'window' }).sections, 1);
  assert.equal(windowSpec({ type: 'windowcorner' }).sections, 3);
  assert.equal(windowSpec({ type: 'windowwide' }).sill, 50);
  assert.equal(windowSpec({ type: 'windowbay' }).sill, 480);
  assert.equal(windowSpec({ type: 'windowproject' }).head, 2350);
});

test('sill height, window height, sections and sill board are configurable', () => {
  const s = windowSpec({
    type: 'windowbuilt',
    sillHeight: 825,
    windowHeight: 1400,
    sections: 3,
    sillProjection: 150,
    sillThickness: 30,
    sillExtend: 80,
  });
  assert.equal(s.sill, 825);
  assert.equal(s.head, 2225);
  assert.equal(s.sections, 3);
  assert.deepEqual(s.board, { projection: 150, thickness: 30, extend: 80 });
});

test('invalid window values fall back to safe defaults', () => {
  const s = windowSpec({
    type: 'windowbuilt',
    sillHeight: 'x' as never,
    windowHeight: -5,
    sections: 0,
    sillProjection: -20,
  });
  assert.equal(s.sill, 850);
  assert.equal(s.height, 1500);
  assert.equal(s.sections, 2);
  assert.equal(s.board, null);
});

test('subtractIntervals returns uncovered parts', () => {
  assert.deepEqual(subtractIntervals(0, 100, []), [[0, 100]]);
  assert.deepEqual(subtractIntervals(0, 100, [[0, 100]]), []);
  assert.deepEqual(
    subtractIntervals(0, 100, [
      [20, 40],
      [60, 80],
    ]),
    [
      [0, 20],
      [40, 60],
      [80, 100],
    ],
  );
});

test('a window sitting in a gap between two exterior walls gets masonry infill', () => {
  const walls: LegacyWall[] = [
    [0, -400, 3620, 0, 'e'],
    [5000, -400, 5200, 0, 'e'],
  ];
  const info = windowInfill(
    { type: 'windowbuilt', cx: 4310, cy: -200, w: 1380, d: 400, rot: 0 },
    walls,
  );
  assert.equal(info!.horiz, true);
  assert.deepEqual(info!.cross, [-400, 0]);
  assert.deepEqual(info!.spans, [[3620, 5000]]);
});

test('vertical gap window and fully hosted window', () => {
  const walls: LegacyWall[] = [
    [-400, -400, 0, 1710, 'e'],
    [-400, 3980, 0, 5750, 'e'],
  ];
  const f = { type: 'windowbuilt', cx: -200, cy: 2845, w: 2270, d: 400, rot: 90 };
  const info = windowInfill(f, walls);
  assert.equal(info!.horiz, false);
  assert.deepEqual(info!.cross, [-400, 0]);
  assert.deepEqual(info!.spans, [[1710, 3980]]);
  const hosted = windowInfill(f, [[-400, -400, 0, 5750, 'e']], [[1710, 3980]]);
  assert.deepEqual(hosted!.spans, []);
});

test('a freestanding window does not create walls', () => {
  assert.equal(
    windowInfill({ type: 'window', cx: 2000, cy: 2000, w: 900, d: 200, rot: 0 }, [
      [0, -400, 1000, 0, 'e'],
    ]),
    null,
  );
  assert.equal(
    windowInfill({ type: 'windowbay', cx: 500, cy: -200, w: 900, d: 400, rot: 0 }, [
      [0, -400, 1000, 0, 'e'],
    ]),
    null,
  );
});

test('sill board is placed on the interior side', () => {
  const inside = (x: number, y: number): boolean => x > 0 && y > 0;
  const f = { type: 'windowbuilt', cx: -200, cy: 2845, w: 2270, d: 400, rot: 90 };
  const spec = windowSpec({ ...f, sillProjection: 60, sillExtend: 50 });
  const sign = interiorSign(f, inside, false, 200);
  assert.equal(sign, 1);
  const [reveal, front] = sillBoardRects(f, spec, { horiz: false, centre: -200, half: 200, sign });
  assert.deepEqual(reveal, [-200, 1710, 0, 3980]);
  assert.deepEqual(front, [0, 1660, 60, 4030]);
});

test('one adjacent jamb cannot extend a freestanding window into a new wall', () => {
  assert.equal(
    windowInfill({ type: 'windowbuilt', cx: 4310, cy: -200, w: 1380, d: 400, rot: 0 }, [
      [0, -400, 3620, 0, 'e'],
    ]),
    null,
  );
});

test('a thin window frame uses the actual neighboring wall thickness for gap infill', () => {
  const info = windowInfill({ type: 'windowbuilt', cx: 4310, cy: -200, w: 1380, d: 120, rot: 0 }, [
    [0, -400, 3620, 0, 'e'],
    [5000, -400, 5200, 0, 'e'],
  ]);
  assert.deepEqual(info!.cross, [-400, 0]);
  assert.deepEqual(info!.spans, [[3620, 5000]]);
});

test('angled windows do not generate axis-aligned infill', () => {
  assert.equal(
    windowInfill({ type: 'windowbuilt', cx: 500, cy: -200, w: 600, d: 200, rot: 45 }, [
      [0, -400, 2000, 0, 'e'],
    ]),
    null,
  );
});

test('ground-level sills omit zero-thickness boards and large window heights are bounded', () => {
  assert.equal(windowSpec({ sillHeight: 0, sillProjection: 200 }).board, null);
  assert.equal(windowSpec({ windowHeight: 1000000 }).height, 6000);
  assert.equal(windowSpec({ windowHeight: Infinity }).height, 1500);
});
