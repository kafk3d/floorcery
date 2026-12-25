import { getEditorHost } from '../services/editorHost.ts';
import { authorizeExport } from '../services/exportAccess.ts';
import { buildPrintSheet, printLabels } from '../print/printSheet.ts';
import type { PrintPhase } from '../print/printSheet.ts';
import { catalog } from '../services/catalogIndex.ts';
import { localeState, t } from '../i18n/index.ts';
import { buildContractorPackage } from './contractorPackage.ts';
import { createZip } from './zip.ts';
import { newPackageId } from '../estimates/contractorBill.ts';
import type { PackageFile, PackageSheet } from './contractorPackage.ts';

export type ContractorDownloadOptions = {
  includeProject?: boolean;
  date?: Date;
  packageId?: string;
};

export async function contractorPackageFiles({
  includeProject = false,
  date = new Date(),
  packageId = newPackageId(date),
}: ContractorDownloadOptions = {}): Promise<PackageFile[]> {
  const host = await getEditorHost();
  const { printSource, roomLabel } = await import('../editor/planEditor.ts');
  const levels = host.getLevels?.() || [];
  const sources =
    levels.length > 1
      ? levels.map((level) => ({
          prefix: `${level.id}/`,
          source: printSource({ levelId: level.id }),
        }))
      : [{ prefix: '', source: printSource() }];
  const source = sources[0].source;
  const labels = printLabels(t);
  const sheets: PackageSheet[] = sources.flatMap(({ prefix, source }) => {
    const modes: PrintPhase[] = [
      'proposed',
      ...(source.phase ? (['demolition', 'construction'] as const) : []),
      ...(source.services ? (['services'] as const) : []),
    ];
    return modes.flatMap((mode) => {
      const name = mode === 'proposed' ? t('ui.print.phase.proposed') : labels[mode];
      const title = source.level ? `${source.level.name} · ${name}` : name;
      const { pages } = buildPrintSheet(source, {
        paper: 'A3',
        orientation: 'auto',
        scale: 'auto',
        furniture: mode === 'proposed',
        dimensions: true,
        roomLabels: true,
        schedule: true,
        north: false,
        title: source.title,
        subtitle: '',
        phase: mode,
        labels,
        date: date.toLocaleDateString(localeState.locale),
      });
      return pages.map((svg, index) => ({
        id: index ? `${mode}-${index + 1}` : mode,
        folder: prefix,
        title: index ? `${title} (${index + 1})` : title,
        svg,
      }));
    });
  });
  return buildContractorPackage({
    project: host.getProject(),
    catalog,
    sheets,
    t,
    locale: localeState.locale,
    title: source.title,
    revision: host.getRevision(),
    date,
    packageId,
    includeProject,
    roomLabel,
  });
}
export async function downloadContractorPackage(
  options: ContractorDownloadOptions = {},
): Promise<boolean> {
  const name = 'contractor-package.zip';
  if (!(await authorizeExport(name))) return false;
  const blob = new Blob(
    [createZip(await contractorPackageFiles(options)) as Uint8Array<ArrayBuffer>],
    {
      type: 'application/zip',
    },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}
