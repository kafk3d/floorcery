export const defaultRailingHeight = 1100;
export const maxRailingHeight = 1500;
const maxBarGap = 0.1;
const maxPostGap = 1.5;
const barWidth = 0.014;
const railHeight = 0.03;
const postWidth = 0.04;
const footGap = 0.08;

export type RailingPart = { x: number; y: number; w: number; h: number; d: number };

export function railingHeight(height: number | undefined): number {
  return height && height >= 100 && height <= maxRailingHeight ? height : defaultRailingHeight;
}

export function railingParts(length: number, height: number, thickness: number): RailingPart[] {
  if (length < postWidth * 2 || height <= footGap + railHeight * 2) return [];
  const depth = Math.min(0.05, Math.max(0.02, thickness)),
    bays = Math.max(1, Math.ceil((length - postWidth) / maxPostGap)),
    pitch = (length - postWidth) / bays,
    bottom = footGap + railHeight,
    top = height - railHeight;
  const parts: RailingPart[] = [
    { x: length / 2, y: height - railHeight / 2, w: length, h: railHeight, d: depth },
    { x: length / 2, y: footGap + railHeight / 2, w: length, h: railHeight, d: depth * 0.6 },
  ];
  for (let bay = 0; bay <= bays; bay++) {
    const post = postWidth / 2 + bay * pitch;
    parts.push({ x: post, y: top / 2, w: postWidth, h: top, d: depth * 0.8 });
    if (bay === bays) break;
    const clear = pitch - postWidth,
      bars = Math.max(0, Math.ceil((clear - maxBarGap) / (maxBarGap + barWidth))),
      gap = (clear - bars * barWidth) / (bars + 1);
    for (let bar = 0; bar < bars; bar++)
      parts.push({
        x: post + postWidth / 2 + gap + barWidth / 2 + bar * (gap + barWidth),
        y: (bottom + top) / 2,
        w: barWidth,
        h: top - bottom,
        d: barWidth,
      });
  }
  return parts;
}
