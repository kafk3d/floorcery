import { buildPrintSheet, printLabels } from '../print/printSheet.ts';
import type { Orientation, PaperName } from '../print/printSheet.ts';
import { t } from '../i18n/index.ts';

export type PrintPlanResult = {
  paper: PaperName;
  scale: number;
  orientation: Orientation;
  width: number;
  height: number;
  pages: string[];
  title: string;
  level: string | null;
};

const candidates: { paper: PaperName; scale: number }[] = [
  { paper: 'A4', scale: 50 },
  { paper: 'A3', scale: 50 },
  { paper: 'A3', scale: 100 },
];

export async function printPlanSheets({
  levelId,
  title,
}: { levelId?: string; title?: string } = {}): Promise<PrintPlanResult | null> {
  const projectTitle = title || null;
  const { printSource } = await import('../editor/planEditor.ts');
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
