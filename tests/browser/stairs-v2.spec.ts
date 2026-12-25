import { test, expect, type Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { SceneController } from '../../src/services/sceneController.ts';
import type { Project } from '../../src/types/project.ts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

const host = <R, A = undefined>(
  page: Page,
  run: (editor: EditorHost, scene: SceneController, arg: A) => R,
  arg?: A,
): Promise<R> =>
  page.evaluate(
    async ({ source, arg }) => {
      const editor = await (await import('/src/services/editorHost.ts')).getEditorHost();
      const { sceneController } = await import('/src/services/sceneController.ts');
      return new Function('editor', 'scene', 'arg', `return (${source})(editor, scene, arg)`)(
        editor,
        sceneController,
        arg,
      );
    },
    { source: run.toString(), arg },
  );

test('spiral and winder stairs are drawn in 2D and 3D, openings get railings and walking climbs between levels', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const editor = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const template = (await import('/src/templates/two-storey-townhouse.json')).default;
    editor.openProject(template.project as unknown as Project);
  });
  await page.getByRole('searchbox', { name: 'Search furniture', exact: true }).fill('spiral');
  await page.locator('#lib .item:visible').first().click();
  const spiral = page.locator('#gFurn [data-type="stair-spiral"]');
  await expect(spiral).toHaveCount(1);
  await expect(spiral.locator('.stair-wedge').first()).toBeAttached();
  await expect(spiral.locator('.stair-pole')).toHaveCount(1);
  const panel = page.locator('#panel');
  await panel.locator('[data-furniture-property="diameter"]').fill('2000');
  await panel.locator('[data-furniture-property="diameter"]').press('Enter');
  const placed = await host(page, (editor) =>
    editor.getProject().furniture.find((item) => item.type === 'stair-spiral')!,
  );
  expect([placed.w, placed.d, placed.toLevel]).toEqual([2000, 2000, 'level-2']);

  const staircase = page.locator('#gFurn [data-fid="staircase"]');
  await host(page, (editor) =>
    editor.applyBatch(
      {
        requestId: 'winders',
        expectedRevision: editor.getRevision(),
        operations: [
          { type: 'removeFurniture', id: 'staircase' },
          {
            type: 'addFurniture',
            id: 'staircase',
            catalogId: 'floorcery:variant:00336',
            cx: 1900,
            cy: 7300,
            properties: { landingType: 'winders', width: 1000 },
          },
        ],
      },
      { origin: 'user' },
    ),
  );
  await expect(staircase.locator('.stair-wedge')).toHaveCount(3);
  await page.screenshot({ path: 'test-results/stairs-2d.png' });

  await host(page, (editor) => editor.setView('3d'));
  await expect(page.locator('#stage.is3d')).toBeVisible({ timeout: 20000 });
  await expect.poll(() => host(page, (editor, scene) => scene.stairModels().length)).toBe(2);
  await page.screenshot({ path: 'test-results/stairs-3d.png' });

  await host(page, (editor) => editor.setActiveLevel('level-2'));
  await expect
    .poll(() => host(page, (editor, scene) => scene.balustrades().length))
    .toBeGreaterThan(3);
  await host(page, (editor) => editor.setActiveLevel('level-1'));
  const climbed = await host(page, async (editor, scene) => {
    const stair = editor.getProject().furniture.find((item) => item.type === 'stair-spiral')!;
    const steps: ReturnType<SceneController['walkTo']>[] = [];
    for (let i = 0; i < 80 && editor.getProject().activeLevelId !== 'level-2'; i++) {
      const angle = Math.PI / 2 + (i / 80) * Math.PI * 2;
      steps.push(scene.walkTo(stair.cx + Math.cos(angle) * 550, stair.cy + Math.sin(angle) * 550));
    }
    return { level: editor.getProject().activeLevelId, last: steps.at(-1) };
  });
  expect(climbed.level).toBe('level-2');
  expect(errors).toEqual([]);
});
