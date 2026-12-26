import test from 'node:test';
import assert from 'node:assert/strict';
import { railingHeight, railingParts } from '../src/architecture/core/railing.ts';
import {
  legacyWallToSegment,
  segmentToLegacyWall,
} from '../src/architecture/adapters/legacyLayoutAdapter.ts';
import { projectCeilingHeight } from '../src/architecture/core/projectHeights.ts';
import { architectureSchema } from '../src/services/projectValidation.ts';
import type { LegacyWall } from '../src/types/project.ts';

test('railing bars leave gaps of at most 100 mm and stay inside the wall', () => {
  for (const length of [0.1, 0.45, 1.45, 1.6, 5.91]) {
    const parts = railingParts(length, 1.1, 0.1),
      uprights = parts.filter((part) => part.w < 0.05 && part.h > 0.5).sort((a, b) => a.x - b.x);
    assert.ok(uprights.length >= 2);
    uprights.slice(1).forEach((part, i) => {
      const before = uprights[i]!;
      const gap = part.x - part.w / 2 - (before.x + before.w / 2);
      assert.ok(gap > 0 && gap <= 0.1 + 1e-9, `${length}: ${gap}`);
    });
    for (const part of parts) {
      assert.ok(part.x - part.w / 2 >= -1e-9 && part.x + part.w / 2 <= length + 1e-9);
      assert.ok(part.y - part.h / 2 >= -1e-9 && part.y + part.h / 2 <= 1.1 + 1e-9);
    }
  }
});

test('a railing converted from a full-height wall falls back to 1100 mm', () => {
  assert.equal(railingHeight(1000), 1000);
  assert.equal(railingHeight(2500), 1100);
  assert.equal(railingHeight(undefined), 1100);
});

test('the railing type survives storage and never votes for the ceiling height', () => {
  const wall: LegacyWall = [0, 0, 5000, 100, 'railing'];
  const segment = legacyWallToSegment(wall, { id: 'balcony-front', height: 1100 });
  assert.equal(segment.type, 'railing');
  assert.deepEqual(segmentToLegacyWall(segment), wall);
  assert.equal(architectureSchema.safeParse({ walls: [wall] }).success, true);
  assert.equal(projectCeilingHeight({ wallSegments: [segment] }), 2800);
});
