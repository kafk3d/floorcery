import { buildPrintSheet, printLabels } from '../print/printSheet.js';
import { t } from '../i18n/index.js';

const candidates = [
  { paper: 'A4', scale: 50 },
  { paper: 'A3', scale: 50 },
  { paper: 'A3', scale: 100 },
];

export async function printPlanSheets({ levelId, title } = {}) {
  const projectTitle = title || null;
  const { printSource } = await import('../editor/planEditor.js');
  const source = printSource(levelId ? { levelId } : undefined);
  const labels = printLabels(t);
  for (const { paper, scale } of candidates) {
    const sheet = buildPrintSheet(source, {
      paper,
      orientation: 'auto',
      scale,
      furniture: true,
      dimensions: true,
      roomLabels: true,
      schedule: true,
      north: true,
      title: projectTitle || source.title,
      subtitle: '',
      phase: 'proposed',
      labels,
      date: new Date().toLocaleDateString('en-GB'),
    });
    if (sheet.fits)
      return {
        paper,
        scale: sheet.scale,
        orientation: sheet.orientation,
        width: sheet.width,
        height: sheet.height,
        pages: sheet.pages,
        title: projectTitle || source.title,
        level: source.level?.name || null,
      };
  }
  return null;
}
