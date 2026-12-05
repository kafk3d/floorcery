export const area = (poly) =>
  Math.abs(
    poly.reduce((a, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return a + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) /
  2 /
  1e6;
export const perim = (poly) =>
  poly.reduce((a, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return a + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }, 0) / 1000;
export const bbox = (poly) => {
  const xs = poly.map((p) => p[0]),
    ys = poly.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
export function aabb(f) {
  const a = (f.rot * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  return { hw: (f.w / 2) * c + (f.d / 2) * s, hh: (f.w / 2) * s + (f.d / 2) * c };
}
export const fmt = (n, d = 2) => n.toFixed(d);
export const ping = (sqm) => sqm / 3.305785;
export const sqft = (sqm) => sqm * 10.7639104;
let areaDisplay = 'ping';
export function setAreaDisplay(mode) {
  areaDisplay = ['metric', 'ping', 'imperial'].includes(mode) ? mode : 'ping';
}
export const areaShort = (sqm, digits = 2) =>
  areaDisplay === 'imperial'
    ? `${fmt(sqft(sqm), Math.min(digits, 1))} ft²`
    : `${fmt(sqm, digits)} m²`;
export const areaUnit = (sqm, digits = 2) =>
  areaDisplay === 'ping'
    ? `${fmt(sqm, digits)} m²／${fmt(ping(sqm), digits)} ping`
    : areaShort(sqm, digits);
export const norm = (a) => ((Math.round(a) % 360) + 360) % 360;
