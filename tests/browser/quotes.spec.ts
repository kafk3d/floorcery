import { test, expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('floorplan:guide-enabled:v1', '0');
    localStorage.setItem('floorplan:guide-seen:v1', '1');
  });
});

type Comparison = {
  revision: number;
  currency: string;
  bids: {
    id: string;
    totals: { quotedMinor: number; estimatedMinor: number; comparableMinor: number | null };
  }[];
  rows: { ref: string; cells: { outlier: 'high' | 'low' | null }[] }[];
  questions: { bidId: string; message: string; questions: { kind: string }[] }[];
};
const fixture = (name: string): string => resolve(`tests/fixtures/quotes/${name}`);
async function openQuotes(page: Page): Promise<void> {
  await page.locator('.studio-toggle').click();
  await page.getByRole('tab', { name: 'Quotes', exact: true }).click();
  await expect(page.getByTestId('quotes-panel')).toBeVisible();
}
async function importFile(page: Page, name: string, contractor: string): Promise<Locator> {
  await page.getByTestId('quote-file').setInputFiles(fixture(name));
  const editor = page.getByRole('dialog', { name: 'Review imported quote' });
  await expect(editor).toBeVisible();
  if (await editor.getByTestId('bid-match').isVisible()) {
    await editor.getByTestId('bid-continue').click();
  }
  await editor.getByTestId('bid-name').fill(contractor);
  return editor;
}

test('contractors’ returned quotes are imported, entered and compared line by line', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  const scope = await page.evaluate(async () => {
    const { contractorPackageFiles } = await import('/src/export/contractorDownload.ts');
    const files = await contractorPackageFiles({ packageId: 'FC-261211-7K2Q' });
    return files.find((file) => file.name === 'scope.csv')!.content;
  });
  for (const ref of ['PT-WALL', 'PT-CEIL', 'TL-WALL', 'CP-SKIRT', 'FL-WOOD'])
    expect(scope).toContain(`"${ref}"`);
  expect(scope).toContain('"Package","FC-261211-7K2Q"');
  const revision = await page.evaluate(async () =>
    (await (await import('/src/services/editorHost.ts')).getEditorHost()).getRevision(),
  );

  await openQuotes(page);
  await expect(page.getByTestId('quotes-empty')).toContainText('Compare the quotes you get back');

  await page.getByTestId('quote-file').setInputFiles(fixture('painter-semicolon.csv'));
  const painter = page.getByRole('dialog', { name: 'Review imported quote' });
  await expect(painter).toContainText('Package FC-261211-7K2Q');
  const extra = painter.locator('[data-unmatched]');
  await expect(extra).toHaveCount(1);
  await expect(extra).toContainText('Skip hire and site protection');
  await expect(extra.getByRole('combobox')).toContainText('Extra cost');
  await painter.getByTestId('bid-continue').click();
  await painter.getByTestId('bid-name').fill('Malerbetrieb Krause');
  await painter.getByTestId('bid-valid').fill('2099-01-31');
  await expect(painter.locator('[data-line="PT-WALL"] input')).toHaveValue('4364.70');
  await expect(painter.locator('[data-line="TL-WALL"] [role="combobox"]')).toContainText(
    'Excluded',
  );
  await expect(painter.getByTestId('bid-total')).toHaveValue('9900.00');
  await painter.getByTestId('bid-save').click();
  await expect(painter).toBeHidden();

  const builder = await importFile(page, 'builder-reordered.csv', 'Novak Builders');
  await expect(builder.locator('[data-line="FL-WOOD"] input')).toHaveValue('1400.00');
  await expect(builder.locator('[data-line="PT-CEIL"] input')).toHaveValue('1374.56');
  await expect(builder.locator('[data-line="TL-WALL"] [role="combobox"]')).toContainText('Unclear');
  await builder.getByTestId('bid-save').click();
  await expect(builder).toBeHidden();

  await page.getByTestId('enter-quote').click();
  const manual = page.getByRole('dialog', { name: 'Enter a quote' });
  await manual.getByTestId('bid-name').fill('Studio Ferro');
  await manual.locator('[data-mode="total"]').click();
  await manual.getByTestId('bid-save').click();
  await expect(manual.getByRole('alert')).toContainText('Check the highlighted fields');
  await manual.getByTestId('bid-one-total').fill('11800');
  await manual.getByTestId('bid-save').click();
  await expect(manual).toBeHidden();

  const panel = page.getByTestId('quotes-panel');
  await expect(panel.locator('[data-bid]')).toHaveCount(3);
  await expect(panel.locator('[data-bid]').nth(2)).toContainText('One total');
  const after = await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    return { revision: host.getRevision(), bids: host.getProject().bids };
  });
  expect(after.revision).toBeGreaterThan(revision);
  expect(after.bids!.map((bid) => bid.contractor.name)).toEqual([
    'Malerbetrieb Krause',
    'Novak Builders',
    'Studio Ferro',
  ]);
  expect(after.bids![0]).toMatchObject({
    currency: 'EUR',
    totalMinor: 990000,
    packageId: 'FC-261211-7K2Q',
    extras: [{ label: 'Skip hire and site protection', amountMinor: 35000 }],
  });
  expect(after.bids![2]!.lumpSums[0]!.amountMinor).toBe(1180000);
  expect(after.bids![2]!.lines.every((line) => line.status === 'included-elsewhere')).toBe(true);

  await page.getByTestId('compare-quotes').click();
  const comparison = page.getByRole('dialog', { name: 'Compare quotes' });
  await expect(comparison).toContainText('not which contractor to choose');
  await expect(comparison.locator('[data-summary]')).toHaveCount(3);
  const wall = comparison.locator('[data-row="PT-WALL"]');
  await expect(wall.locator('[data-lowest]')).toHaveCount(1);
  await expect(wall.locator('td').nth(1)).toContainText('Lowest');
  const tiles = comparison.locator('[data-row="TL-WALL"]');
  await expect(tiles.locator('td').nth(0)).toContainText('Excluded');
  await expect(tiles.locator('td').nth(1)).toContainText('Unclear');
  await expect(tiles.locator('td').nth(2)).toContainText('Included in Whole job');
  await expect(comparison.locator('[data-total="quotedMinor"]').first()).toContainText('9,900.00');
  const questions = comparison.getByTestId('comparison-questions');
  await expect(questions.locator('[data-questions]').first()).toContainText(
    'You left out Wall tiling (TL-WALL)',
  );
  await expect(questions.locator('[data-questions]').nth(1)).toContainText(
    'Could you confirm the price for Wall tiling (TL-WALL)',
  );
  await expect(questions.locator('[data-questions]').nth(2)).toContainText(
    'Your quote gives one total',
  );
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await questions.locator('[data-copy]').first().click();
  await expect(questions.locator('[data-copy]').first()).toContainText('Copied');
  const letter = await page.evaluate(() => navigator.clipboard.readText());
  expect(letter).toMatch(/^Hello Malerbetrieb Krause,/);
  expect(letter).toContain('1. You left out Wall tiling (TL-WALL)');

  const download = page.waitForEvent('download');
  await comparison.getByTestId('comparison-csv').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('quote-comparison.csv');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('"Malerbetrieb Krause (EUR)"');
  expect(csv).toContain('"Comparable total"');

  await comparison.getByTestId('comparison-fill').uncheck();
  await expect(comparison).toContainText('Gaps are not filled');
  await comparison.getByRole('button', { name: 'Close' }).click();
  await expect(comparison).toBeHidden();

  await panel.getByRole('button', { name: 'Remove: Studio Ferro' }).click();
  await expect(panel.locator('[data-bid]')).toHaveCount(2);
  await page.locator('#undo').click();
  await expect(panel.locator('[data-bid]')).toHaveCount(3);
  await page.reload();
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await openQuotes(page);
  await expect(page.getByTestId('quotes-panel').locator('[data-bid]')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('the quotes tab and comparison fit a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.evaluate(async () => {
    const host = await (await import('/src/services/editorHost.ts')).getEditorHost();
    const priced = (ref: string, amountMinor: number) => ({
      ref,
      status: 'priced' as const,
      amountMinor,
    });
    await host.applyBatch({
      requestId: 'phone-bids',
      expectedRevision: host.getRevision(),
      operations: [
        {
          type: 'addBid',
          bid: {
            contractor: {
              name: 'Malerbetrieb Krause und Söhne Innenausbau',
              company: 'Krause GmbH',
            },
            receivedAt: '2026-12-04',
            currency: 'EUR',
            lines: [priced('PT-WALL', 436470), { ref: 'TL-WALL', status: 'excluded' }],
          },
        },
        {
          type: 'addBid',
          bid: {
            contractor: { name: 'Novak Builders' },
            receivedAt: '2026-12-06',
            currency: 'GBP',
            lines: [priced('PT-WALL', 349176), priced('TL-WALL', 90000)],
          },
        },
      ],
    });
  });
  await openQuotes(page);
  const studio = page.locator('.studio-panel');
  const sideways = (locator: Locator): Promise<number> =>
    locator.evaluate((element: HTMLElement) => element.scrollWidth - element.clientWidth);
  expect(await sideways(studio)).toBe(0);
  await page.getByTestId('compare-quotes').click();
  const comparison = page.getByTestId('quote-comparison');
  await expect(comparison).toBeVisible();
  await expect(page.getByTestId('comparison-warnings')).toContainText('never converted to EUR');
  expect(await sideways(page.getByTestId('comparison-body'))).toBe(0);
  const box = (await comparison.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await page.getByTestId('comparison-body').evaluate((element) => (element.scrollTop = 0));
  await comparison.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('enter-quote').click();
  const editor = page.getByTestId('bid-editor');
  await expect(editor).toBeVisible();
  expect(await sideways(editor.locator('form'))).toBe(0);
});

test('agents record quotes and read compare_bids over MCP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  await page.getByRole('button', { name: 'Enable for this tab' }).click();
  await expect(page.getByRole('button', { name: 'Agents connected', exact: true })).toBeVisible();
  const client = new Client({ name: 'floorcery-quotes-test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('mcp/server.mjs')],
      env: { FLOORCERY_BRIDGE_CONFIG: resolve('.floorcery/test-bridge.json') },
    }),
  );
  const raw = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  const call = async (
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> => {
    const response = await raw(name, args);
    if (response.isError) throw Error(JSON.stringify(response));
    return JSON.parse((response.content as { text: string }[])[0]!.text);
  };
  try {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toContain('compare_bids');
    const { sessions } = (await call('list_sessions')) as { sessions: { id: string }[] };
    const sessionId = sessions.at(-1)!.id;
    const project = (await call('get_project', { sessionId })) as { revision: number };
    const priced = (ref: string, amountMinor: number) => ({ ref, status: 'priced', amountMinor });
    const rejected = await raw('apply_batch', {
      sessionId,
      requestId: 'bad-bid',
      expectedRevision: project.revision,
      operations: [
        {
          type: 'addBid',
          bid: {
            contractor: { name: 'Nobody' },
            receivedAt: '2026-12-02',
            currency: 'EUR',
            lines: [{ ref: 'PT-WALL', status: 'priced' }],
          },
        },
      ],
    });
    expect(rejected.isError).toBe(true);
    const applied = await call('apply_batch', {
      sessionId,
      requestId: 'agent-bids',
      expectedRevision: project.revision,
      label: 'Record contractor quotes',
      operations: [
        {
          type: 'addBid',
          id: 'bid-anna',
          bid: {
            contractor: { name: 'Anna Renovations' },
            receivedAt: '2026-12-02',
            currency: 'EUR',
            validUntil: '2099-01-01',
            lines: [
              priced('PT-WALL', 300000),
              priced('PT-CEIL', 100000),
              priced('TL-WALL', 250000),
            ],
          },
        },
        {
          type: 'addBid',
          id: 'bid-ben',
          bid: {
            contractor: { name: 'Ben & Co' },
            receivedAt: '2026-12-03',
            currency: 'EUR',
            lines: [
              priced('PT-WALL', 600000),
              priced('PT-CEIL', 110000),
              { ref: 'TL-WALL', status: 'excluded' },
            ],
            lumpSums: [{ label: 'Site setup', amountMinor: 40000 }],
          },
        },
      ],
    });
    expect(applied.created).toEqual(['bid-anna', 'bid-ben']);
    const comparison = (await call('compare_bids', { sessionId })) as Comparison;
    expect(comparison.revision).toBe(applied.revision);
    expect(comparison.currency).toBe('EUR');
    const ben = comparison.bids.find((bid) => bid.id === 'bid-ben')!;
    expect(ben.totals.quotedMinor).toBe(750000);
    expect(ben.totals.estimatedMinor).toBe(250000);
    expect(ben.totals.comparableMinor).toBe(1000000);
    const wall = comparison.rows.find((row) => row.ref === 'PT-WALL')!;
    expect(wall.cells.map((cell) => cell.outlier)).toEqual(['low', 'high']);
    const asks = comparison.questions.find((entry) => entry.bidId === 'bid-ben')!;
    expect(asks.questions.map((question) => question.kind)).toEqual(
      expect.arrayContaining(['excluded', 'high', 'lump', 'validity']),
    );
    expect(asks.message).toMatch(/^Hello Ben & Co,/);
    const plain = (await call('compare_bids', { sessionId, fillGaps: false })) as Comparison;
    expect(plain.bids.find((bid) => bid.id === 'bid-ben')!.totals.comparableMinor).toBe(750000);
    await openQuotes(page);
    await expect(page.getByTestId('quotes-panel').locator('[data-bid]')).toHaveCount(2);
    await call('undo_agent_batch', { sessionId, expectedRevision: applied.revision });
    await expect(page.getByTestId('quotes-panel').locator('[data-bid]')).toHaveCount(0);
  } finally {
    await client.close();
  }
  expect(errors).toEqual([]);
});
