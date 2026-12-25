import type { Furniture } from '../types/project.ts';

const separateFixtures = new Set(['stove', 'cooktop', 'ksink']);

export function hasSeparateFixtures(
  counter: Pick<Furniture, 'cx' | 'cy' | 'rot' | 'w' | 'd'>,
  furniture: Pick<Furniture, 'type' | 'cx' | 'cy'>[] = [],
): boolean {
  if (!Number.isFinite(counter?.cx) || !Number.isFinite(counter?.cy)) return false;
  const angle = ((counter.rot || 0) * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  return furniture.some((item) => {
    if (item === counter || !separateFixtures.has(item?.type)) return false;
    const dx = item.cx - counter.cx,
      dy = item.cy - counter.cy;
    return (
      Math.abs(dx * cos + dy * sin) <= counter.w / 2 &&
      Math.abs(dy * cos - dx * sin) <= counter.d / 2
    );
  });
}

export function showsCounterFixtures(
  counter: Pick<Furniture, 'cx' | 'cy' | 'rot' | 'w' | 'd' | 'fixtures'>,
  furniture: Pick<Furniture, 'type' | 'cx' | 'cy'>[],
): boolean {
  return counter?.fixtures !== false && !hasSeparateFixtures(counter, furniture);
}

export function sinkTapPath(
  width: number,
  depth: number,
  counterTop?: number,
): [number, number, number][] {
  const back = -depth / 2;
  if (counterTop !== undefined) {
    const x = -width / 2 + 450;
    return [
      [x, counterTop + 50, back + 100],
      [x, counterTop + 260, back + 100],
      [x, counterTop + 300, back + 140],
      [x, counterTop + 270, back + 200],
    ];
  }
  const x = width >= 750 ? 0 : width * 0.3;
  return [
    [x, 900, back + 60],
    [x, 1120, back + 60],
    [x, 1170, back + 100],
    [x, 1140, back + 180],
    [x, 1080, back + 200],
  ];
}
