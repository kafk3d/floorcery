import { performance } from 'node:perf_hooks';
import os from 'node:os';
import { catalog, searchCatalog } from '../src/services/catalogIndex.ts';
import { indexLibraryItem, searchLibrary } from '../src/services/librarySearch.ts';
import type { LibrarySearchOptions } from '../src/services/librarySearch.ts';
import type { CatalogItem } from '../src/types/catalog.ts';

const started = performance.now();
const synthetic = Array.from({ length: 50000 }, (_, index) => {
  const base = catalog[index % catalog.length];
  return {
    ...base,
    id: `synthetic:benchmark:${index}`,
    name: `Synthetic benchmark ${base.name} ${index}`,
    product:
      index % 3
        ? {
            brand: index % 2 ? 'Synthetic Alpha' : 'Synthetic Beta',
            series: 'Synthetic series',
            articleNumber: `${String(index).padStart(8, '0').slice(0, 3)}.${String(index).padStart(8, '0').slice(3, 6)}.${String(index).padStart(8, '0').slice(6)}`,
          }
        : undefined,
    identity: index % 3 ? ('manufacturer' as const) : ('generic' as const),
  };
});
const indexed = synthetic.map((item) => indexLibraryItem(item, ['Synthetic translated label']));
const buildMs = performance.now() - started;
const queries = [
  { query: '' },
  { query: 'sofa' },
  { query: 'synthetic series', brand: 'Synthetic Alpha' },
  { query: '000-123-45' },
  { maxWidth: 600, maxDepth: 1200 },
  { query: 'cabinet', maxWidth: 800, maxDepth: 600, identity: 'generic' as const },
  { query: 'no-synthetic-match' },
  { brand: 'Synthetic Beta', maxWidth: 1200, maxDepth: 800, maxHeight: 2100 },
];
const percentile = (values: number[], fraction: number): number =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
console.log(`Synthetic in-memory catalog only: ${synthetic.length} variants; no files written.`);
console.log(
  `${new Date().toISOString()} | Node ${process.version} | ${os.type()} ${os.release()} ${os.arch()} | ${os.cpus()[0].model}`,
);
console.log(`Build and library indexing: ${buildMs.toFixed(2)} ms`);
for (const [label, search, data] of [
  ['Library', searchLibrary, indexed],
  ['MCP catalog', searchCatalog, synthetic],
] as [
  string,
  (items: readonly CatalogItem[], options?: LibrarySearchOptions) => unknown,
  readonly CatalogItem[],
][]) {
  const coldStart = performance.now();
  search(data, queries[0]);
  const coldMs = performance.now() - coldStart;
  for (let round = 0; round < 3; round++) for (const query of queries) search(data, query);
  const timings: number[] = [];
  for (let round = 0; round < 30; round++) {
    for (const query of queries) {
      const start = performance.now();
      search(data, query);
      timings.push(performance.now() - start);
    }
  }
  const p50 = percentile(timings, 0.5),
    p95 = percentile(timings, 0.95);
  console.log(
    `${label}: cold=${coldMs.toFixed(2)} ms; p50=${p50.toFixed(2)} ms; p95=${p95.toFixed(2)} ms (${timings.length} samples, ${queries.length} fixed queries)`,
  );
  if (p95 > 500) process.exitCode = 1;
}
