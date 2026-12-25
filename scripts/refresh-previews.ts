import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';

type EditorPick = {
  setView(view: string): unknown;
  focus(target: { roomId: string }): unknown;
};

const url = process.env.FLOORCERY_PREVIEW_URL || 'http://localhost:5276';
const shot = (page: Page, name: string) =>
  page.screenshot({ timeout: 60000, path: `docs/assets/floorcery-${name}.png` });
const host = (page: Page, run: (editor: EditorPick) => unknown, value?: unknown) =>
  page.evaluate(
    async ([source, value]: [string, unknown]) => {
      const editor = (await (
        await import('/src/services/editorHost.ts')
      ).getEditorHost()) as EditorPick;
      return new Function('editor', 'value', `return (${source})(editor, value)`)(editor, value);
    },
    [run.toString(), value] as [string, unknown],
  );

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
    localStorage.setItem('floorplan:render-style', 'furnished');
  });
  await page.goto(url);
  await page.locator('html[data-editor-ready="true"]').waitFor();
  await page.addStyleTag({ content: '#hint3d { display: none !important; }' });
  await page.evaluate(async () => {
    const { planTemplates } = await import('/src/templates/index.ts');
    const { createPlan } = (await import('/src/services/planSession.ts')) as unknown as {
      createPlan: (options: { name: string; project: unknown; template: string }) => unknown;
    };
    const template = planTemplates.find((item) => item.id === 'template:two-storey-townhouse')!;
    await createPlan({
      name: 'Two-storey townhouse',
      project: structuredClone(template.project),
      template: template.id,
    });
  });
  await page.waitForTimeout(1500);

  await host(page, (editor) => editor.setView('split'));
  await page.locator('#view3d canvas').waitFor({ timeout: 45000 });
  await page.waitForTimeout(4000);
  await shot(page, 'split');

  await host(page, (editor) => editor.setView('3d'));
  await page.waitForTimeout(3000);
  await page.locator('[data-levels-view="all"]').click();
  await page.waitForTimeout(4000);
  await shot(page, '3d');

  await host(page, (editor) => editor.setView('2d'));
  await page.waitForTimeout(800);
  await host(page, (editor) => editor.focus({ roomId: 'kitchen' }));
  await page.locator('#panel [data-room-walls] summary').click();
  await page.locator('#panel tr[data-side]').first().hover();
  await page.waitForTimeout(800);
  await shot(page, '2d');
} finally {
  await browser.close();
}
