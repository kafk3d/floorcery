const signedArea = (points) =>
  points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;

export const polygonArea = (points = []) => (points.length < 3 ? 0 : Math.abs(signedArea(points)));

export function convexIntersection(subject, clip) {
  if (subject.length < 3 || clip.length < 3) return [];
  const sign = Math.sign(signedArea(clip)) || 1;
  const inside = (p, a, b) =>
    sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0;
  const cross = (p, q, a, b) => {
    const x1 = p[0],
      y1 = p[1],
      x2 = q[0],
      y2 = q[1],
      x3 = a[0],
      y3 = a[1],
      x4 = b[0],
      y4 = b[1];
    const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(d) < 1e-12) return q;
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / d;
    return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
  };
  let output = subject.map((p) => [p[0], p[1]]);
  for (let i = 0; i < clip.length && output.length; i++) {
    const a = clip[i],
      b = clip[(i + 1) % clip.length],
      input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j],
        q = input[(j + 1) % input.length],
        pIn = inside(p, a, b),
        qIn = inside(q, a, b);
      if (pIn) output.push(p);
      if (pIn !== qIn) output.push(cross(p, q, a, b));
    }
  }
  return output.length >= 3 ? output : [];
}

export const overlapArea = (subject, clip) => polygonArea(convexIntersection(subject, clip));
