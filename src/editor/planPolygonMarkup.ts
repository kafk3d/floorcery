import type { Pair, Polygon } from '../types/project.ts';
import { polylabel } from './planAnnotations.ts';
import { area, areaUnit, bbox } from './planMetrics.ts';
import type { PolygonHandle } from './planPolygons.ts';

const points = (poly: Polygon): string => poly.map((point) => point.join(',')).join(' ');
const outlineStroke = 'stroke="#e8492b" vector-effect="non-scaling-stroke"';
const areaStroke = 'stroke="#665c50" vector-effect="non-scaling-stroke"';
const labelAnchors = new WeakMap<Polygon, [number, number, number]>();

export function areaMeasurementMarkup(poly: Polygon, scale: number): string {
  if (!labelAnchors.has(poly)) {
    const [x0, y0, x1, y1] = bbox(poly);
    labelAnchors.set(poly, polylabel(poly, Math.max(5, Math.hypot(x1 - x0, y1 - y0) / 300)));
  }
  const [x, y] = labelAnchors.get(poly)!;
  return `<g data-area-measurement>
    <polygon points="${points(poly)}" fill="#665c50" fill-opacity=".12" ${areaStroke} stroke-width="1.5" stroke-dasharray="5 3"/>
    <text x="${x}" y="${y}" font-size="${13 * scale}" font-weight="600" text-anchor="middle" dominant-baseline="central"
      fill="#35312d" stroke="#fff" stroke-width="${4 * scale}" stroke-linejoin="round" paint-order="stroke">${areaUnit(area(poly))}</text>
  </g>`;
}

export function areaDraftMarkup(poly: Polygon, cursor: Pair | null, scale: number): string {
  if (!poly.length) return '';
  const preview = cursor ? [...poly, cursor] : poly;
  return `<polyline points="${points(preview)}" fill="${preview.length >= 3 ? '#665c501f' : 'none'}" ${areaStroke} stroke-width="1.5"/>
    ${preview.length >= 3 ? `<polyline points="${points([preview.at(-1)!, poly[0]])}" fill="none" ${areaStroke} stroke-width="1.5" stroke-dasharray="4 3"/>` : ''}
    ${poly.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${(i === 0 ? 4.5 : 3) * scale}" fill="${i === 0 ? '#fff' : '#665c50'}" ${areaStroke} stroke-width="1.5"/>`).join('')}`;
}

export function floorOutlineMarkup(
  poly: Polygon,
  selected: PolygonHandle | null | undefined,
  scale: number,
  coarse: boolean,
): string {
  const hit = (coarse ? 16 : 9) * scale;
  const edges = poly.map(([x, y], index) => {
    const [nx, ny] = poly[(index + 1) % poly.length];
    const active = selected?.kind === 'edge' && selected.index === index;
    const attrs = `x1="${x}" y1="${y}" x2="${nx}" y2="${ny}"`;
    return {
      line: `<line ${attrs} stroke="transparent" stroke-width="${2 * hit}" data-outline-handle="edge" data-index="${index}"/>
        ${active ? `<line ${attrs} ${outlineStroke} stroke-width="4" pointer-events="none"/>` : ''}`,
      midpoint: `<circle cx="${(x + nx) / 2}" cy="${(y + ny) / 2}" r="${3.5 * scale}" fill="${active ? '#e8492b' : '#fff'}" ${outlineStroke} stroke-width="1.5" data-outline-handle="edge" data-index="${index}"/>`,
    };
  });
  const corners = poly.map(([x, y], index) => {
    const active = selected?.kind === 'corner' && selected.index === index;
    return `<circle cx="${x}" cy="${y}" r="${hit}" fill="transparent" data-outline-handle="corner" data-index="${index}"/>
      <circle cx="${x}" cy="${y}" r="${(active ? 5.5 : 4.5) * scale}" fill="${active ? '#e8492b' : '#fff'}"
        ${outlineStroke} stroke-width="2" pointer-events="none"/>`;
  });
  return `<polygon points="${points(poly)}" fill="#e8492b" fill-opacity=".09" ${outlineStroke} stroke-width="2" pointer-events="none"/>${edges.map((edge) => edge.line).join('')}${corners.join('')}${edges.map((edge) => edge.midpoint).join('')}`;
}
