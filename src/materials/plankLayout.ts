import { normalLayout } from '../catalog/flooring.ts';
import type { PatternMaterial } from '../types/catalog.ts';
import type { FloorLayout } from '../types/project.ts';

const offsets = Object.freeze({
  straight: [0, 1 / 3, 2 / 3],
  brick: [0, 0.5],
  random: [0, 0.62, 0.27, 0.81, 0.44],
});
const shades = [0.95, 1.05, 0.99, 1.08, 0.92, 1.02, 0.97, 1.06, 0.94];
const across = 3;

export type PlankBoard = { x: number; y: number; w: number; h: number; shade: number };

export function plankTile(
  { length, width }: { length: number; width: number },
  layout: Partial<FloorLayout> | null | undefined,
): { width: number; height: number; boards: PlankBoard[] } {
  const { pattern } = normalLayout(layout),
    rows = offsets[pattern],
    tileWidth = length * across,
    boards: PlankBoard[] = [];
  rows.forEach((offset, row) => {
    const start = offset * length,
      y = row * width;
    for (let k = 0; k < across; k++) {
      const x = start + k * length,
        shade = shades[(row * across + k) % shades.length];
      boards.push({ x, y, w: Math.min(length, tileWidth - x), h: width, shade });
      if (k === across - 1 && start > 0) boards.push({ x: 0, y, w: start, h: width, shade });
    }
  });
  return { width: tileWidth, height: rows.length * width, boards };
}

export function shadeColor(hex: string, factor: number): string {
  const value = parseInt(hex.replace('#', ''), 16),
    channel = (shift: number): number =>
      Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}`;
}

export const plankPatternId = (
  key: string,
  layout: Partial<FloorLayout> | null | undefined,
): string => {
  const { pattern, angle } = normalLayout(layout);
  return `fp-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}-${pattern}-${angle}`;
};

export function plankPatternMarkup(
  key: string,
  material: PatternMaterial,
  layout: Partial<FloorLayout> | null | undefined,
  id: string = plankPatternId(key, layout),
): string {
  const { angle } = normalLayout(layout),
    tile = plankTile(
      { length: Math.round(material.sx * 1000), width: Math.round(material.sy * 1000) },
      layout,
    );
  const boards = tile.boards
    .map(
      (board) =>
        `<rect x="${board.x}" y="${board.y}" width="${board.w}" height="${board.h}" fill="${shadeColor(material.sw, board.shade)}" stroke="#5f5446" stroke-opacity=".22" stroke-width="4"/>`,
    )
    .join('');
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${tile.width}" height="${tile.height}"${angle ? ` patternTransform="rotate(${angle})"` : ''}>${boards}</pattern>`;
}
