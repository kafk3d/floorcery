import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseRoomViews,
  describeItems,
  eyeHeightFor,
  fieldOfView,
  frontOf,
  goodScore,
  pickLimit,
  proposeViews,
  scoreMeasurement,
  viewLimit,
} from '../src/render/renderViews.ts';
import type {
  MeasuredObject,
  MeasuredView,
  ProposedView,
  ViewProposal,
} from '../src/render/renderViews.ts';
import type { RoomShape } from '../src/render/renderCamera.ts';
import type { Point } from '../src/types/project.ts';

const sofa = { id: 'sofa', type: 'sofa', cx: 3000, cy: 2000, w: 2200, d: 900, rot: 0, h: 850 };
const door = { id: 'door', type: 'dooropen', cx: 0, cy: 3000, w: 800, d: 100, rot: 90 };
const bed = { id: 'bed', type: 'bed', cx: 1000, cy: 1500, w: 1500, d: 2000, rot: 270, h: 550 };
const items = describeItems([sofa, door, bed]);

const obj = (
  id: string,
  share: number,
  bbox: MeasuredObject['bbox'] = [0.3, 0.3, 0.7, 0.7],
  facing: number | null = 1,
) => ({
  id,
  share,
  bbox,
  facing,
  distance: 2,
});

const balanced = (
  objects: MeasuredObject[],
  overrides: Record<string, number> = {},
): MeasuredView => ({
  classes: { wall: 0.3, floor: 0.2, ceiling: 0.1, glass: 0.05, other: 0, empty: 0, ...overrides },
  objects,
});

test('a whole main item seen from its front with walls and floor scores good', () => {
  const result = scoreMeasurement(
    balanced([obj('sofa', 0.18), obj('bed', 0.06, [0.1, 0.4, 0.3, 0.9], 0.8)]),
    { items, depthMm: 4000 },
  );
  assert.equal(result.verdict, 'good', JSON.stringify(result));
  assert.ok(result.score >= goodScore);
});

test('the same main item seen from behind is penalised and reported', () => {
  const front = scoreMeasurement(balanced([obj('sofa', 0.18, undefined, 1)]), {
    items,
    depthMm: 4000,
  });
  const back = scoreMeasurement(balanced([obj('sofa', 0.18, undefined, -1)]), {
    items,
    depthMm: 4000,
  });
  assert.ok(back.score < front.score - 1.5);
  assert.ok(back.reasons.includes('sofa seen from behind'));
  assert.notEqual(back.verdict, 'good');
});

test('a closed door filling the frame is bad', () => {
  const result = scoreMeasurement(balanced([obj('door', 0.2, [0, 0.2, 0.6, 1])]), {
    items,
    depthMm: 2000,
  });
  assert.equal(result.verdict, 'bad');
  assert.ok(result.reasons.includes('closed door fills the frame'));
});

test('a blank wall filling the frame is bad', () => {
  const result = scoreMeasurement(balanced([], { wall: 0.9, floor: 0, ceiling: 0.05 }), {
    items,
    depthMm: 1500,
  });
  assert.equal(result.verdict, 'bad');
  assert.ok(result.reasons.includes('blank wall fills the frame'));
});

test('a main item cut at the side is penalised more than one cut only at the bottom', () => {
  const side = scoreMeasurement(balanced([obj('sofa', 0.15, [0, 0.3, 0.6, 0.9])]), {
    items,
    depthMm: 4000,
  });
  const bottom = scoreMeasurement(balanced([obj('sofa', 0.15, [0.2, 0.3, 0.8, 1])]), {
    items,
    depthMm: 4000,
  });
  assert.ok(bottom.score > side.score);
  assert.ok(side.reasons.includes('main furniture cut by the frame'));
});

test('one near object that fills much of the frame is penalised', () => {
  const near = scoreMeasurement(balanced([obj('sofa', 0.7, [0, 0, 1, 1])]), {
    items,
    depthMm: 4000,
  });
  assert.ok(near.reasons.includes('one near object fills much of the frame'));
  assert.notEqual(near.verdict, 'good');
});

test('an almost empty frame loses points', () => {
  const empty = scoreMeasurement(balanced([], { wall: 0.5, floor: 0.3 }), { items, depthMm: 4000 });
  assert.ok(empty.reasons.includes('almost empty frame'));
});

test('a window adds to the score', () => {
  const plain = scoreMeasurement(balanced([obj('sofa', 0.18)]), { items, depthMm: 4000 });
  const windowed = scoreMeasurement(balanced([obj('sofa', 0.18)], { glass: 0.12 }), {
    items,
    depthMm: 4000,
  });
  assert.ok(windowed.score > plain.score);
});

test('chooseRoomViews always returns at least one view, even when every view is bad', () => {
  const proposal = { candidates: [candidate(0, 0), candidate(3000, 0)], items } as ViewProposal;
  const measured = [
    { classes: { wall: 0.95 }, objects: [] },
    { classes: { wall: 0.95 }, objects: [] },
  ];
  const picked = chooseRoomViews(proposal, measured);
  assert.equal(picked.length, 1);
  assert.equal(picked[0].verdict, 'bad');
});

test('chooseRoomViews returns clearly different good views only, at most six', () => {
  const candidates = Array.from({ length: 10 }, (_, i) => candidate(i * 1800, (i * 70) % 360));
  const measured = candidates.map((_, i) =>
    i % 3 === 0
      ? balanced([obj('sofa', 0.18)])
      : i % 3 === 1
        ? balanced([obj('bed', 0.18)])
        : balanced([obj('sofa', 0.05)], { wall: 0.6 }),
  );
  const picked = chooseRoomViews({ candidates, items } as ViewProposal, measured);
  assert.ok(picked.length >= 2 && picked.length <= pickLimit);
  for (const view of picked) assert.equal(view.verdict, 'good');
  for (let i = 0; i < picked.length; i++)
    for (let j = i + 1; j < picked.length; j++)
      assert.ok(
        Math.hypot(
          picked[i].position[0] - picked[j].position[0],
          picked[i].position[1] - picked[j].position[1],
        ) >= 1500 || Math.abs(picked[i].yawDeg - picked[j].yawDeg) >= 60,
      );
});

test('chooseRoomViews drops near-identical measurements even when they are far apart', () => {
  const candidates = [candidate(0, 0), candidate(3000, 0)];
  const same = balanced([obj('sofa', 0.18)]);
  const picked = chooseRoomViews({ candidates, items } as ViewProposal, [same, same]);
  assert.equal(picked.length, 1);
});

test('field of view follows the short side, with 90 degrees only for very narrow rooms', () => {
  assert.equal(fieldOfView(1500), 90);
  assert.equal(fieldOfView(2300), 80);
  assert.equal(fieldOfView(3000), 75);
  assert.equal(fieldOfView(4200), 70);
});

test('eye height follows the room furniture between 1150 and 1450 mm', () => {
  assert.equal(eyeHeightFor([{ type: 'bathtub', h: 500 } as never]), 1150);
  assert.equal(eyeHeightFor([{ type: 'bed', h: 550 } as never]), 1250);
  assert.equal(eyeHeightFor([{ type: 'sofa', h: 850 } as never]), 1350);
  assert.equal(eyeHeightFor([{ type: 'wardrobe', h: 2100 } as never]), 1450);
});

test('a bed front faces its foot end, and a rotated sofa front follows its rotation', () => {
  assert.deepEqual(roundVector(frontOf(bed)), { x: 1, y: 0 });
  assert.deepEqual(roundVector(frontOf({ type: 'sofa', rot: 90 })), { x: -1, y: 0 });
});

test('proposeViews keeps candidates inside the room, within the view limit and with the room eye height', () => {
  const room: RoomShape = {
    poly: [
      [0, 0],
      [3300, 0],
      [3300, 3400],
      [0, 3400],
    ],
  };
  const furniture = [sofa, door, bed];
  const proposal = proposeViews(room, furniture, { aspect: 4 / 3 });
  assert.ok(proposal.candidates.length >= 3 && proposal.candidates.length <= viewLimit);
  assert.equal(proposal.hfovDeg, 75);
  assert.equal(proposal.eyeMm, 1250);
  for (const view of proposal.candidates) {
    const [x, y] = view.position;
    assert.ok(x > 0 && x < 3300 && y > 0 && y < 3400, JSON.stringify(view));
    assert.ok(view.yawDeg >= 0 && view.yawDeg < 360);
  }
  assert.ok(proposal.candidates.some((view) => view.kind === 'doorway'));
});

test('proposeViews returns nothing for a degenerate room', () => {
  assert.deepEqual(proposeViews({ poly: [] }, []).candidates, []);
});

function roundVector(v: Point): Point {
  return { x: Math.round(v.x * 1000) / 1000 || 0, y: Math.round(v.y * 1000) / 1000 || 0 };
}

function candidate(x: number, yawDeg: number): ProposedView {
  return {
    kind: 'corner',
    position: [x + 500, 500],
    yawDeg,
    pitchDeg: 0,
    eyeMm: 1350,
    hfovDeg: 75,
    depthMm: 3000,
  };
}
