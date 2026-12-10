import { windowSpec } from './windowSpec.js';
import { localRect, rectPolygon } from '../../insights/geometry.js';

function rectSpan([x0, y0, x1, y1]) {
  return Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
}
export function projectOpenings(project, settings = { doorHeight: 2100 }) {
  const architecture = project.architecture || {};
  const doors = (architecture.doors || [])
    .filter((door) => Array.isArray(door.rect))
    .map((door, index) => ({
      id: `door${index}`,
      kind: 'door',
      width: Number(door.len) || rectSpan(door.rect),
      sill: 0,
      height: settings.doorHeight,
      polygon: rectPolygon(door.rect),
    }));
  const slides = (architecture.slides || [])
    .filter((slide) => Array.isArray(slide.rect))
    .map((slide, index) => ({
      id: `slide${index}`,
      kind: 'door',
      width: rectSpan(slide.rect),
      sill: 0,
      height: settings.doorHeight,
      polygon: rectPolygon(slide.rect),
    }));
  const windows = (architecture.windows || [])
    .filter((rect) => Array.isArray(rect) && rect.slice(0, 4).every(Number.isFinite))
    .map((rect, index) => {
      const spec = windowSpec({ type: 'window' });
      return {
        id: `window${index}`,
        kind: 'window',
        width: rectSpan(rect),
        sill: spec.sill,
        height: spec.height,
        polygon: rectPolygon(rect),
      };
    });
  const items = (project.furniture || [])
    .filter(
      (item) =>
        /^(door|window)/.test(item.type || '') &&
        Number.isFinite(item.cx) &&
        Number.isFinite(item.cy) &&
        item.w > 0 &&
        item.d > 0,
    )
    .map((item) => {
      const window = item.type.startsWith('window'),
        spec = window ? windowSpec(item) : null;
      return {
        id: String(item.id),
        kind: window ? 'window' : 'door',
        width: item.w,
        sill: window ? spec.sill : 0,
        height: window ? spec.height : Number(item.h) || settings.doorHeight,
        polygon: localRect(item, -item.w / 2, -item.d / 2, item.w / 2, item.d / 2),
      };
    });
  return [...doors, ...slides, ...windows, ...items];
}
