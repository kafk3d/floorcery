import { getEditorHost } from '../services/editorHost.ts';
import { authorizeExport } from '../services/exportAccess.ts';
import { createPlan, currentPlan, planState } from '../services/planSession.ts';
import { localeState, t, translateName } from '../i18n/index.ts';
import { createZip } from '../export/zip.ts';
import type { ZipFile } from '../export/zip.ts';
import { buildHomeArchive, readHomeArchive } from './archive.ts';
import type { HomeArchive } from './archive.ts';
import { loadAttachment, storeAttachment } from './attachmentStore.ts';

type PlanResult = Awaited<ReturnType<typeof createPlan>>;

const toast = (detail: string) =>
  window.dispatchEvent(new CustomEvent('floorplan:toast', { detail }));
const fileName = (title: string | null | undefined): string =>
  `${
    String(title || 'home')
      .normalize('NFC')
      .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 60) || 'home'
  }-home-record.zip`;
export async function homeArchiveFiles(date = new Date()): Promise<{
  title: string;
  missing: number;
  entries: ZipFile[];
}> {
  const host = await getEditorHost();
  const project = host.getProject();
  const files = new Map<string, Uint8Array>();
  for (const meta of project.attachments || []) {
    const blob = await loadAttachment(meta.id);
    if (blob) files.set(meta.id, new Uint8Array(await blob.arrayBuffer()));
  }
  const title = currentPlan()?.name || t(`ui.layout.name.${project.layoutType}`);
  return {
    title,
    missing: (project.attachments || []).length - files.size,
    entries: buildHomeArchive({
      project,
      files,
      t,
      label: translateName,
      title,
      date,
      locale: localeState.locale,
    }),
  };
}
export async function exportHomeArchive(): Promise<boolean> {
  const { title, entries, missing } = await homeArchiveFiles();
  const name = fileName(title);
  if (!(await authorizeExport(name))) return false;
  const url = URL.createObjectURL(
    new Blob([createZip(entries) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast(
    missing
      ? t('ui.notes.archive.exported.missing', { count: missing })
      : t('ui.notes.archive.exported'),
  );
  return true;
}
export const isArchiveFile = (file: { name?: string; type?: string } | null | undefined): boolean =>
  /\.zip$/i.test(file?.name || '') || /zip/.test(file?.type || '');
export async function importHomeArchive(file: File): Promise<PlanResult | null> {
  let archive: HomeArchive;
  try {
    archive = await readHomeArchive(new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    console.warn('Could not read home archive', error);
    toast(t('ui.notes.archive.invalid'));
    return null;
  }
  try {
    for (const { meta, bytes } of archive.files)
      await storeAttachment(meta, bytes.slice().buffer as ArrayBuffer);
  } catch {
    toast(t('ui.notes.error.storage'));
    return null;
  }
  if (!planState.ready) {
    toast(t('ui.plans.unavailable'));
    return null;
  }
  let plan: PlanResult;
  try {
    plan = await createPlan({
      name: file.name.replace(/\.zip$/i, '').replace(/-home-record$/i, '') || t('ui.notes.title'),
      project: archive.project,
      template: 'archive',
    });
  } catch (error) {
    toast((error as { message?: string } | null | undefined)?.message || t('ui.plans.unavailable'));
    return null;
  }
  toast(
    archive.missing.length
      ? t('ui.notes.archive.imported.missing', { count: archive.missing.length })
      : t('ui.notes.archive.imported'),
  );
  return plan;
}
