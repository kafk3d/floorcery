import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-GB' });
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.goto(process.env.FLOORCERY_PREVIEW_URL || 'http://localhost:5276');
  await page.locator('html[data-editor-ready="true"]').waitFor();
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('floorplan:set-site', {
        detail: {
          latitude: 50.4501,
          longitude: 30.5234,
          timeZone: 'Europe/Kyiv',
          label: 'Kyiv, Ukraine',
          north: 0,
        },
      }),
    ),
  );
  await page.waitForTimeout(400);
  const svg = await page.evaluate(async () => {
    const { printSource } = await import('/src/editor/planEditor.js');
    const { buildPrintSheet } = await import('/src/print/printSheet.js');
    const source = printSource();
    return buildPrintSheet(source, {
      paper: 'A4',
      orientation: 'landscape',
      scale: 100,
      furniture: true,
      dimensions: true,
      roomLabels: true,
      schedule: true,
      north: true,
      title: 'Three-bedroom apartment',
      subtitle: source.site?.label || '',
      date: '6 Dec 2026',
      labels: {
        project: 'Project',
        location: 'Location',
        scale: 'Scale',
        sheet: 'Sheet',
        date: 'Date',
        drawn: 'Drawn with',
        schedule: 'Room schedule',
        area: 'Total area',
        landscape: 'Landscape',
        portrait: 'Portrait',
      },
    }).svg;
  });
  const clean = svg
    .replace(
      / (data-(?:fid|door|wall|angled|slide|win|room|key|group)|aria-[a-z]+|tabindex|role)="[^"]*"/g,
      '',
    )
    .replace(/ class="(?:furn )?cursor-(?:move|pointer)"/g, '')
    .replace(/ class="wall cursor-pointer"/g, '')
    .replace(/ class="(?:room [^"]*|\[cursor:pointer\])"/g, '')
    .replace(/>\s+</g, '><')
    .replace(/(\d+\.\d{2})\d+/g, '$1');
  await writeFile('docs/assets/floorcery-print-sheet.svg', clean);
  console.log(`docs/assets/floorcery-print-sheet.svg ${Math.round(clean.length / 1024)} KB`);
} finally {
  await browser.close();
}
