import { contractorBill } from '../estimates/contractorBill.ts';
import { createWorkPlan } from '../estimates/workPlan.ts';
import {
  isServicePoint,
  isWallMounted,
  centreHeight,
  serviceGroup,
  serviceGroupLabel,
} from '../furniture/models/serviceTypes.ts';
import { roomAt } from '../insights/geometry.ts';
import { toCsv } from './csv.ts';
import { systemTitle } from '../furniture/models/serviceSystems.ts';
import { levelProjects } from '../architecture/core/levels.ts';
import type { Project, ServiceSystem } from '../types/project.ts';
import type { CatalogItem } from '../types/catalog.ts';
import type { Translate } from '../types/editor.ts';
import type { BillRoom, ContractorBill } from '../estimates/contractorBill.ts';
import type { WorkPackage, WorkPlan } from '../estimates/workPlan.ts';
import type { CsvValue } from './csv.ts';

export type PackageSheet = { id: string; title: string; svg: string; folder?: string };
export type PackageFile = { name: string; content: string };
type SharedItem = Record<string, unknown>;
type ShareFloor = {
  furniture?: SharedItem[];
  rooms?: Record<string, SharedItem>;
  measures?: { a: unknown; b: unknown; label?: unknown }[];
  baseline?: { label: string };
  [key: string]: unknown;
};
type ShareLevel = {
  id: unknown;
  name: unknown;
  slab: unknown;
  elevation: unknown;
  content?: ShareFloor;
};
export type ShareableProject = ShareFloor & { levels?: ShareLevel[] };
type PointRow = { ref: string; point: string; room: string; height: number; system: string };
export type ContractorPackageOptions = {
  project: Project;
  catalog?: CatalogItem[];
  sheets?: PackageSheet[];
  t: Translate;
  locale?: string;
  title?: string;
  revision?: number | null;
  date?: Date;
  packageId?: string | null;
  includeProject?: boolean;
  roomLabel?: (name: string) => string;
};

export const packageLimitBytes = 40 * 1024 * 1024;
const sheetFiles: Readonly<Record<string, string>> = {
  proposed: '01-proposed-plan.svg',
  demolition: '02-demolition-plan.svg',
  construction: '03-new-work-plan.svg',
  services: '04-electrical-and-plumbing-plan.svg',
};
const sheetFile = (id: string): string => {
  const [, base, page] = String(id).match(/^(.*?)(?:-(\d+))?$/)!;
  if (!sheetFiles[base]) return `${id}.svg`;
  return page ? sheetFiles[base].replace(/\.svg$/, `-${page}.svg`) : sheetFiles[base];
};
const escape = (value: unknown): string =>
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
const rtl = new Set(['ar', 'fa', 'he', 'ur']);
const wellFormed = (text: unknown): string =>
  String(text).replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
const xmlSafe = (svg: string): string => wellFormed(svg).replaceAll('&nbsp;', '&#160;');
const round = (value: number, digits = 2): number => Number(Number(value || 0).toFixed(digits));
export const scopeHeaders = [
  'Ref',
  'Category',
  'Item',
  'Rooms',
  'Quantity',
  'Unit',
  'Unit price',
  'Amount',
  'Notes',
];
const pad = (value: number): string => String(value).padStart(2, '0');
const projectFields = [
  'layoutType',
  'furniture',
  'rooms',
  'architecture',
  'demolished',
  'measures',
  'finishes',
  'baseline',
  'archVersion',
  'levels',
  'activeLevelId',
];
const privateKey =
  /price|cost|amount|paid|money|currency|supplier|vendor|merchant|retail|owner|owned|offer|procure|purchase|order|sku|budget|receipt|invoice|url|href|note/i;
const furnitureText = new Set([
  'id',
  'type',
  'name',
  'catalogItemId',
  'representationId',
  'modelKey',
  'modelAssetId',
  'wallId',
  'groupId',
]);
const keepScalar = ([key, value]: [string, unknown]): boolean =>
  !privateKey.test(key) &&
  ((typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean');
function shareFurniture(item: SharedItem): SharedItem {
  return Object.fromEntries(
    Object.entries(item).filter(
      (entry) =>
        keepScalar(entry) ||
        (typeof entry[1] === 'string' && (furnitureText.has(entry[0]) || /color$/i.test(entry[0]))),
    ),
  );
}
function shareRoom(room: SharedItem): SharedItem {
  return Object.fromEntries(
    Object.entries(room).filter(
      (entry) =>
        keepScalar(entry) ||
        (typeof entry[1] === 'string' && ['name', 'mat', 'use'].includes(entry[0])),
    ),
  );
}
function shareFloor(copy: ShareFloor): ShareFloor {
  if (copy.furniture) copy.furniture = copy.furniture.map(shareFurniture);
  if (copy.rooms)
    copy.rooms = Object.fromEntries(
      Object.entries(copy.rooms).map(([id, room]) => [id, shareRoom(room)]),
    );
  if (copy.measures)
    copy.measures = copy.measures.map(({ a, b, label }) => ({
      a,
      b,
      ...(Number.isFinite(label) ? { label } : {}),
    }));
  if (copy.baseline) copy.baseline.label = '';
  return copy;
}
export function shareableProject(project: Project): ShareableProject {
  const copy = shareFloor(
    structuredClone(
      Object.fromEntries(
        projectFields
          .filter((key) => key in project)
          .map((key): [string, unknown] => [key, (project as Record<string, unknown>)[key]]),
      ),
    ) as ShareFloor,
  ) as ShareableProject;
  if (copy.levels)
    copy.levels = copy.levels.map((level) => {
      const { id, name, slab, elevation, content } = level;
      return Object.fromEntries(
        Object.entries({
          id,
          name,
          slab,
          elevation,
          content: content && shareFloor(content),
        }).filter(([, value]) => value !== undefined),
      ) as ShareLevel;
    });
  return copy;
}
function pointRows(
  project: Project,
  rooms: BillRoom[],
  catalog: CatalogItem[],
  t: Translate,
): PointRow[] {
  const systems = new Map<string | undefined, ServiceSystem>(
    (project.systems || []).map((system): [string, ServiceSystem] => [system.id, system]),
  );
  const floors = levelProjects(project);
  return floors
    .flatMap((floor) =>
      floor.project.furniture.filter(isServicePoint).map((item) => ({ item, levelId: floor.id })),
    )
    .map(({ item, levelId }, index) => ({
      ref: `E${pad(index + 1)}`,
      point: serviceGroupLabel(serviceGroup(item), t),
      room:
        roomAt(
          rooms.filter((room) => !room.levelId || room.levelId === levelId),
          { x: item.cx, y: item.cy },
        )?.name || '',
      height: isWallMounted(item) ? centreHeight(item) : Math.round(Number(item.elev) || 0),
      system: systems.has(item.system) ? systemTitle(systems.get(item.system)!) : '',
    }));
}
function table(
  headers: string[],
  rows: unknown[][],
  numeric: number[] = [],
  blank: number[] = [],
): string {
  const cls = (index: number): string =>
    [numeric.includes(index) && 'n', blank.includes(index) && 'blank'].filter(Boolean).join(' ');
  const attr = (index: number): string => (cls(index) ? ` class="${cls(index)}"` : '');
  return `<div class="wrap"><table><thead><tr>${headers.map((header, index) => `<th${attr(index)}>${escape(header)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr>${row.map((cell, index) => `<td${attr(index)}>${escape(cell)}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`;
}
const styles = `
@page{margin:14mm}body{font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#18181b;margin:0 auto;max-width:960px;padding:24px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;break-after:avoid}p{margin:4px 0}.muted{color:#6b6a64}
.wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;margin:6px 0 4px;break-inside:auto}th,td{border-bottom:1px solid #e7e5e0;padding:5px 6px;text-align:left;vertical-align:top}
th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#6b6a64}.n{text-align:right;font-variant-numeric:tabular-nums}
td.blank{min-width:90px;border-bottom:1px solid #a19f97}ol,ul{margin:4px 0 4px 18px;padding:0}.sheet{break-before:page;margin-top:24px}.sheet img{display:block;width:100%;height:auto;border:1px solid #e7e5e0}
.form td{height:28px}`;
export function buildContractorPackage({
  project,
  catalog = [],
  sheets = [],
  t,
  locale = 'en',
  title = 'Floor plan',
  revision = null,
  date = new Date(),
  packageId = null,
  includeProject = false,
  roomLabel = (name) => name,
}: ContractorPackageOptions): PackageFile[] {
  const { lines, quote, rooms } = contractorBill(project, { catalog, t, roomLabel, date });
  const plan = createWorkPlan(project, { catalog });
  const points = pointRows(project, rooms, catalog, t);
  const prepared = t('ui.package.prepared', {
    date: date.toLocaleDateString(locale),
    revision: revision ?? '—',
  });
  const packages = plan.packages.filter((item) => item.included);
  const schedule = (item: WorkPackage): string =>
    item.startDate ? `${item.startDate} – ${item.endDate}` : `${item.startDay}–${item.endDay}`;
  const quantity = ({ value, unit }: WorkPackage['quantity']): string =>
    unit === 'rooms'
      ? t('ui.work.unit.rooms', { value })
      : unit === 'items'
        ? t('ui.work.unit.items', { value })
        : unit === 'points'
          ? t('ui.work.unit.points', { value })
          : `${round(value, 1)} ${unit === 'm2' ? 'm²' : unit}`;
  const roomName = (id: string): string => rooms.find((room) => room.id === id)?.name || id;
  const hasPhases = sheets.some((sheet) => ['demolition', 'construction'].includes(sheet.id));
  const html = `<!doctype html><html lang="${escape(locale)}"${rtl.has(locale.split('-')[0]) ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(t('ui.package.title'))} · ${escape(title)}</title><style>${styles}</style></head><body>
<h1>${escape(t('ui.package.title'))}</h1><p><strong>${escape(title)}</strong></p><p class="muted">${escape(prepared)}</p>${packageId ? `<p class="muted">${escape(t('ui.package.id', { id: packageId }))}</p>` : ''}<p>${escape(t('ui.package.intro'))}</p>
<h2>${escape(t('ui.package.instructions'))}</h2><ol>${[1, 2, 3, 4, 5].map((index) => `<li>${escape(t(`ui.package.instructions.${index}`))}</li>`).join('')}</ol>
<h2>${escape(t('ui.package.scope'))}</h2>${table(
    [
      t('ui.package.ref'),
      t('ui.package.category'),
      t('ui.package.item'),
      t('ui.package.rooms'),
      t('ui.package.quantity'),
      t('ui.package.unit'),
      t('ui.package.price'),
      t('ui.package.amount'),
    ],
    lines.map((line) => [
      line.ref,
      line.categoryLabel,
      line.item,
      line.rooms,
      line.quantity,
      line.unitLabel,
      '',
      '',
    ]),
    [4],
    [6, 7],
  )}
<table class="form"><tbody><tr><th>${escape(t('ui.package.total'))}</th><td class="blank"></td></tr></tbody></table>
<h2>${escape(t('ui.package.room.summary'))}</h2>${table(
    [
      t('ui.package.room'),
      t('ui.package.floor'),
      t('ui.package.paint'),
      t('ui.package.tiles'),
      t('ui.package.skirting'),
    ],
    quote.renovation!.rooms.map((room) => [
      roomLabel(room.name),
      round(room.floorM2),
      round(room.wallPaintM2),
      round(room.wallTileM2),
      round(room.skirtingM),
    ]),
    [1, 2, 3, 4],
  )}
${
  points.length
    ? `<h2>${escape(t('ui.package.points'))}</h2>${table(
        [
          t('ui.package.ref'),
          t('ui.package.point'),
          t('ui.package.room'),
          t('ui.package.height'),
          t('ui.package.system'),
        ],
        points.map((point) => [point.ref, point.point, point.room, point.height, point.system]),
        [3],
      )}`
    : ''
}
${
  packages.length
    ? `<h2>${escape(t('ui.package.plan'))}</h2>${table(
        [
          t('ui.package.item'),
          t('ui.package.quantity'),
          t('ui.package.duration'),
          t('ui.package.when'),
          t('ui.package.rooms'),
        ],
        packages.map((item) => [
          t(`ui.work.package.${item.id}`),
          quantity(item.quantity),
          item.durationDays,
          schedule(item),
          item.rooms.map(roomName).join(', '),
        ]),
        [2],
      )}`
    : ''
}
<h2>${escape(t('ui.package.notes'))}</h2><ul><li>${escape(t('ui.package.note.quantities'))}</li><li>${escape(t('ui.package.note.duration'))}</li>${points.length ? `<li>${escape(t('ui.package.note.heights.centre'))}</li>` : ''}${hasPhases ? '' : `<li>${escape(t('ui.package.no.phases'))}</li>`}</ul>
<h2>${escape(t('ui.package.form'))}</h2><table class="form"><tbody><tr><th>${escape(t('ui.package.form.name'))}</th><td class="blank"></td></tr><tr><th>${escape(t('ui.package.form.date'))}</th><td class="blank"></td></tr><tr><th>${escape(t('ui.package.form.valid'))}</th><td class="blank"></td></tr></tbody></table>
${sheets.length ? `<h2>${escape(t('ui.package.drawings'))}</h2>` : ''}${sheets
    .map(
      (sheet) =>
        `<section class="sheet"><h2>${escape(sheet.title)}</h2><img alt="${escape(sheet.title)}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(xmlSafe(sheet.svg))}"></section>`,
    )
    .join('')}
</body></html>`;
  const files: PackageFile[] = [
    { name: 'quote-request.html', content: html },
    {
      name: 'scope.csv',
      content: toCsv([
        scopeHeaders,
        ...lines.map((line) => [
          line.ref,
          line.categoryLabel,
          line.item,
          line.rooms,
          line.quantity,
          line.unitLabel,
          '',
          '',
          '',
        ]),
        ['Total', '', '', '', '', '', '', '', ''],
        [],
        ...(packageId ? [['Package', packageId]] : []),
        ['Generated', date.toISOString()],
        ...(revision !== null && revision !== undefined ? [['Revision', revision]] : []),
      ]),
    },
    {
      name: 'rooms.csv',
      content: toCsv([
        [
          'Room',
          'Use',
          'Floor m2',
          'Wall paint m2',
          'Wall tiles m2',
          'Skirting m',
          'Doors',
          'Windows',
        ],
        ...quote.renovation!.rooms.map((room) => [
          roomLabel(room.name),
          room.use || '',
          round(room.floorM2),
          round(room.wallPaintM2),
          round(room.wallTileM2),
          round(room.skirtingM),
          room.doors,
          room.windows,
        ]),
      ]),
    },
    {
      name: 'work-plan.csv',
      content: toCsv([
        [
          'Package',
          'Quantity',
          'Unit',
          'Working days',
          'Start day',
          'End day',
          'Start date',
          'End date',
          'Rooms',
        ],
        ...packages.map((item) => [
          t(`ui.work.package.${item.id}`),
          round(item.quantity.value),
          item.quantity.unit,
          item.durationDays,
          item.startDay,
          item.endDay,
          item.startDate || '',
          item.endDate || '',
          item.rooms.map(roomName).join(', '),
        ]),
      ]),
    },
    ...(points.length
      ? [
          {
            name: 'services.csv',
            content: toCsv([
              ['Ref', 'Point', 'Room', 'Height above floor mm', 'System'],
              ...points.map((point) => [
                point.ref,
                point.point,
                point.room,
                point.height,
                point.system,
              ]),
            ]),
          },
        ]
      : []),
    ...sheets.map((sheet) => ({
      name: `drawings/${sheet.folder || ''}${sheetFile(sheet.id)}`,
      content: `<?xml version="1.0" encoding="UTF-8"?>\n${xmlSafe(sheet.svg)}`,
    })),
    {
      name: 'README.txt',
      content: [
        `${t('ui.package.title')} · ${title}`,
        prepared,
        packageId ? t('ui.package.id', { id: packageId }) : '',
        '',
        t('ui.package.intro'),
        t('ui.package.instructions.5'),
        '',
        'quote-request.html, scope.csv, rooms.csv, work-plan.csv',
        points.length ? 'services.csv' : '',
        sheets.length
          ? `drawings/: ${sheets.map((sheet) => `${sheet.folder || ''}${sheetFile(sheet.id)}`).join(', ')}`
          : '',
        includeProject ? 'project.floorcery.json' : '',
        '',
        'Floorcery · https://floorcery.app',
      ]
        .filter((line, index, all) => line || all[index - 1])
        .join('\r\n'),
    },
    ...(includeProject
      ? [
          {
            name: 'project.floorcery.json',
            content: JSON.stringify(shareableProject(project), null, 2),
          },
        ]
      : []),
  ];
  const bytes = files.reduce((sum, file) => sum + new TextEncoder().encode(file.content).length, 0);
  if (bytes > packageLimitBytes) throw new Error('The contractor package is too large.');
  return files;
}
