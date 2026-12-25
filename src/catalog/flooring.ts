import data from '../data/flooringProducts.json' with { type: 'json' };
import type { FloorLayout } from '../types/project.ts';
import type { Materials } from '../types/catalog.ts';

export type LayoutPattern = 'straight' | 'brick' | 'random';

export const layoutPatterns: readonly LayoutPattern[] = Object.freeze([
  'straight',
  'brick',
  'random',
]);
export const patternWaste: Readonly<Record<LayoutPattern, number>> = Object.freeze({
  straight: 0.07,
  brick: 0.08,
  random: 0.06,
});
export const diagonalWaste = 0.05;
export const flooringCategories = Object.freeze(['laminate', 'vinyl']);
export const flooringNote = data.toneNote;

const slug = (value: unknown): string =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const flooringProducts = Object.freeze(
  data.collections.flatMap((collection) =>
    collection.decors.map((decor) =>
      Object.freeze({
        id: `flooring:${collection.id}:${slug(decor.code)}`,
        collectionId: collection.id,
        brand: collection.brand,
        series: collection.series,
        category: collection.category,
        markets: collection.markets,
        plank: collection.plank,
        wear: collection.wear,
        edge: collection.edge,
        packM2: collection.packM2,
        piecesPerPack: collection.piecesPerPack,
        code: decor.code,
        decor: decor.name,
        tone: decor.tone,
        name: `${collection.brand} ${collection.series} ${decor.name}`,
        url: decor.url,
        sources: collection.sources,
        retrievedAt: data.retrievedAt,
      }),
    ),
  ),
);
export type FlooringProduct = (typeof flooringProducts)[number];
const byId = new Map(
  flooringProducts.map((product): [string, FlooringProduct] => [product.id, product]),
);
export const flooringProduct = (id: string): FlooringProduct | null => byId.get(id) || null;

export function flooringMaterials(): Materials {
  return Object.fromEntries(
    flooringProducts.map((product) => [
      product.id,
      {
        name: product.name,
        sw: product.tone,
        pattern: 'plank',
        sx: product.plank.length / 1000,
        sy: product.plank.width / 1000,
        rough: product.category === 'vinyl' ? 0.55 : 0.62,
        product: product.id,
      },
    ]),
  );
}

export function normalLayout(layout: Partial<FloorLayout> | null | undefined = {}): {
  pattern: LayoutPattern;
  angle: number;
} {
  const pattern = layoutPatterns.includes(layout?.pattern as LayoutPattern)
    ? ((layout as Partial<FloorLayout>).pattern as LayoutPattern)
    : 'straight';
  const angle = Number.isFinite(layout?.angle)
    ? ((Math.round((layout as Partial<FloorLayout>).angle as number) % 180) + 180) % 180
    : 0;
  return { pattern, angle };
}

export function flooringWaste(layout: Partial<FloorLayout> | null | undefined): number {
  const { pattern, angle } = normalLayout(layout);
  return Math.round((patternWaste[pattern] + (angle % 90 ? diagonalWaste : 0)) * 1000) / 1000;
}

export function searchFlooring({
  query = '',
  category,
  market,
  limit = 50,
}: { query?: string; category?: string; market?: string; limit?: number } = {}): FlooringProduct[] {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return flooringProducts
    .filter(
      (product) =>
        (!category || product.category === category) &&
        (!market || product.markets.includes(String(market).toUpperCase())) &&
        words.every((word) =>
          `${product.name} ${product.code} ${product.category}`.toLowerCase().includes(word),
        ),
    )
    .slice(0, Math.max(1, Math.min(200, limit)));
}
