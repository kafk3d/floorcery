import { toCsv } from '../export/csv.ts';
import type { CsvValue } from '../export/csv.ts';
import { readZip } from '../export/zip.ts';
import type { ZipEntry, ZipFile } from '../export/zip.ts';
import { sanitizeProjectStrings, validateProject } from '../services/projectValidation.ts';
import type { UnvalidatedProject } from '../services/projectValidation.ts';
import { projectRooms } from '../insights/geometry.ts';
import { levelProjects } from '../architecture/core/levels.ts';
import { attachmentSchema, createTargetResolver } from './notes.ts';
import type { TargetView } from './notes.ts';
import type { Attachment, HomeNote, Polygon, Project } from '../types/project.ts';
import type { Translate } from '../types/editor.ts';

export const archiveProjectFile = 'project.floorcery.json';
export const archiveLimits = { bytes: 600 * 1024 * 1024, project: 6 * 1024 * 1024 };
export type NoteItem = { note: HomeNote; object: TargetView };
export type NoteGroup = {
  id: string;
  kind: 'project' | 'room' | 'other' | 'detached';
  name?: string;
  items: NoteItem[];
};
export type HomeArchive = {
  project: Project;
  files: { meta: Attachment; bytes: Uint8Array }[];
  missing: string[];
};
export type ArchiveReadmeOptions = {
  t?: Translate;
  label?: (value: string) => string;
  title?: string;
  date?: Date;
  locale?: string;
  missing?: Set<string>;
};
export type BuildHomeArchiveOptions = {
  project: Project;
  files?: Map<string, Uint8Array>;
  t: Translate;
  label?: (value: string) => string;
  title?: string;
  date?: Date;
  locale?: string;
};
const plainName = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|`]+/g, '-')
    .replace(/^[.\s-]+|[\s.]+$/g, '')
    .slice(-80);
export function attachmentPath(meta: Pick<Attachment, 'id' | 'name'>): string {
  return `attachments/${meta.id}-${plainName(meta.name) || 'file'}`;
}
const polygonArea = (poly: Polygon): number =>
  Math.abs(
    poly.reduce((sum, p, index) => {
      const q = poly[(index + 1) % poly.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) / 2e6;
function size(bytes: number, locale: string): string {
  const units: [string, number][] = [
    ['MB', 1024 * 1024],
    ['KB', 1024],
  ];
  for (const [unit, value] of units)
    if (bytes >= value)
      return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / value)} ${unit}`;
  return `${bytes} B`;
}
export const markdownText = (value: unknown): string =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[\\`*_[\]<>|#]/g, '\\$&');
export function noteGroups(
  project: Project,
  { label = (value: string) => value }: { label?: (value: string) => string } = {},
): NoteGroup[] {
  const resolve = createTargetResolver(project, { label });
  const rooms = levelProjects(project).flatMap((floor) =>
    projectRooms(floor.project).filter(
      (room) =>
        floor.project.architecture?.rooms?.find((value) => value.id === room.id)?.counted !== false,
    ),
  );
  const groups = new Map<string, NoteGroup>([
    ['project', { id: 'project', kind: 'project', items: [] }],
  ]);
  for (const room of rooms)
    groups.set(`room:${room.id}`, {
      id: room.id,
      kind: 'room',
      name: label(room.name),
      items: [],
    });
  groups.set('other', { id: 'other', kind: 'other', items: [] });
  groups.set('detached', { id: 'detached', kind: 'detached', items: [] });
  for (const note of project.notes || []) {
    const object = resolve(note.target, note.wallPhoto);
    const key = !object.exists
      ? 'detached'
      : note.target.kind === 'project'
        ? 'project'
        : object.room && groups.has(`room:${object.room.id}`)
          ? `room:${object.room.id}`
          : 'other';
    groups.get(key)!.items.push({ note, object });
  }
  return [...groups.values()].filter((group) => group.items.length);
}
export function notesCsv(
  project: Project,
  { label = (value: string) => value }: { label?: (value: string) => string } = {},
): string {
  const resolve = createTargetResolver(project, { label });
  const files = new Map<string, Attachment>(
    (project.attachments || []).map((item): [string, Attachment] => [item.id, item]),
  );
  return toCsv([
    [
      'note_id',
      'kind',
      'text',
      'source',
      'status',
      'date',
      'object_kind',
      'object_id',
      'object_type',
      'object_name',
      'room',
      'object_removed',
      'files',
      'created_at',
      'updated_at',
      'wall_face',
      'offset_from_wall_start_mm',
      'height_above_floor_mm',
      'wall_geometry_state',
    ],
    ...(project.notes || []).map((note): CsvValue[] => {
      const object = resolve(note.target, note.wallPhoto);
      return [
        note.id,
        note.kind,
        note.text,
        note.source,
        note.status || '',
        note.date || '',
        note.target.kind,
        (note.target as { id?: string }).id || '',
        object.type || '',
        object.name || '',
        object.room?.name || '',
        object.exists ? 'no' : 'yes',
        (note.attachments || [])
          .map((id) => (files.has(id) ? attachmentPath(files.get(id)!) : id))
          .join('; '),
        note.createdAt,
        note.updatedAt,
        note.wallPhoto?.reference.face || '',
        note.wallPhoto?.reference.offsetMm ?? '',
        note.wallPhoto?.reference.heightMm ?? '',
        object.wallPhotoState || '',
      ];
    }),
  ]);
}
export function archiveReadme(
  project: Project,
  {
    t = (key) => key,
    label = (value) => value,
    title = 'Floorcery',
    date = new Date(),
    locale = 'en',
    missing = new Set<string>(),
  }: ArchiveReadmeOptions = {},
): string {
  const day = date.toISOString().slice(0, 10);
  const files = new Map<string, Attachment>(
    (project.attachments || []).map((item): [string, Attachment] => [item.id, item]),
  );
  const lines = [
    `# ${t('ui.notes.archive.title', { name: markdownText(title) })}`,
    '',
    t('ui.notes.archive.intro', { date: day }),
    '',
    `## ${t('ui.notes.archive.rooms')}`,
    '',
  ];
  const rooms = levelProjects(project).flatMap((floor) =>
    (floor.project.architecture?.rooms || [])
      .filter((room) => Array.isArray(room.poly) && room.poly.length >= 3 && room.counted !== false)
      .map((room) => ({ ...room, settings: floor.project.rooms?.[room.id] })),
  );
  const number = (value: number): string =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
      value,
    );
  if (rooms.length) {
    lines.push(
      `| ${t('ui.notes.target.room')} | ${t('ui.notes.archive.area')} |`,
      '| --- | ---: |',
    );
    for (const room of rooms)
      lines.push(
        `| ${markdownText(label(room.settings?.name || room.name || room.id))} | ${number(polygonArea(room.poly))} m² |`,
      );
    lines.push(
      '',
      `${t('ui.notes.archive.total')}: ${number(rooms.reduce((sum, room) => sum + polygonArea(room.poly), 0))} m²`,
    );
  } else lines.push(t('ui.notes.archive.no.rooms'));
  lines.push('', `## ${t('ui.notes.archive.notes')}`, '');
  const groups = noteGroups(project, { label });
  if (!groups.length) lines.push(t('ui.notes.empty.title'), '');
  const heading = (group: NoteGroup): string =>
    group.kind === 'project'
      ? t('ui.notes.target.project')
      : group.kind === 'detached'
        ? t('ui.notes.detached.group')
        : group.kind === 'other'
          ? t('ui.notes.group.other')
          : markdownText(group.name);
  const objectName = (object: TargetView, group: NoteGroup, note: HomeNote): string =>
    !object.exists
      ? `${t(`ui.notes.target.${object.kind}`)} ${object.id}`
      : object.kind === 'project'
        ? t(`ui.notes.kind.${note.kind}`)
        : object.kind === 'room'
          ? group.kind === 'room' && group.id === object.id
            ? t('ui.notes.target.room')
            : `${t('ui.notes.target.room')}: ${markdownText(object.name || object.id)}`
          : object.kind === 'wall'
            ? t('ui.notes.target.wall')
            : markdownText(object.name || object.id);
  for (const group of groups) {
    lines.push(`### ${heading(group)}`, '');
    for (const { note, object } of group.items) {
      const facts = [
        object.kind === 'project' ? '' : t(`ui.notes.kind.${note.kind}`),
        `${t('ui.notes.source')}: ${t(`ui.notes.source.${note.source}`)}`,
        note.status ? t(`ui.notes.status.${note.status}`) : '',
        note.date || '',
        note.wallPhoto && t('ui.wall.photo.face.' + note.wallPhoto.reference.face),
        note.wallPhoto?.reference.offsetMm != null &&
          t('ui.wall.photo.measurement', {
            offset: note.wallPhoto.reference.offsetMm,
            height: note.wallPhoto.reference.heightMm as number,
          }),
        object.wallPhotoState === 'changed' && t('ui.wall.photo.changed'),
      ].filter(Boolean);
      lines.push(`- **${objectName(object, group, note)}** · ${facts.join(' · ')}`);
      for (const line of note.text.trim().split(/\r?\n/)) if (line.trim()) lines.push(`  ${line}`);
      const attached = (note.attachments || []).map((id) => {
        const meta = files.get(id);
        if (!meta || missing.has(id))
          return `${markdownText(meta?.name || id)} (${t('ui.notes.archive.missing')})`;
        return `[${markdownText(meta.name)}](${encodeURI(attachmentPath(meta))})`;
      });
      if (attached.length) lines.push(`  ${t('ui.notes.files')}: ${attached.join(', ')}`);
    }
    lines.push('');
  }
  lines.push(`## ${t('ui.notes.files')}`, '');
  if (files.size)
    for (const meta of files.values())
      lines.push(
        missing.has(meta.id)
          ? `- ${markdownText(meta.name)} (${t('ui.notes.archive.missing')})`
          : `- \`${attachmentPath(meta)}\` · ${size(meta.size, locale)}`,
      );
  else lines.push(t('ui.notes.archive.no.files'));
  lines.push(
    '',
    `## ${t('ui.notes.archive.about')}`,
    '',
    t('ui.notes.archive.sources'),
    '',
    t('ui.notes.archive.contents'),
    '',
  );
  return lines.join('\n');
}
export function buildHomeArchive({
  project,
  files = new Map<string, Uint8Array>(),
  t,
  label,
  title,
  date = new Date(),
  locale,
}: BuildHomeArchiveOptions): ZipFile[] {
  const missing = new Set(
    (project.attachments || []).map((meta) => meta.id).filter((value) => !files.has(value)),
  );
  return [
    { name: archiveProjectFile, content: JSON.stringify(project, null, 2) },
    {
      name: 'README.md',
      content: archiveReadme(project, { t, label, title, date, locale, missing }),
    },
    { name: 'notes.csv', content: notesCsv(project, { label }) },
    ...(project.attachments || [])
      .filter((meta) => files.has(meta.id))
      .map((meta) => ({ name: attachmentPath(meta), content: files.get(meta.id)! })),
  ];
}
async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}
export async function readHomeArchive(input: ArrayBuffer | Uint8Array): Promise<HomeArchive> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > archiveLimits.bytes) throw new Error('The archive is too large.');
  const entries: ZipEntry[] = readZip(bytes);
  const projectEntry =
    entries.find((entry) => entry.name === archiveProjectFile) ||
    entries.find((entry) => entry.name.endsWith(`/${archiveProjectFile}`));
  if (!projectEntry) throw new Error('The archive has no project.floorcery.json.');
  if (projectEntry.size > archiveLimits.project) throw new Error('Project exceeds the 5 MB limit.');
  const prefix = projectEntry.name.slice(0, -archiveProjectFile.length);
  const project = validateProject(
    sanitizeProjectStrings(
      JSON.parse(new TextDecoder().decode(await projectEntry.read())) as UnvalidatedProject,
    ),
  );
  const byName = new Map<string, ZipEntry>(entries.map((entry) => [entry.name, entry]));
  const files: HomeArchive['files'] = [],
    missing: string[] = [];
  for (const meta of project.attachments || []) {
    attachmentSchema.parse(meta);
    const entry =
      byName.get(prefix + attachmentPath(meta)) ||
      entries.find((value) => value.name.startsWith(`${prefix}attachments/${meta.id}-`));
    if (!entry || entry.size !== meta.size) {
      missing.push(meta.id);
      continue;
    }
    const content = await entry.read();
    if (meta.sha256 && globalThis.crypto?.subtle && (await sha256(content)) !== meta.sha256) {
      missing.push(meta.id);
      continue;
    }
    files.push({ meta, bytes: content });
  }
  return { project, files, missing };
}
