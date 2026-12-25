import type { Pair, Site } from '../types/project.ts';

export const papers = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  Letter: [215.9, 279.4],
  Tabloid: [279.4, 431.8],
};
export const scales = [20, 25, 50, 75, 100, 150, 200, 250, 500, 1000];

export type PaperName = keyof typeof papers;
export type Orientation = 'portrait' | 'landscape';
export type PrintPhase = 'proposed' | 'demolition' | 'construction' | 'services';
export type Box = { x: number; y: number; width: number; height: number };
export type Frame = {
  width: number;
  height: number;
  inner: Box;
  side: 'bottom' | 'right';
  panel: Box;
  drawing: Box;
};
export type SheetCandidate = {
  orientation: Orientation;
  frame: Frame;
  scale: number;
  fits: boolean;
};
export type ScheduleRow = string[];
export type TitleField = [label: string, value: string, strong?: boolean];
export type PrintLabels = {
  project: string;
  location: string;
  scale: string;
  sheet: string;
  date: string;
  drawn: string;
  level: string;
  schedule: string;
  area: string;
  landscape: string;
  portrait: string;
  drawing: string;
  demolition: string;
  construction: string;
  legendRemove: string;
  legendNew: string;
  services: string;
  servicesSchedule: string;
  servicesTotal: string;
  continued: string;
  page: string;
};
export type PrintSource = {
  title: string;
  bounds: Box;
  layers: {
    rooms: string;
    voids?: string;
    walls: string;
    openings: string;
    furniture: string;
    furnitureOpenings?: string;
    labels: string;
    dimensions: string;
    measures: string;
  };
  rooms: ScheduleRow[];
  total: string;
  level?: { name: string } | null;
  site?: Pick<Site, 'north'> | null;
  phase?: Partial<Record<PrintPhase, string>> | null;
  services?: { markup: string; schedule: ScheduleRow[]; total: string } | null;
};
export type PrintOptions = {
  paper: PaperName;
  orientation: Orientation | 'auto';
  scale: number | 'auto';
  furniture: boolean;
  dimensions: boolean;
  roomLabels: boolean;
  schedule: boolean;
  north: boolean;
  title: string;
  subtitle: string;
  phase: PrintPhase;
  labels: PrintLabels;
  date: string;
};
export type PrintSheet = {
  svg: string;
  pages: string[];
  scale: number;
  fits: boolean;
  orientation: Orientation;
  width: number;
  height: number;
};

const MARGIN = 10;
const GAP = 6;

const esc = (value: string | number | null | undefined): string =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const fixed = (value: number): number => Number(value.toFixed(2));

export function sheetSize(paper: PaperName, orientation: Orientation): Pair {
  const [short, long] = papers[paper] || papers.A4;
  return orientation === 'portrait' ? [short, long] : [long, short];
}

export function layout(paper: PaperName, orientation: Orientation): Frame {
  const [width, height] = sheetSize(paper, orientation);
  const inner = { x: MARGIN, y: MARGIN, width: width - MARGIN * 2, height: height - MARGIN * 2 };
  if (orientation === 'portrait') {
    const band = Math.min(64, inner.height * 0.24);
    return {
      width,
      height,
      inner,
      side: 'bottom',
      panel: { x: inner.x, y: inner.y + inner.height - band, width: inner.width, height: band },
      drawing: {
        x: inner.x + GAP,
        y: inner.y + GAP,
        width: inner.width - GAP * 2,
        height: inner.height - band - GAP * 2,
      },
    };
  }
  const column = Math.min(86, Math.max(62, inner.width * 0.24));
  return {
    width,
    height,
    inner,
    side: 'right',
    panel: { x: inner.x + inner.width - column, y: inner.y, width: column, height: inner.height },
    drawing: {
      x: inner.x + GAP,
      y: inner.y + GAP,
      width: inner.width - column - GAP * 2,
      height: inner.height - GAP * 2,
    },
  };
}

export function fitsAt(bounds: Box, area: Box, scale: number): boolean {
  return bounds.width / scale <= area.width + 0.01 && bounds.height / scale <= area.height + 0.01;
}

export function pickScale(bounds: Box, area: Box): number {
  return scales.find((scale) => fitsAt(bounds, area, scale)) ?? scales.at(-1)!;
}

export function resolveSheet(
  bounds: Box,
  options: Pick<PrintOptions, 'paper' | 'orientation' | 'scale'>,
): SheetCandidate {
  const orientations: Orientation[] =
    options.orientation === 'portrait' || options.orientation === 'landscape'
      ? [options.orientation]
      : bounds.width >= bounds.height
        ? ['landscape', 'portrait']
        : ['portrait', 'landscape'];
  const candidates = orientations.map((orientation) => {
    const frame = layout(options.paper, orientation);
    const scale = options.scale === 'auto' ? pickScale(bounds, frame.drawing) : options.scale;
    return { orientation, frame, scale, fits: fitsAt(bounds, frame.drawing, scale) };
  });
  return candidates.reduce((best, candidate) =>
    (candidate.fits && !best.fits) || (candidate.fits === best.fits && candidate.scale < best.scale)
      ? candidate
      : best,
  );
}

function scaleBar(x: number, y: number, maxLength: number, scale: number): string {
  const metres = [10, 5, 2, 1, 0.5].find((value) => (value * 1000) / scale <= maxLength) ?? 0.5;
  const length = (metres * 1000) / scale,
    parts = 4,
    part = length / parts;
  let markup = '';
  for (let i = 0; i < parts; i++)
    markup += `<rect x="${fixed(x + i * part)}" y="${y}" width="${fixed(part)}" height="1.6" fill="${i % 2 ? '#fff' : '#111'}" stroke="#111" stroke-width="0.2"/>`;
  markup += `<text x="${x}" y="${y + 4.6}" class="t-small">0</text><text x="${fixed(x + length)}" y="${y + 4.6}" class="t-small" text-anchor="end">${metres} m</text>`;
  return markup;
}

function northArrow(cx: number, cy: number, north: number): string {
  return `<g transform="translate(${fixed(cx)} ${fixed(cy)}) rotate(${fixed(north)})"><circle r="6" fill="none" stroke="#111" stroke-width="0.25"/><path d="M0 -5.2 L2.6 3.4 L0 1.8 L-2.6 3.4 Z" fill="#111"/><text y="-7.2" text-anchor="middle" class="t-label" transform="rotate(${fixed(-north)} 0 -8.4)">N</text></g>`;
}

const ROW = 4.2;
const clip = (value: string, width: number, size: number): string => {
  const text = String(value ?? ''),
    max = Math.max(4, Math.floor(width / (size * 0.52)));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};
function scheduleRow(
  x: number,
  y: number,
  width: number,
  [name, value, kind]: ScheduleRow,
  rule: boolean = true,
): string {
  const indent = kind === 'item' ? 2.4 : 0,
    numeric = value ? 10 : 0;
  const size = kind === 'note' ? 2.2 : 2.6,
    cls = kind === 'heading' ? 't-strong' : kind === 'note' ? 't-small t-note' : 't-body';
  let markup =
    kind === 'heading' && rule
      ? `<line x1="${x}" y1="${fixed(y - 3.3)}" x2="${fixed(x + width)}" y2="${fixed(y - 3.3)}" stroke="#bbb" stroke-width="0.15"/>`
      : '';
  markup += `<text x="${fixed(x + indent)}" y="${fixed(y)}" class="${cls}">${esc(clip(name, width - indent - numeric, size))}</text>`;
  if (value)
    markup += `<text x="${fixed(x + width)}" y="${fixed(y)}" class="${kind === 'heading' ? 't-strong' : 't-body'} t-num" text-anchor="end">${esc(value)}</text>`;
  return markup;
}
function scheduleTotal(
  x: number,
  y: number,
  width: number,
  total: string,
  labels: PrintLabels,
): string {
  return `<line x1="${x}" y1="${fixed(y - 3.4)}" x2="${fixed(x + width)}" y2="${fixed(y - 3.4)}" stroke="#111" stroke-width="0.2"/><text x="${x}" y="${fixed(y)}" class="t-strong">${esc(labels.area)}</text><text x="${fixed(x + width)}" y="${fixed(y)}" class="t-strong t-num" text-anchor="end">${esc(total)}</text>`;
}
const opensGroup = (row: ScheduleRow | null | undefined): boolean =>
  row?.[2] === 'heading' || row?.[2] === 'note';
export function scheduleCapacity(height: number): number {
  return Math.max(0, Math.floor((height - 12) / ROW));
}
function schedule(
  x: number,
  y: number,
  width: number,
  height: number,
  rows: ScheduleRow[],
  total: string,
  labels: PrintLabels,
  more: number = 0,
): string {
  const visible = more ? rows : rows.slice(0, scheduleCapacity(height));
  let markup = `<text x="${x}" y="${y + 3}" class="t-label">${esc(labels.schedule)}</text><line x1="${x}" y1="${y + 5}" x2="${fixed(x + width)}" y2="${y + 5}" stroke="#111" stroke-width="0.25"/>`;
  visible.forEach((row, i) => {
    markup += scheduleRow(x, y + 9 + i * ROW, width, row, i > 0);
  });
  const endY = fixed(y + 9 + visible.length * ROW + 1.4);
  markup += more
    ? `<text x="${x}" y="${endY}" class="t-small t-note">${esc(
        `${labels.continued || '…'} → ${String(labels.page || '')
          .replace('{page}', 2 as unknown as string)
          .replace('{pages}', (more + 1) as unknown as string)}`,
      )}</text>`
    : scheduleTotal(x, endY, width, total, labels);
  return markup;
}
function continuationSheets(
  frame: Frame,
  rows: ScheduleRow[],
  total: string,
  labels: PrintLabels,
  title: string,
): string[] {
  const pad = 6,
    columnGap = 8,
    top = frame.inner.y + 16;
  const columns = Math.max(
    1,
    Math.floor((frame.inner.width - pad * 2 + columnGap) / (88 + columnGap)),
  );
  const columnWidth = (frame.inner.width - pad * 2 - columnGap * (columns - 1)) / columns;
  const perColumn = Math.max(
    1,
    Math.floor((frame.inner.y + frame.inner.height - pad - top - 6) / ROW),
  );
  const perPage = perColumn * columns,
    entries: (ScheduleRow | null)[] = [...rows, null],
    pages: (ScheduleRow | null)[][] = [];
  for (let start = 0; start < entries.length;) {
    let end = Math.min(entries.length, start + perPage);
    while (end < entries.length && end - start > 1 && opensGroup(entries[end - 1])) end--;
    pages.push(entries.slice(start, end));
    start = end;
  }
  return pages.map((pageRows, pageIndex) => {
    let markup = `<text x="${frame.inner.x + pad}" y="${frame.inner.y + 9}" class="t-title">${esc(labels.schedule)}</text><text x="${fixed(frame.inner.x + frame.inner.width - pad)}" y="${frame.inner.y + 9}" class="t-small" text-anchor="end">${esc(
      [
        title,
        labels.continued,
        String(labels.page || '')
          .replace('{page}', (pageIndex + 2) as unknown as string)
          .replace('{pages}', (pages.length + 1) as unknown as string),
      ]
        .filter(Boolean)
        .join(' · '),
    )}</text><line x1="${frame.inner.x + pad}" y1="${frame.inner.y + 12}" x2="${fixed(frame.inner.x + frame.inner.width - pad)}" y2="${frame.inner.y + 12}" stroke="#111" stroke-width="0.25"/>`;
    pageRows.forEach((row, index) => {
      const column = Math.floor(index / perColumn),
        x = frame.inner.x + pad + column * (columnWidth + columnGap),
        y = top + (index % perColumn) * ROW;
      markup += row
        ? scheduleRow(x, y, columnWidth, row, index % perColumn > 0)
        : scheduleTotal(x, y + 1.4, columnWidth, total, labels);
    });
    return sheetSvg(frame, markup);
  });
}
function titleBlock(
  x: number,
  y: number,
  width: number,
  height: number,
  fields: TitleField[],
): string {
  const rows = fields.length,
    rowHeight = height / rows;
  let markup = `<rect x="${x}" y="${y}" width="${fixed(width)}" height="${fixed(height)}" fill="#fff" stroke="#111" stroke-width="0.35"/>`;
  fields.forEach(([label, value, strong], i) => {
    const top = y + i * rowHeight;
    if (i)
      markup += `<line x1="${x}" y1="${fixed(top)}" x2="${fixed(x + width)}" y2="${fixed(top)}" stroke="#111" stroke-width="0.2"/>`;
    markup += `<text x="${x + 2}" y="${fixed(top + 2.9)}" class="t-label">${esc(label)}</text><text x="${x + 2}" y="${fixed(top + rowHeight - 1.6)}" class="${strong ? 't-title' : 't-body'}">${esc(value)}</text>`;
  });
  return markup;
}

const theme = `
.fc-sheet text{font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;fill:#111}
.fc-sheet .t-label{font-size:2.1px;letter-spacing:.12px;text-transform:uppercase;fill:#555}
.fc-sheet .t-small{font-size:2.2px}
.fc-sheet .t-body{font-size:2.6px}
.fc-sheet .t-strong{font-size:2.6px;font-weight:700}
.fc-sheet .t-title{font-size:3.8px;font-weight:700}
.fc-sheet .t-num{font-variant-numeric:tabular-nums}
.fc-sheet .t-note{fill:#555}
.fc-plan *{filter:none!important}
.fc-plan [pointer-events="all"][fill="transparent"]{display:none!important}
.fc-plan .l-rooms polygon{fill:#fff!important;stroke:none!important}
.fc-plan .l-rooms rect{fill:#fff!important;stroke:#111!important;stroke-width:.5px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-walls rect,.fc-plan .l-walls polygon{fill:#111!important;stroke:none!important}
.fc-plan .l-walls [fill="#8a8378"]{fill:url(#fc-hatch)!important;stroke:#111!important;stroke-width:.6px!important;vector-effect:non-scaling-stroke}
.fc-plan.phase-construction .l-walls *{fill:#111!important;stroke:none!important}
.fc-plan .l-walls [fill="#e9e3d8"]{fill:#fff!important;stroke:#777!important;stroke-width:.5px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-walls [fill^="rgba"]{fill:none!important;stroke:#888!important;stroke-dasharray:4 3;stroke-width:.5px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-open rect,.fc-plan .l-open polygon{fill:#fff!important;stroke:#111!important;stroke-width:.6px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-open line,.fc-plan .l-open path,.fc-plan .l-open polyline{fill:none!important;stroke:#111!important;stroke-width:.6px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-open text{fill:#111!important;stroke:none!important}
.fc-plan .l-furn *{fill:#fff!important;stroke:#777!important;stroke-width:.4px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-furn [data-type^="door"] *,.fc-plan .l-furn [data-type^="window"] *{stroke:#111!important;stroke-width:.6px!important}
.fc-plan .l-furn [data-type^="door"] path{fill:none!important}
.fc-plan .l-furn text{fill:#666!important;stroke:none!important}
.fc-plan .l-furn .svc *{fill:none!important;stroke:#111!important;stroke-width:.9px!important}
.fc-plan .l-furn .svc .svc-body{fill:#fff!important}
.fc-plan .l-furn .svc .svc-solid{fill:#111!important;stroke:none!important}
.fc-plan .l-furn .svc text{fill:#111!important;stroke:none!important}
.fc-plan .l-furn .svc .svc-hit{fill:transparent!important;stroke:none!important}
.fc-plan .l-furn .stair *{fill:none!important;stroke:#111!important;stroke-width:.35px!important}
.fc-plan .l-furn .stair .stair-body{fill:#fff!important;stroke:#111!important;stroke-width:.5px!important}
.fc-plan .l-furn .stair .stair-cut{stroke-width:.5px!important}
.fc-plan .l-furn .stair .stair-rail{stroke-width:.25px!important}
.fc-plan .l-furn .stair .stair-walk{stroke-width:.4px!important}
.fc-plan .l-furn .stair .stair-walk-head,.fc-plan .l-furn .stair .stair-walk-start{fill:#111!important;stroke:#111!important}
.fc-plan .l-furn .stair .stair-opening{stroke-width:.3px!important}
.fc-plan .l-furn .stair text{fill:#111!important;stroke:#fff!important;stroke-width:.25px!important;paint-order:stroke}
.fc-plan.no-furniture .l-furn .furn:not([data-type^="door"]):not([data-type^="window"]){display:none}
.fc-plan .l-labels text{fill:#555!important;stroke:#fff!important;opacity:1!important}
.fc-plan .l-labels text[font-weight]{fill:#111!important}
.fc-plan .l-marks path{stroke:#111!important;stroke-width:.6px!important}
.fc-plan .l-marks text{fill:#111!important;stroke:#fff;stroke-width:45px;paint-order:stroke;stroke-linejoin:round}
.fc-plan .l-dims line,.fc-plan .l-dims path,.fc-plan .l-measure line,.fc-plan .l-measure path{stroke:#111!important;stroke-width:.5px!important;vector-effect:non-scaling-stroke}
.fc-plan .l-dims text,.fc-plan .l-measure text{fill:#111!important;stroke:none!important}
`;

export const hatchPattern =
  '<pattern id="fc-hatch" patternUnits="userSpaceOnUse" width="90" height="90" patternTransform="rotate(45)"><rect width="90" height="90" fill="#fff"/><line x1="0" y1="0" x2="0" y2="90" stroke="#111" stroke-width="14"/></pattern>';
const editorLayers = {
  rooms: '#gRooms',
  walls: '#gWalls',
  open: '#gOpen',
  furn: '#gFurn',
  labels: '#gLabels',
  marks: '#gOpen .entry-mark',
  dims: '#gDims',
  measure: '#gMeasure',
};
export const printViewCss = [
  ...theme
    .trim()
    .split('\n')
    .filter((rule) => rule.startsWith('.fc-plan ') && !rule.startsWith('.fc-plan.'))
    .map((rule) =>
      rule
        .replaceAll(
          /\.fc-plan \.l-(\w+)/g,
          (_: string, layer: keyof typeof editorLayers) =>
            `#stage.print-view ${editorLayers[layer]}`,
        )
        .replaceAll('.fc-plan *', '#stage.print-view #plan *'),
    ),
  '#stage.print-view,#stage.print-view #plan{background:#fff!important}',
  '#stage.print-view #gGrid{display:none}',
].join('\n');
export function buildPrintSheet(source: PrintSource, options: PrintOptions): PrintSheet {
  const bounds = source.bounds,
    sheet = resolveSheet(bounds, options),
    { frame, scale } = sheet,
    labels = options.labels;
  const width = bounds.width / scale,
    height = bounds.height / scale;
  const x = frame.drawing.x + (frame.drawing.width - width) / 2,
    y = frame.drawing.y + (frame.drawing.height - height) / 2;

  const marks: string[] =
    (source.layers.openings || '').match(/<g class="entry-mark">[\s\S]*?<\/g>/g) || [];
  const openings = marks.reduce(
    (markup, mark) => markup.replace(mark, ''),
    source.layers.openings || '',
  );
  const phase =
    source.phase && ['demolition', 'construction'].includes(options.phase)
      ? (options.phase as 'demolition' | 'construction')
      : null;
  const demolition = phase === 'demolition';
  const services = options.phase === 'services' && source.services ? source.services : null;
  const planClass = [
    'fc-plan',
    !options.furniture && 'no-furniture',
    phase === 'construction' && 'phase-construction',
  ]
    .filter(Boolean)
    .join(' ');
  const layers = [
    ['rooms', source.layers.rooms],
    ['voids', source.layers.voids],
    ['walls', demolition ? '' : source.layers.walls],
    ['open', demolition ? '' : openings],
    ['phase', phase ? source.phase![phase] : services ? services.markup : ''],
    [
      'furn',
      demolition || services
        ? ''
        : options.furniture
          ? source.layers.furniture
          : source.layers.furnitureOpenings || '',
    ],
    ['labels', options.roomLabels ? source.layers.labels : ''],
    ['marks', demolition ? '' : marks.join('')],
    ['dims', options.dimensions ? source.layers.dimensions : ''],
    ['measure', options.dimensions ? source.layers.measures : ''],
  ]
    .map(([name, markup]) => `<g class="l-${name}">${markup || ''}</g>`)
    .join('');
  const panel = frame.panel,
    pad = 4;
  const fields: TitleField[] = [
    [labels.project, options.title || '—', true],
    [labels.location, options.subtitle || '—'],
    ...(source.level ? [[labels.level, source.level.name] as TitleField] : []),
    ...(phase || services ? [[labels.drawing, labels[phase || 'services']] as TitleField] : []),
    [labels.scale, `1:${scale}`],
    [labels.sheet, `${options.paper} ${labels[sheet.orientation] || ''}`.trim()],
    [labels.date, options.date],
    [labels.drawn, 'floorcery.app'],
  ];
  const rows = (services ? services.schedule : source.rooms) || [],
    total = services ? services.total : source.total,
    scheduleLabels = services
      ? { ...labels, schedule: labels.servicesSchedule, area: labels.servicesTotal }
      : labels;
  let extra: string[] = [];
  const listing = (x: number, top: number, width: number, height: number): string => {
    const room = scheduleCapacity(height);
    if (rows.length <= room) return schedule(x, top, width, height, rows, total, scheduleLabels);
    let cut = Math.max(0, room - 1);
    while (cut > 1 && opensGroup(rows[cut - 1])) cut--;
    extra = continuationSheets(frame, rows.slice(cut), total, scheduleLabels, options.title);
    return schedule(x, top, width, height, rows.slice(0, cut), total, scheduleLabels, extra.length);
  };
  let side = '';
  if (frame.side === 'right') {
    const blockHeight = 66;
    side += titleBlock(
      panel.x,
      panel.y + panel.height - blockHeight,
      panel.width,
      blockHeight,
      fields,
    );
    let cursor = panel.y + pad;
    if (options.north && source.site) {
      side += northArrow(panel.x + panel.width - 10, cursor + 8, source.site.north || 0);
    }
    side += `<text x="${panel.x + pad}" y="${cursor + 4}" class="t-label">${esc(labels.scale)} 1:${scale}</text>`;
    side += scaleBar(
      panel.x + pad,
      cursor + 7,
      panel.width - pad * 2 - (options.north && source.site ? 18 : 0),
      scale,
    );
    cursor += 20;
    if (options.schedule)
      side += listing(
        panel.x + pad,
        cursor,
        panel.width - pad * 2,
        panel.y + panel.height - blockHeight - cursor - pad,
      );
    side = `<line x1="${panel.x}" y1="${panel.y}" x2="${panel.x}" y2="${panel.y + panel.height}" stroke="#111" stroke-width="0.35"/>${side}`;
  } else {
    const blockWidth = Math.min(92, panel.width * 0.46);
    side += titleBlock(
      panel.x + panel.width - blockWidth,
      panel.y,
      blockWidth,
      panel.height,
      fields,
    );
    const left = panel.x + pad,
      leftWidth = panel.width - blockWidth - pad * 2;
    side += `<text x="${left}" y="${panel.y + 5}" class="t-label">${esc(labels.scale)} 1:${scale}</text>`;
    side += scaleBar(left, panel.y + 8, Math.min(60, leftWidth - 18), scale);
    if (options.north && source.site)
      side += northArrow(left + leftWidth - 8, panel.y + 9, source.site.north || 0);
    if (options.schedule) side += listing(left, panel.y + 18, leftWidth, panel.height - 20);
    side = `<line x1="${panel.x}" y1="${panel.y}" x2="${panel.x + panel.width}" y2="${panel.y}" stroke="#111" stroke-width="0.35"/>${side}`;
  }
  if (phase) {
    const lx = frame.drawing.x + 3,
      ly = frame.drawing.y + 3;
    side += demolition
      ? `<rect x="${lx}" y="${ly}" width="8" height="3" fill="#fff" stroke="#111" stroke-width="0.35" stroke-dasharray="1.2 0.8"/><text x="${lx + 10}" y="${ly + 2.6}" class="t-small">${esc(labels.legendRemove)}</text>`
      : `<rect x="${lx}" y="${ly}" width="8" height="3" fill="url(#fc-new-key)" stroke="#111" stroke-width="0.35"/><text x="${lx + 10}" y="${ly + 2.6}" class="t-small">${esc(labels.legendNew)}</text>`;
  }
  const svg = sheetSvg(
    frame,
    `<svg x="${fixed(frame.drawing.x)}" y="${fixed(frame.drawing.y)}" width="${fixed(frame.drawing.width)}" height="${fixed(frame.drawing.height)}" overflow="hidden"><svg x="${fixed(x - frame.drawing.x)}" y="${fixed(y - frame.drawing.y)}" width="${fixed(width)}" height="${fixed(height)}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}" class="${planClass}" overflow="hidden">${layers}</svg></svg>${side}`,
  );
  return {
    svg,
    pages: [svg, ...extra],
    scale,
    fits: sheet.fits,
    orientation: sheet.orientation,
    width: frame.width,
    height: frame.height,
  };
}
function sheetSvg(frame: Frame, content: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" class="fc-sheet" width="${fixed(frame.width)}mm" height="${fixed(frame.height)}mm" viewBox="0 0 ${fixed(frame.width)} ${fixed(frame.height)}"><style>${theme}</style><defs>${hatchPattern}<pattern id="fc-new" patternUnits="userSpaceOnUse" width="120" height="120" patternTransform="rotate(-45)"><rect width="120" height="120" fill="#fff"/><line x1="0" y1="0" x2="0" y2="120" stroke="#111" stroke-width="12"/></pattern><pattern id="fc-new-key" patternUnits="userSpaceOnUse" width="1.2" height="1.2" patternTransform="rotate(-45)"><rect width="1.2" height="1.2" fill="#fff"/><line x1="0" y1="0" x2="0" y2="1.2" stroke="#111" stroke-width="0.25"/></pattern></defs><rect width="${fixed(frame.width)}" height="${fixed(frame.height)}" fill="#fff"/><rect x="${frame.inner.x}" y="${frame.inner.y}" width="${fixed(frame.inner.width)}" height="${fixed(frame.inner.height)}" fill="none" stroke="#111" stroke-width="0.5"/>${content}</svg>`;
}

export function printLabels(t: (key: string) => string): PrintLabels {
  return {
    project: t('ui.print.field.project'),
    location: t('ui.print.field.location'),
    scale: t('ui.print.field.scale'),
    sheet: t('ui.print.field.sheet'),
    date: t('ui.print.field.date'),
    drawn: t('ui.print.field.drawn'),
    level: t('ui.print.field.level'),
    schedule: t('ui.print.schedule'),
    area: t('ui.print.field.area'),
    landscape: t('ui.print.landscape'),
    portrait: t('ui.print.portrait'),
    drawing: t('ui.print.phase'),
    demolition: t('ui.print.phase.demolition'),
    construction: t('ui.print.phase.construction'),
    legendRemove: t('ui.print.legend.remove'),
    legendNew: t('ui.print.legend.new'),
    services: t('ui.print.phase.services'),
    servicesSchedule: t('ui.print.services.schedule'),
    servicesTotal: t('ui.print.services.total'),
    continued: t('ui.print.continued'),
    page: t('ui.print.page'),
  };
}
export function printDocument(sheet: PrintSheet, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:${fixed(sheet.width)}mm ${fixed(sheet.height)}mm;margin:0}html,body{margin:0;padding:0;background:#fff}body>svg{display:block;width:${fixed(sheet.width)}mm;height:${fixed(sheet.height)}mm;break-after:page}body>svg:last-child{break-after:auto}</style></head><body>${(sheet.pages || [sheet.svg]).join('')}</body></html>`;
}
