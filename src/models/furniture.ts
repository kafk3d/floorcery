import { typeColor } from '../data/catalog.ts';
import type { Furniture } from '../types/project.ts';
let _n = 1;
export const uid = (): string => 'f' + Date.now().toString(36) + _n++;
export const F = (
  type: string,
  name: string,
  cx: number,
  cy: number,
  w: number,
  d: number,
  rot: number = 0,
  color?: string,
): Furniture => ({
  id: uid(),
  type,
  name,
  cx,
  cy,
  w,
  d,
  rot,
  color: color || typeColor(type),
});
