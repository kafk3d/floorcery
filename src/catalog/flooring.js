import data from '../data/flooringProducts.json' with { type: 'json' };

export const layoutPatterns = Object.freeze(['straight', 'brick', 'random']);
export const patternWaste = Object.freeze({ straight: 0.07, brick: 0.08, random: 0.06 });
export const diagonalWaste = 0.05;
export const flooringCategories = Object.freeze(['laminate', 'vinyl']);
export const flooringNote = data.toneNote;

const slug = (value) =>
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
const byId = new Map(flooringProducts.map((product) => [product.id, product]));
export const flooringProduct = (id) => byId.get(id) || null;

export function flooringMaterials() {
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

export function normalLayout(layout = {}) {
  const pattern = layoutPatterns.includes(layout?.pattern) ? layout.pattern : 'straight';
  const angle = Number.isFinite(layout?.angle) ? ((Math.round(layout.angle) % 180) + 180) % 180 : 0;
  return { pattern, angle };
}

export function flooringWaste(layout) {
  const { pattern, angle } = normalLayout(layout);
  return Math.round((patternWaste[pattern] + (angle % 90 ? diagonalWaste : 0)) * 1000) / 1000;
}

export function searchFlooring({ query = '', category, market, limit = 50 } = {}) {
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
