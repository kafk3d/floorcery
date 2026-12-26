import type { Architecture } from '../../types/project.ts';

export function projectCeilingHeight(
  architecture: Pick<Architecture, 'ceilingHeight' | 'wallSegments'> = {},
  demolished: string[] = [],
): number {
  if (
    Number.isFinite(architecture.ceilingHeight) &&
    architecture.ceilingHeight! >= 1000 &&
    architecture.ceilingHeight! <= 10000
  )
    return architecture.ceilingHeight!;
  const votes = new Map<number, number>();
  for (const [index, wall] of (architecture.wallSegments || []).entries()) {
    if (
      wall.type === 'low' ||
      wall.type === 'railing' ||
      demolished.includes(wall.id) ||
      (wall.legacyRect && demolished.includes(`w${index}`))
    )
      continue;
    if (!Number.isFinite(wall.height) || wall.height < 1000 || wall.height > 10000) continue;
    const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
    votes.set(wall.height, (votes.get(wall.height) || 0) + length);
  }
  return votes.size ? [...votes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0] : 2800;
}
