import { getEditorHost } from '../services/editorHost.js';
import { authorizeExport } from '../services/exportAccess.js';
import { buildPrintSheet, printLabels } from '../print/printSheet.js';
import { catalog } from '../services/catalogIndex.js';
import { localeState, t } from '../i18n/index.js';
import { buildContractorPackage } from './contractorPackage.js';
import { createZip } from './zip.js';
import { newPackageId } from '../estimates/contractorBill.js';

export async function contractorPackageFiles({
  includeProject = false,
  date = new Date(),
  packageId = newPackageId(date),
} = {}) {
  const host = await getEditorHost();
  const { printSource, roomLabel } = await import('../editor/planEditor.js');
  const source = printSource();
  const labels = printLabels(t);
  const modes = [
    'proposed',
    ...(source.phase ? ['demolition', 'construction'] : []),
    ...(source.services ? ['services'] : []),
  ];
  const sheets = modes.flatMap((mode) => {
    const title = mode === 'proposed' ? t('ui.print.phase.proposed') : labels[mode];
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
      title: index ? `${title} (${index + 1})` : title,
      svg,
    }));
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
export async function downloadContractorPackage(options = {}) {
  const name = 'contractor-package.zip';
  if (!(await authorizeExport(name))) return false;
  const blob = new Blob([createZip(await contractorPackageFiles(options))], {
    type: 'application/zip',
  });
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
