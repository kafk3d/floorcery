import type { LegacyDoor, Pair } from '../../types/project.ts';

export function doorSwing({
  rect: [x0, y0, x1, y1],
  c,
  o,
  startsClosed,
}: Pick<LegacyDoor, 'rect' | 'c' | 'o' | 'startsClosed'>): {
  shut: Pair;
  open: Pair;
  startsClosed: boolean;
} {
  const axis = Math.abs(x1 - x0) >= Math.abs(y1 - y0) ? 0 : 1,
    drawnShut = Math.abs(o[axis]) > Math.abs(c[axis]);
  return {
    shut: drawnShut ? o : c,
    open: drawnShut ? c : o,
    startsClosed: startsClosed ?? drawnShut,
  };
}
