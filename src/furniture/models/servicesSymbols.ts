import { serviceMounting, serviceSpec, isWallMounted, centreHeight } from './serviceTypes.ts';
import type { ServiceItemInput, ServiceType } from './serviceTypes.ts';
import { wallFrame } from './serviceWalls.ts';
import type { PlacedInput, WallMetrics } from './serviceWalls.ts';
import type { Point } from '../../types/project.ts';

const R = 110;
const colors = {
  ink: '#27272a',
  handInk: '#3d3833',
  water: '#1f6fb8',
  waterFill: '#dcecfa',
  hot: '#c2412d',
  hotFill: '#f6d9d3',
  body: '#ffffff',
  light: '#fff6dc',
};
const n = (value: number): number => Math.round(value * 10) / 10;
export function servicesPlanSymbol(
  type: string,
  w: number,
  d: number,
  handDrawn = false,
  f: ServiceItemInput | null = null,
): string | null {
  const mounting = serviceMounting[type as ServiceType];
  if (!mounting) return null;
  const item = { ...f, type, w, d };
  const spec = serviceSpec(item);
  const plumbing = mounting.trade === 'plumbing';
  const hot = type === 'waterpoint' && spec.water === 'hot';
  const ink = plumbing
    ? hot
      ? colors.hot
      : colors.water
    : handDrawn
      ? colors.handInk
      : colors.ink;
  const sw = 13;
  const stroke = `stroke="${ink}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"`;
  const line = (path: string, extra = ''): string =>
    `<path d="${path}" fill="none" ${stroke} ${extra}/>`;
  const shape = (path: string, fill = colors.body, cls = 'svc-body'): string =>
    `<path class="${cls}" d="${path}" fill="${fill}" ${stroke}/>`;
  const ring = (cx: number, cy: number, r: number, fill = colors.body, cls = 'svc-body'): string =>
    `<circle class="${cls}" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}" ${stroke}/>`;
  const upright = -Math.round(Number(f?.rot) || 0);
  const text = (x: number, y: number, value: string, size = 62): string =>
    `<text class="svc-text" x="${n(x)}" y="${n(y)}" transform="rotate(${upright} ${n(x)} ${n(y)})" font-size="${size}" font-family="Helvetica, Arial, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="${ink}" stroke="none">${value}</text>`;
  const cross = (cx: number, cy: number, r: number): string => {
    const a = r * 0.7071;
    return line(
      `M${n(cx - a)} ${n(cy - a)}L${n(cx + a)} ${n(cy + a)}M${n(cx + a)} ${n(cy - a)}L${n(cx - a)} ${n(cy + a)}`,
    );
  };
  const y0 = -d / 2;
  const hit = `<rect class="svc-hit" x="${n(-Math.max(w / 2, R * 1.1))}" y="${n(y0)}" width="${n(Math.max(w, R * 2.2))}" height="${n(R * 2.4)}" fill="transparent" stroke="none"/>`;
  let body = '';
  const wallMounted = isWallMounted(item) || (f === null && mounting.wall);
  if (type === 'socket') {
    const stem = spec.gangs > 1 ? R * 0.75 : R * 0.4,
      bar = y0 + stem,
      c = bar + R;
    body =
      line(`M0 ${n(y0)}V${n(bar)}M${n(-R * 0.72)} ${n(bar)}H${n(R * 0.72)}`) +
      shape(`M${n(-R)} ${n(c)}A${R} ${R} 0 0 1 ${n(R)} ${n(c)}Z`);
    for (let i = 0; i < (spec.gangs > 1 ? spec.gangs : 0); i++) {
      const y = y0 + stem * ((i + 1) / (spec.gangs + 1));
      body += line(`M${n(-R * 0.26)} ${n(y + R * 0.13)}L${n(R * 0.26)} ${n(y - R * 0.13)}`);
    }
    if (spec.usb) body += text(R * 1.55, c - R * 0.45, 'USB', 58);
  } else if (type === 'switch') {
    const r = R * 0.32,
      lever = R * 1.35,
      flag = R * 0.38,
      twoWay = spec.switchKind === 'twoWay';
    const cy = y0 + (twoWay ? R * 0.75 : r + sw / 2);
    const point = (angle: number, length: number): Point => ({
      x: Math.sin(angle) * length,
      y: cy + Math.cos(angle) * length,
    });
    const arm = (angle: number, length = lever): string => {
      const a = point(angle, r),
        b = point(angle, length);
      return line(
        `M${n(a.x)} ${n(a.y)}L${n(b.x)} ${n(b.y)}l${n(Math.cos(angle) * flag)} ${n(-Math.sin(angle) * flag)}`,
      );
    };
    body = ring(0, cy, r);
    if (twoWay)
      body =
        line(`M0 ${n(y0)}V${n(cy - r)}`) +
        body +
        arm(Math.PI / 2.6) +
        arm(Math.PI / 2.6 + Math.PI, lever * 0.85);
    else {
      const spread: Record<number, number[]> = {
        1: [Math.PI / 4],
        2: [Math.PI / 5, Math.PI / 2.6],
        3: [Math.PI / 7, Math.PI / 3.6, Math.PI / 2.3],
      };
      for (const angle of spec.switchKind === 'dimmer' ? spread[1] : spread[spec.gangs])
        body += arm(angle);
    }
    if (spec.switchKind === 'dimmer') {
      const tip = { x: -R * 0.62, y: cy + R * 0.7 },
        tail = { x: R * 0.45, y: cy - R * 0.05 };
      const ux = (tip.x - tail.x) / Math.hypot(tip.x - tail.x, tip.y - tail.y),
        uy = (tip.y - tail.y) / Math.hypot(tip.x - tail.x, tip.y - tail.y),
        head = R * 0.3;
      body += line(
        `M${n(tail.x)} ${n(tail.y)}L${n(tip.x - ux * head * 0.6)} ${n(tip.y - uy * head * 0.6)}`,
      );
      body += shape(
        `M${n(tip.x)} ${n(tip.y)}L${n(tip.x - ux * head - uy * head * 0.45)} ${n(tip.y - uy * head + ux * head * 0.45)}L${n(tip.x - ux * head + uy * head * 0.45)} ${n(tip.y - uy * head - ux * head * 0.45)}Z`,
        ink,
        'svc-solid',
      );
    }
  } else if (type === 'dataoutlet') {
    const stem = R * 0.45,
      bar = y0 + stem,
      half = R * 0.8;
    body =
      shape(`M${n(-half)} ${n(bar + R * 0.6)}V${n(bar)}H${n(half)}V${n(bar + R * 0.6)}Z`) +
      line(`M0 ${n(y0)}V${n(bar)}`);
    const label = { data: 'LAN', tv: 'TV', combo: 'TV+LAN' }[spec.outletKind],
      size = 56,
      angle = (upright * Math.PI) / 180,
      reach =
        Math.abs(Math.sin(angle)) * label.length * size * 0.34 +
        Math.abs(Math.cos(angle)) * size * 0.55;
    body += text(0, bar + R * 0.6 + 24 + reach, label, size);
  } else if (type === 'sconce') {
    const r = R * 0.55,
      cy = y0 + R * 0.4 + r;
    body =
      line(`M0 ${n(y0)}V${n(cy - r)}M${n(-r * 0.9)} ${n(y0 + sw / 2)}H${n(r * 0.9)}`) +
      ring(0, cy, r, colors.light) +
      cross(0, cy, r);
  } else if (type === 'ceilinglight') {
    const r = Math.max(R * 0.7, Math.min(w, d) * 0.32);
    if (spec.lightKind === 'downlight')
      body = ring(0, 0, R * 0.62) + ring(0, 0, R * 0.36, colors.light) + cross(0, 0, R * 0.36);
    else if (spec.lightKind === 'pendant')
      body =
        `<circle cx="0" cy="0" r="${n(Math.max(r, w / 2))}" fill="none" ${stroke} stroke-width="${sw * 0.7}" stroke-dasharray="${sw * 2.4} ${sw * 2}"/>` +
        ring(0, 0, R * 0.62, colors.light) +
        cross(0, 0, R * 0.62) +
        `<circle class="svc-solid" cx="0" cy="0" r="${n(R * 0.14)}" fill="${ink}" stroke="none"/>`;
    else body = ring(0, 0, r, colors.light) + cross(0, 0, r);
  } else if (type === 'extractorfan') {
    const r = R * 0.8,
      cy = wallMounted ? y0 + r + sw / 2 : 0;
    body = ring(0, cy, r);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3,
        b = a + 0.9;
      const p = (angle: number, radius: number): string =>
        `${n(Math.cos(angle) * radius)} ${n(cy + Math.sin(angle) * radius)}`;
      body += shape(
        `M${p(a, r * 0.18)}Q${p(a + 0.15, r * 0.78)} ${p(b, r * 0.76)}Q${p(b - 0.55, r * 0.42)} ${p(a + 0.25, r * 0.18)}Z`,
        ink,
        'svc-solid',
      );
    }
    body += ring(0, cy, r * 0.17);
  } else if (type === 'waterpoint') {
    const fill = hot ? colors.hot : colors.waterFill,
      v = y0 + R * 0.95,
      t = R * 0.42;
    body =
      line(`M0 ${n(y0)}V${n(v - t)}`) +
      shape(
        `M${n(-t * 0.75)} ${n(v - t)}H${n(t * 0.75)}L${n(-t * 0.75)} ${n(v + t)}H${n(t * 0.75)}Z`,
        fill,
        hot ? 'svc-solid' : 'svc-body',
      ) +
      line(`M0 ${n(v + t)}V${n(v + t + R * 0.35)}`) +
      ring(0, v + t + R * 0.35 + R * 0.22, R * 0.22, hot ? colors.hotFill : colors.waterFill);
  } else if (spec.drainKind === 'wall' && (isWallMounted(item) || f)) {
    const r = Math.max(R * 0.45, spec.diameter * 1.1),
      cy = y0 + R * 0.35 + r;
    body =
      line(`M0 ${n(y0)}V${n(cy - r)}`) +
      ring(0, cy, r, colors.waterFill) +
      line(`M${n(-r * 0.7071)} ${n(cy + r * 0.7071)}L${n(r * 0.7071)} ${n(cy - r * 0.7071)}`) +
      text(r + R * 0.75, cy, `Ø${spec.diameter}`, 56);
  } else {
    const s = Math.max(R * 1.2, Math.min(w, d));
    body = shape(
      `M${n(-s / 2)} ${n(-s / 2)}H${n(s / 2)}V${n(s / 2)}H${n(-s / 2)}Z`,
      colors.waterFill,
    );
    body += ring(0, 0, s * 0.33);
    for (const x of [-0.18, 0, 0.18]) body += line(`M${n(s * x)} ${n(-s * 0.26)}V${n(s * 0.26)}`);
  }
  return `<g class="svc" data-service="${type}">${hit}${body}</g>`;
}
export function serviceHeightText(f: ServiceItemInput): string {
  if (!isWallMounted(f)) return '';
  return `+${centreHeight(f)}`;
}
function facing(f: ServiceItemInput): Point {
  const angle = ((Number(f.rot) || 0) * Math.PI) / 180;
  return { x: -Math.sin(angle), y: Math.cos(angle) };
}
export function serviceHeightLabel(f: PlacedInput, size = 80, color = '#27272a', gap = 0): string {
  const label = serviceHeightText(f);
  if (!label) return '';
  const dir = facing(f),
    reach = (Number(f.d) || 0) / 2 + R * 2.4 + gap + size * 0.9;
  return `<text class="svc-height" x="${n(f.cx + dir.x * reach)}" y="${n(f.cy + dir.y * reach)}" font-size="${size}" font-family="Helvetica, Arial, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="${color}" stroke="#fff" stroke-width="${size * 0.28}" paint-order="stroke" pointer-events="none">${label}</text>`;
}
export function servicePrintMarkup(f: PlacedInput, symbol: string, showHeight = true): string {
  return `<g class="service-point" data-type="${f.type}" transform="translate(${f.cx} ${f.cy}) rotate(${f.rot || 0})">${symbol}</g>${showHeight ? serviceHeightLabel(f, 78) : ''}`;
}
export function serviceSelectionMarkup(
  f: PlacedInput,
  metrics: WallMetrics | null,
  k: number,
): string {
  const color = '#c23a1f';
  let markup = serviceHeightLabel(f, 13 * k, color, 26 * k);
  if (!metrics) return markup;
  const { wall, side, s, segment } = metrics,
    frame = wallFrame(wall),
    nrm = frame[side];
  const face = frame.thickness / 2 + 26 * k;
  const at = (along: number): Point => ({
    x: wall.start.x + frame.ux * along + nrm.x * face,
    y: wall.start.y + frame.uy * along + nrm.y * face,
  });
  const tick = 5 * k;
  for (const [a, b] of [
    [segment.start, s],
    [s, segment.end],
  ]) {
    if (b - a < 1) continue;
    const p = at(a),
      q = at(b),
      mid = at((a + b) / 2);
    const tx = (frame.ux + nrm.x) * tick,
      ty = (frame.uy + nrm.y) * tick;
    markup += `<path d="M${n(p.x)} ${n(p.y)}L${n(q.x)} ${n(q.y)}M${n(p.x - tx)} ${n(p.y - ty)}L${n(p.x + tx)} ${n(p.y + ty)}M${n(q.x - tx)} ${n(q.y - ty)}L${n(q.x + tx)} ${n(q.y + ty)}" stroke="${color}" stroke-width="1.2" vector-effect="non-scaling-stroke" fill="none" pointer-events="none"/>`;
    const label = { x: mid.x + nrm.x * 9 * k, y: mid.y + nrm.y * 9 * k };
    markup += `<text x="${n(label.x)}" y="${n(label.y)}" font-size="${12 * k}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-weight="600" stroke="#fff" stroke-width="${3 * k}" paint-order="stroke" pointer-events="none">${Math.round(b - a)}</text>`;
  }
  return markup;
}
const escapeText = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<
          string,
          string
        >
      )[c],
  );
export function serviceStackBadge(f: ServiceItemInput, count: number, size: number): string {
  const reach = (Number(f.d) || 0) / 2 + R * 2.4 + size * 0.9;
  return `<g data-service-stack transform="translate(0 ${n(reach)}) rotate(${-(f.rot as number) || 0})" class="cursor-pointer"><rect x="${-size}" y="${-size * 0.75}" width="${size * 2}" height="${size * 1.5}" rx="${size * 0.5}" fill="#fff" stroke="#555" vector-effect="non-scaling-stroke"/><text dominant-baseline="central" text-anchor="middle" font-weight="600" font-size="${size}" fill="#27272a">×${count}</text></g>`;
}
export function serviceStackPrintLabel(f: PlacedInput, lines: string[]): string {
  const dir = facing(f);
  const reach = (Number(f.d) || 0) / 2 + R * 2.4 + 128;
  const x = n(f.cx + dir.x * reach);
  const y = n(f.cy + dir.y * reach);
  const left = dir.x < -0.5;
  const anchor = left ? 'end' : 'start';
  const textX = x + (left ? -56 : 56);
  return `<path d="M${n(f.cx + dir.x * 65)} ${n(f.cy + dir.y * 65)}L${x} ${y}" stroke="#111" stroke-width="0.35" vector-effect="non-scaling-stroke" fill="none"/><text class="svc-height" x="${textX}" y="${y}" font-size="110" text-anchor="${anchor}" font-family="Helvetica, Arial, sans-serif" dominant-baseline="central" fill="#111" stroke="#fff" stroke-width="29" paint-order="stroke">${lines.map((line, index) => `<tspan x="${textX}" dy="${index ? 140 : 0}">${escapeText(line)}</tspan>`).join('')}</text>`;
}
export function serviceSystemTag(
  f: PlacedInput,
  label: string,
  {
    size = 120,
    gap = 0,
    color = '#27272a',
    attrs = '',
  }: {
    size?: number;
    gap?: number;
    color?: string;
    attrs?: string;
  } = {},
): string {
  if (!label) return '';
  const width = String(label).length * size * 0.62 + size * 0.9,
    height = size * 1.5;
  let x = f.cx,
    y = f.cy;
  if (isWallMounted(f)) {
    const dir = facing(f),
      reach = (Number(f.d) || 0) / 2 + R * 2.4 + gap + size * 0.9;
    x += dir.x * reach;
    y += dir.y * reach;
  } else if (serviceMounting[f.type as ServiceType]) {
    x += R * 1.25 + width / 2;
    y -= R * 1.25;
  }
  return `<g class="svc-tag" data-system-tag="${escapeText(f.id)}" pointer-events="none" ${attrs}><rect x="${n(x - width / 2)}" y="${n(y - height / 2)}" width="${n(width)}" height="${n(height)}" rx="${n(height / 2)}" fill="#fff" stroke="${color}" stroke-width="${n(size * 0.09)}"/><text x="${n(x)}" y="${n(y)}" font-size="${size}" font-family="Helvetica, Arial, sans-serif" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="${color}">${escapeText(label)}</text></g>`;
}
