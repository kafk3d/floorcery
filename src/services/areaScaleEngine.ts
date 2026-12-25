export type AreaLabel = { squareMetres: number; ping: number | null };
export type Raster = Pick<ImageData, 'data' | 'width' | 'height'>;
export type LabelWord = { text?: string };
export type FootprintEstimate = {
  pixels: number;
  coverage: number;
  bounds: { left: number; right: number; top: number; bottom: number };
  method: 'row-envelope';
};
export type ScaleEstimate = {
  mmPerPixel: number;
  estimated: true;
  areas: number;
  totalSquareMetres: number;
  footprintPixels: number;
  coverage: number;
  uncertainty: string;
};

export function parseAreaLabels(text: string | null | undefined): AreaLabel[] {
  const s = String(text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[，]/g, ',')
    .replace(/[Ｏ〇]/g, '0');
  const out: AreaLabel[] = [];
  const re =
    /(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m\s*[²2]|㎡|m\s*\^\s*2)\s*(?:\/|／|\||\s)*\s*(?:(\d{1,3}(?:[.,]\d{1,2})?)\s*\u576a)?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(s))) {
    const squareMetres = Number(match[1].replace(',', '.'));
    const ping = match[2] ? Number(match[2].replace(',', '.')) : null;
    if (!(squareMetres >= 0.5 && squareMetres <= 300)) continue;
    const ratio = ping ? squareMetres / (ping * 3.305785) : 1;
    if (ping && Math.abs(ratio - 1) > 0.18) continue;
    out.push({ squareMetres, ping });
  }
  return out;
}
export function findAreaLabels(
  words: readonly LabelWord[] | null | undefined,
  rawText: string = '',
): AreaLabel[] {
  const blocks = [String(rawText || '')];

  for (const w of words || []) {
    if (w?.text) blocks.push(w.text);
  }
  const fromText = parseAreaLabels(blocks[0]);
  if (fromText.length >= 2) return fromText;
  const combined = parseAreaLabels(blocks.slice(1).join(' '));
  return combined.length > fromText.length ? combined : fromText;
}
function luminance(r: number, g: number, b: number): number {
  return (r * 299 + g * 587 + b * 114) / 1000;
}

export function estimateFootprintPixels(
  image: Raster | null | undefined,
): FootprintEstimate | null {
  if (!image?.data || image.width < 100 || image.height < 100) return null;
  const { width: w, height: h, data } = image;
  const samples: [number, number, number][] = [];
  for (const [x, y] of [
    [4, 4],
    [w - 5, 4],
    [4, h - 5],
    [w - 5, h - 5],
    [Math.round(w / 2), 4],
  ]) {
    const i = (y * w + x) * 4;
    samples.push([data[i], data[i + 1], data[i + 2]]);
  }
  const bg = [0, 1, 2].map((i) => samples.map((s) => s[i]).sort((a, b) => a - b)[2]);
  const rows: { y: number; left: number; right: number }[] = [];
  let valid = 0;
  for (let y = Math.round(h * 0.035); y < h * 0.94; y += 3) {
    const xs = [];
    for (let x = Math.round(w * 0.025); x < w * 0.975; x += 3) {
      const p = (y * w + x) * 4;
      const d =
        Math.abs(data[p] - bg[0]) + Math.abs(data[p + 1] - bg[1]) + Math.abs(data[p + 2] - bg[2]);
      if (d > 36 || luminance(data[p], data[p + 1], data[p + 2]) < 200) xs.push(x);
    }
    if (xs.length < Math.max(12, w * 0.035)) continue;

    let left = xs[Math.floor(xs.length * 0.02)],
      right = xs[Math.floor(xs.length * 0.98)];
    if (right - left < w * 0.16) continue;
    rows.push({ y, left, right });
    valid++;
  }
  if (rows.length < h / 3 / 5) return null;

  const widths = rows.map((r) => r.right - r.left).sort((a, b) => a - b);
  const typical = widths[Math.floor(widths.length * 0.6)];
  const usable = rows.filter((r) => r.right - r.left >= typical * 0.38);
  if (usable.length < (h * 0.18) / 3) return null;

  const pixels = usable.reduce((sum, r) => sum + (r.right - r.left) * 3, 0);
  const coverage = pixels / (w * h);
  return coverage > 0.16 && coverage < 0.86
    ? {
        pixels,
        coverage,
        bounds: {
          left: Math.min(...usable.map((r) => r.left)),
          right: Math.max(...usable.map((r) => r.right)),
          top: usable[0].y,
          bottom: usable[usable.length - 1].y,
        },
        method: 'row-envelope',
      }
    : null;
}
export function estimateScaleFromRoomAreas(
  image: Raster | null | undefined,
  labels: readonly Pick<AreaLabel, 'squareMetres'>[] | null | undefined,
): ScaleEstimate | null {
  if (!Array.isArray(labels) || labels.length < 3) return null;
  const area = labels.reduce((sum, l) => sum + l.squareMetres, 0);
  if (area < 12 || area > 1200) return null;
  const footprint = estimateFootprintPixels(image);
  if (!footprint) return null;

  const mmPerPixel = 1000 * Math.sqrt(area / footprint.pixels);
  if (!Number.isFinite(mmPerPixel) || mmPerPixel < 0.3 || mmPerPixel > 80) return null;
  return {
    mmPerPixel,
    estimated: true,
    areas: labels.length,
    totalSquareMetres: area,
    footprintPixels: footprint.pixels,
    coverage: footprint.coverage,
    uncertainty: 'Approximate ±15～25%，Depends on walls and unlabelled areas',
  };
}
