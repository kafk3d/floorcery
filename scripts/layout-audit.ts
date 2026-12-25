import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditLayout } from '../tests/browser/layoutChecks.ts';

type Issue = { kind: string; target: string };
type ReportEntry = { width: number; locale: string; scenario: string; issues: Issue[] };
type Job = { width: number; height: number; locale: string };
type EditorHostPick = {
  getProject(): { furniture: { id: string; type: string }[] };
  getRevision(): number;
  focus(target: { furnitureIds: string[] }): Promise<void>;
  applyBatch(batch: unknown): Promise<unknown>;
};

const args: Record<string, string> = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...value] = arg.replace(/^--/, '').split('=');
    return [key, value.join('=') || 'true'] as [string, string];
  }),
);
const base = args.url || 'http://localhost:5173/';
const out = args.out || 'test-results/layout-audit';
const locales: string[] = args.locales
  ? args.locales.split(',')
  : (
      JSON.parse(
        readFileSync(new URL('../src/i18n/locales.json', import.meta.url)) as unknown as string,
      ) as { code: string }[]
    ).map((locale) => locale.code);
const viewports: number[][] = (
  args.viewports || '360x780,414x896,768x1024,1024x768,1280x800,1440x900'
)
  .split(',')
  .map((value) => value.split('x').map(Number));
const scenarios: string[] = (args.scenarios || 'idle,insights,studio,sidebar,menu,selection').split(
  ',',
);
const shots = args.shots !== 'false';

async function prepare(page: Page, scenario: string, width: number): Promise<number> {
  await page.keyboard.press('Escape');
  if (scenario === 'insights') {
    await page.locator('#insightsToggle').click();
    await page.waitForTimeout(250);
  } else if (scenario === 'studio') {
    await page.locator('.studio-toggle').click();
    await page.waitForTimeout(250);
  } else if (scenario === 'sidebar') {
    await page.evaluate(async () => {
      const { setPanelOpen } = await import('/src/stores/sidebarState.ts');
      setPanelOpen('right', true);
    });
    await page.waitForTimeout(300);
  } else if (scenario === 'selection') {
    await page.evaluate(async () => {
      const host = (await (
        await import('/src/services/editorHost.ts')
      ).getEditorHost()) as EditorHostPick;
      const item = host.getProject().furniture.find((entry) => !/^(door|window)/.test(entry.type));
      if (item) await host.focus({ furnitureIds: [item.id] });
    });
    await page.waitForTimeout(400);
  } else if (scenario === 'systems') {
    await page.evaluate(async () => {
      const host = (await (
        await import('/src/services/editorHost.ts')
      ).getEditorHost()) as EditorHostPick;
      const { catalog } = await import('/src/services/catalogIndex.ts');
      const socket = (catalog as { id: string; type: string }[]).find(
        (item) => item.type === 'socket',
      )!.id;
      await host.applyBatch({
        requestId: `audit-systems-${Date.now()}`,
        expectedRevision: host.getRevision(),
        operations: [
          { type: 'addFurniture', catalogId: socket, id: 'audit-socket', cx: 2000, cy: 2000 },
          {
            type: 'addSystem',
            system: {
              kind: 'circuit',
              name: 'Kitchen worktop sockets and dishwasher spur',
              label: 'C12',
              rating: 32,
              protection: 'RCBO 30 mA',
              location: 'Consumer unit in the hallway cupboard behind the coats',
            },
            connect: ['audit-socket'],
          },
          { type: 'addSystem', system: { kind: 'water', name: 'Bathroom basin', label: 'W1' } },
        ],
      });
      window.dispatchEvent(new CustomEvent('floorplan:systems'));
    });
    await page.waitForTimeout(400);
  } else if (scenario === 'quotes' || scenario === 'compare') {
    await page.evaluate(async () => {
      const host = (await (
        await import('/src/services/editorHost.ts')
      ).getEditorHost()) as EditorHostPick;
      const priced = (ref: string, amountMinor: number) => ({ ref, status: 'priced', amountMinor });
      await host.applyBatch({
        requestId: `audit-bids-${Date.now()}`,
        expectedRevision: host.getRevision(),
        operations: [
          {
            type: 'addBid',
            bid: {
              contractor: { name: 'Malerbetrieb Krause und Söhne Innenausbau', company: 'Krause' },
              receivedAt: '2026-12-04',
              currency: 'EUR',
              validUntil: '2027-01-31',
              lines: [priced('PT-WALL', 436470), { ref: 'TL-WALL', status: 'excluded' }],
              extras: [{ label: 'Skip hire', amountMinor: 35000 }],
            },
          },
          {
            type: 'addBid',
            bid: {
              contractor: { name: 'Novak Builders' },
              receivedAt: '2026-12-06',
              currency: 'EUR',
              lines: [priced('PT-WALL', 249176), priced('TL-WALL', 90000)],
              lumpSums: [{ label: 'All electrical work', amountMinor: 420000 }],
            },
          },
        ],
      });
    });
    await page.locator('.studio-toggle').click();
    await page.locator('.studio-tabs [role=tab]').nth(4).click();
    if (scenario === 'compare') await page.getByTestId('compare-quotes').click();
    await page.waitForTimeout(300);
  } else if (scenario === 'menu') {
    const file = page.locator('header button[data-icon="folder"]').first();
    if (await file.isVisible()) await file.click();
    await page.waitForTimeout(250);
  }
  return width;
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const report: ReportEntry[] = [];
const queue: Job[] = [];
for (const [width, height] of viewports)
  for (const locale of locales) queue.push({ width, height, locale });
async function worker(): Promise<void> {
  while (queue.length) {
    const { width, height, locale } = queue.shift()!;
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 1024,
      isMobile: width < 768,
    });
    await context.addInitScript((code: string) => {
      localStorage.setItem('floorplan:guide-enabled:v1', '0');
      localStorage.setItem('floorplan:guide-seen:v1', '1');
      localStorage.setItem('floorplan:locale', code);
    }, locale);
    const page = await context.newPage();
    const load = async (): Promise<boolean> => {
      for (let attempt = 0; attempt < 3; attempt++)
        try {
          await page.goto(base);
          await page.locator('[data-editor-ready="true"]').waitFor({ timeout: 45000 });
          return true;
        } catch {}
      return false;
    };
    if (!(await load())) {
      report.push({
        width,
        locale,
        scenario: 'load',
        issues: [{ kind: 'error', target: 'editor did not load' }],
      });
      await context.close();
      continue;
    }
    for (const scenario of scenarios) {
      if (!(await load())) {
        report.push({
          width,
          locale,
          scenario,
          issues: [{ kind: 'error', target: 'editor did not load' }],
        });
        continue;
      }
      await page.waitForTimeout(250);
      try {
        await prepare(page, scenario, width);
      } catch (error) {
        report.push({
          width,
          locale,
          scenario,
          issues: [{ kind: 'error', target: (error as Error).message.split('\n')[0] }],
        });
        continue;
      }
      const result = await page.evaluate(auditLayout, scenario);
      const issues: Issue[] = result.issues;
      if (issues.length && shots)
        await page.screenshot({ path: join(out, `${width}-${locale}-${scenario}.png`) });
      report.push({ width, locale, scenario, issues });
    }
    await context.close();
  }
}
await Promise.all(Array.from({ length: Number(args.workers || 3) }, worker));
await browser.close();
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
const counts: Record<string, number> = {};
for (const entry of report)
  for (const issue of entry.issues) counts[issue.kind] = (counts[issue.kind] || 0) + 1;
const unique = new Map<
  string,
  { count: number; widths: Set<number>; locales: Set<string>; sample: string }
>();
for (const entry of report)
  for (const issue of entry.issues) {
    const key = `${issue.kind} ${issue.target.replace(/"[^"]*"/g, '"…"')} [${entry.scenario}]`;
    const seen = unique.get(key) || {
      count: 0,
      widths: new Set<number>(),
      locales: new Set<string>(),
      sample: issue.target,
    };
    seen.count++;
    seen.widths.add(entry.width);
    seen.locales.add(entry.locale);
    unique.set(key, seen);
  }
console.log(JSON.stringify(counts));
for (const [key, value] of [...unique].sort((a, b) => b[1].count - a[1].count))
  console.log(
    `${String(value.count).padStart(4)}  ${key}  widths=${[...value.widths].join('/')}  locales=${value.locales.size}  e.g. ${value.sample}`,
  );
process.exitCode = report.some((entry) => entry.issues.length) ? 1 : 0;
