import { z } from 'zod';
import { LIB, MATS } from '../data/catalog.js';
export { MATS };
export const catalogSearchSchema = z
  .object({
    query: z.string().max(120).default(''),
    category: z.string().max(80).optional(),
    brand: z.string().max(80).optional(),
    identity: z.enum(['generic', 'manufacturer']).optional(),
    representation: z.enum(['procedural', 'mesh']).optional(),
    maxWidth: z.number().positive().max(100000).optional(),
    maxDepth: z.number().positive().max(100000).optional(),
    maxHeight: z.number().positive().max(100000).optional(),
    offset: z.number().int().min(0).max(10000).default(0),
    limit: z.number().int().min(1).max(100).default(30),
  })
  .strict();
export function describeCatalogItem(item, category) {
  const metadata = item[5],
    product = metadata.product;
  return {
    id: metadata.id,
    aliases: [metadata.legacyId, metadata.assetId].filter(Boolean),
    assetId: metadata.assetId,
    representationId: metadata.modelKey ? `${metadata.id}:mesh-v1` : `${metadata.id}:procedural-v1`,
    representation: metadata.modelKey ? 'mesh' : 'procedural',
    rightsId: metadata.rightsId || 'floorcery:rights:builtin-mit',
    fidelity: product ? 'manufacturer' : 'generic',
    identity: product ? 'manufacturer' : 'generic',
    appearance: product ? 'approximate' : metadata.modelKey ? 'source_mesh' : 'generic',
    version: 1,
    license: metadata.modelKey ? 'CC0-1.0' : 'MIT',
    type: item[0],
    name: item[1],
    w: item[2],
    d: item[3],
    ...(metadata.defaults?.h ? { h: metadata.defaults.h } : {}),
    color: item[4],
    category,
    defaults: metadata.defaults || {},
    tags: metadata.tags || [],
    clearances: metadata.clearances || {},
    dimensionSource: product
      ? 'manufacturer_listing'
      : metadata.modelKey
        ? 'source_geometry'
        : 'planning_preset',
    ...(product ? { product: { ...product } } : {}),
    ...(metadata.modelKey ? { modelKey: metadata.modelKey, sourceUrl: metadata.sourceUrl } : {}),
    labelKey: metadata.labelKey,
  };
}
export function buildCatalog(library) {
  return library
    .flatMap((category) =>
      category.items
        .filter((item) => item[5]?.id)
        .map((item) => describeCatalogItem(item, category.cat)),
    )
    .filter((item) => !/^(wall|window|door|balcony|roomzone|customglb)/.test(item.type));
}
export const catalog = buildCatalog(LIB);
export function resolveCatalogItem(items, id) {
  return items.find((item) => item.id === id || item.aliases?.includes(id));
}
export function placementProperties(item) {
  return {
    ...item.defaults,
    ...(item.h ? { h: item.h } : {}),
    catalogItemId: item.id,
    catalogVersion: item.version,
    representationId: item.representationId,
  };
}
export function searchCatalog(items, input = {}) {
  const options = catalogSearchSchema.parse(input),
    query = options.query.trim().toLowerCase(),
    digits = /^[\d.\s-]{6,}$/.test(query) ? query.replace(/\D/g, '') : '';
  return items
    .filter(
      (item) =>
        (!query ||
          `${item.name} ${item.type} ${item.category} ${(item.tags || []).join(' ')}`
            .toLowerCase()
            .includes(query) ||
          (digits && item.product?.articleNumber.replace(/\D/g, '') === digits)) &&
        (!options.category || item.category.toLowerCase() === options.category.toLowerCase()) &&
        (!options.brand || item.product?.brand.toLowerCase() === options.brand.toLowerCase()) &&
        (!options.identity || item.identity === options.identity) &&
        (!options.representation || item.representation === options.representation) &&
        (!options.maxWidth || item.w <= options.maxWidth) &&
        (!options.maxDepth || item.d <= options.maxDepth) &&
        (!options.maxHeight || (Number.isFinite(item.h) && item.h <= options.maxHeight)),
    )
    .slice(options.offset, options.offset + options.limit);
}
export function catalogLabelKey(item, ci, ii) {
  return item[5]?.labelKey || `ui.catalog.item.${ci}.${ii}`;
}
