import { LIB, MATS } from '../data/catalog.js';
export { MATS };
export function buildCatalog(library) {
  return library
    .flatMap((category) =>
      category.items
        .filter((item) => item[5]?.id)
        .map((item) => ({
          id: item[5].id,
          aliases: [item[5].legacyId, item[5].assetId],
          assetId: item[5].assetId,
          representationId: `${item[5].id}:procedural-v1`,
          rightsId: 'floorcery:rights:builtin-mit',
          fidelity: 'generic',
          version: 1,
          license: 'MIT',
          type: item[0],
          name: item[1],
          w: item[2],
          d: item[3],
          color: item[4],
          category: category.cat,
        })),
    )
    .filter((item) => !/^(wall|window|door|balcony|roomzone|customglb)/.test(item.type));
}
export const catalog = buildCatalog(LIB);
export function resolveCatalogItem(items, id) {
  return items.find((item) => item.id === id || item.aliases?.includes(id));
}
