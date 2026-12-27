import type { Page } from '@playwright/test';
import type { EditorHost } from '../../src/services/editorHost.ts';
import type { Project } from '../../src/types/project.ts';

export type WalkFrame = {
  shown: boolean;
  draws: number;
  shadowDraws: number;
  programs: number;
  scriptMs: number;
  totalMs: number;
};
export type WalkFrames = {
  hold: () => Promise<void>;
  step: (ms: number) => WalkFrame;
  lampDraws: () => number;
};

export function installWalkFrames(): void {
  const { prototype } = WebGL2RenderingContext,
    request = window.requestAnimationFrame.bind(window),
    cancel = window.cancelAnimationFrame.bind(window),
    waiting = new Map<number, FrameRequestCallback>(),
    pixel = new Uint8Array(4),
    lookups = new WeakMap<WebGLProgram, boolean>(),
    counts = { draws: 0, shadowDraws: 0, programs: 0 };
  let held = false,
    clock = 0,
    ids = 1e9,
    offscreen = false,
    lookup = false,
    lampDraws = 0,
    context: WebGL2RenderingContext | null = null;
  const watch = (name: keyof WebGL2RenderingContext, seen: (args: unknown[]) => void): void => {
    const original = prototype[name] as (...args: unknown[]) => unknown;
    Object.assign(prototype, {
      [name](this: WebGL2RenderingContext, ...args: unknown[]): unknown {
        context = this;
        seen(args);
        return original.apply(this, args);
      },
    });
  };
  for (const name of [
    'drawElements',
    'drawArrays',
    'drawElementsInstanced',
    'drawArraysInstanced',
  ] as const)
    watch(name, () => {
      counts.draws++;
      if (offscreen) counts.shadowDraws++;
      if (lookup) lampDraws++;
    });
  watch('bindFramebuffer', ([, target]) => (offscreen = Boolean(target)));
  watch('linkProgram', () => counts.programs++);
  watch('useProgram', ([used]) => {
    const program = used as WebGLProgram | null;
    if (program && !lookups.has(program))
      lookups.set(program, Boolean(context!.getUniformLocation(program, 'lampReach')));
    lookup = Boolean(program && lookups.get(program));
  });
  window.requestAnimationFrame = (callback) => {
    if (!held) return request(callback);
    waiting.set(++ids, callback);
    return ids;
  };
  window.cancelAnimationFrame = (id) => {
    if (!waiting.delete(id)) cancel(id);
  };
  window.walkFrames = {
    lampDraws: () => lampDraws,
    async hold() {
      held = true;
      clock = performance.now();
      await new Promise((done) => request(() => request(done)));
    },
    step(ms) {
      clock += ms;
      Object.assign(counts, { draws: 0, shadowDraws: 0, programs: 0 });
      const due = [...waiting.values()],
        stamp = Math.floor(clock * 10) / 10,
        started = performance.now();
      waiting.clear();
      for (const callback of due) callback(stamp);
      const scriptMs = performance.now() - started;
      context?.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
      return {
        ...counts,
        shown: counts.draws > counts.shadowDraws,
        scriptMs,
        totalMs: performance.now() - started,
      };
    },
  };
}

export async function walkIn(page: Page, plan: unknown): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
  await page.addInitScript(installWalkFrames);
  await page.goto('/');
  await page.locator('[data-editor-ready="true"]').waitFor();
  await page.evaluate(async (plan) => {
    const editor: EditorHost = await (await import('/src/services/editorHost.ts')).getEditorHost();
    editor.openProject(plan as Project);
    editor.setView('3d');
  }, plan);
  await page.locator('#stage.is3d').waitFor();
  await page.evaluate(async () => {
    const { sceneController } = await import('/src/services/sceneController.ts');
    while (sceneController!.animating()) await new Promise((done) => setTimeout(done, 50));
    document.querySelector<HTMLElement>('#modes3d [data-mode="walk"]')!.click();
  });
  await page.locator('#walkOverlay').click();
  await page.locator('#walkOverlay').waitFor({ state: 'hidden' });
  await page.evaluate(() => window.walkFrames.hold());
}
