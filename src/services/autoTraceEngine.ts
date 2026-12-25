import type { Point } from '../types/project.ts';
import type { Raster } from './areaScaleEngine.ts';
import type { Underlay } from './underlayState.ts';

export type TraceLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  angle: number;
};
export type TraceResult = TraceLine[];
export type WallTraceOptions = { minLength?: number; threshold?: number; mergeDistance?: number };
export type DetectedWall = {
  start: Point;
  end: Point;
  thickness: number;
  height: number;
  type: 'partition';
  loadBearing: boolean;
  materialId: null;
};

export function detectWallLines(image: Raster, options: WallTraceOptions = {}): TraceResult {
  const { data, width: w, height: h } = image;
  if (!data || w < 8 || h < 8) throw new Error('Invalid underlay dimensions');
  const minLength = Math.max(24, Number(options.minLength) || Math.round(Math.min(w, h) * 0.12));
  const threshold = Number(options.threshold) || 140;
  const stride = Math.max(1, Math.floor(Math.max(w, h) / 850));
  const dark = new Uint8Array(w * h);
  const pixels: { x: number; y: number }[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        lum = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
      if (data[i + 3] > 100 && lum < threshold) {
        dark[y * w + x] = 1;
        if (x % stride === 0 && y % stride === 0) pixels.push({ x, y });
      }
    }
  if (pixels.length < 12) return [];

  const candidates: TraceLine[] = [];
  for (const angle of [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165]) {
    const theta = (angle * Math.PI) / 180,
      nx = -Math.sin(theta),
      ny = Math.cos(theta);
    const bins = new Map<number, number>();
    for (const p of pixels) {
      const b = Math.round((nx * p.x + ny * p.y) / 3);
      bins.set(b, (bins.get(b) || 0) + 1);
    }
    const peaks = [...bins]
      .filter(([, n]) => n >= Math.max(12, minLength / (stride * 3)))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 22);
    const tx = Math.cos(theta),
      ty = Math.sin(theta);
    const requiredLength = angle % 90 ? minLength * 1.4 : minLength;
    for (const [bin] of peaks) {
      const dist = bin * 3,
        vals: number[] = [];
      for (const p of pixels) {
        if (Math.abs(nx * p.x + ny * p.y - dist) <= 2.8) vals.push(tx * p.x + ty * p.y);
      }
      if (vals.length < 8) continue;
      vals.sort((a, b) => a - b);
      const maxGap = Math.max(9, 5 * stride);
      let start = vals[0],
        last = vals[0],
        count = 1;
      function emit() {
        const length = last - start;
        if (length >= requiredLength && count >= Math.max(10, length / (stride * 7))) {
          let covered = 0;
          let samples = 0;
          for (let along = start; along <= last; along += stride) {
            samples++;
            for (const offset of [0, -1.5, 1.5]) {
              const x = Math.round(nx * (dist + offset) + tx * along);
              const y = Math.round(ny * (dist + offset) + ty * along);
              if (x >= 0 && x < w && y >= 0 && y < h && dark[y * w + x]) {
                covered++;
                break;
              }
            }
          }
          if (covered < samples * 0.85) return;
          candidates.push({
            x1: nx * dist + tx * start,
            y1: ny * dist + ty * start,
            x2: nx * dist + tx * last,
            y2: ny * dist + ty * last,
            length,
            angle,
          });
        }
      }
      for (let i = 1; i < vals.length; i++) {
        if (vals[i] - last > maxGap) {
          emit();
          start = vals[i];
          count = 0;
        }
        last = vals[i];
        count++;
      }
      emit();
    }
  }

  candidates.sort((a, b) => b.length - a.length);
  const kept: TraceLine[] = [];
  for (const line of candidates) {
    const ux = (line.x2 - line.x1) / line.length,
      uy = (line.y2 - line.y1) / line.length;
    const cx = (line.x1 + line.x2) / 2,
      cy = (line.y1 + line.y2) / 2;
    const duplicate = kept.some((other) => {
      const vx = (other.x2 - other.x1) / other.length,
        vy = (other.y2 - other.y1) / other.length;
      if (Math.abs(ux * vx + uy * vy) < 0.985) return false;
      const od = Math.abs(-uy * (other.x1 - cx) + ux * (other.y1 - cy));
      const along = Math.abs(
        ((other.x1 + other.x2) / 2) * ux + ((other.y1 + other.y2) / 2) * uy - (cx * ux + cy * uy),
      );
      return (
        od <= Math.max(5, Number(options.mergeDistance) || 9) &&
        along <= (line.length + other.length) * 0.48
      );
    });
    if (!duplicate) kept.push(line);
    if (kept.length >= 150) break;
  }
  return kept;
}

export function convertDetectedWalls(
  lines: readonly TraceLine[],
  underlay: Pick<Underlay, 'x' | 'y' | 'width' | 'height'>,
  imageWidth: number,
  imageHeight: number,
  thickness: number = 180,
): DetectedWall[] {
  const sx = underlay.width / imageWidth,
    sy = underlay.height / imageHeight;
  return lines
    .map((line): DetectedWall => ({
      start: { x: Math.round(underlay.x + line.x1 * sx), y: Math.round(underlay.y + line.y1 * sy) },
      end: { x: Math.round(underlay.x + line.x2 * sx), y: Math.round(underlay.y + line.y2 * sy) },
      thickness: Number(thickness) || 180,
      height: 2800,
      type: 'partition',
      loadBearing: false,
      materialId: null,
    }))
    .filter((w) => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) >= 100);
}
