import { z } from 'zod';
import { searchLibrary } from './librarySearch.ts';
import { LIB, MATS } from '../data/catalog.ts';
import { catalogRooms, catalogSectionIds, classifyCatalogItem } from '../catalog/taxonomy.ts';
import type { CatalogItem, Library, LibraryItem, LibraryMetadata } from '../types/catalog.ts';
import type { FurniturePatch } from '../types/project.ts';
export { MATS };
export const catalogSearchSchema = z
  .object({
    query: z
      .string()
      .max(120)
      .default('')
      .describe(
        'Words matched against type, name, tags, series and article number, with or without dots. Empty lists everything.',
      ),
    section: z
      .enum(catalogSectionIds)
      .optional()
      .describe(
        'Library section by object type: beds, sofas (sofas and armchairs), chairs, tables (tables and desks), storage, kitchen, appliances (appliances and laundry), bathroom, decor (lighting, rugs and plants), leisure (music, games and fitness), outdoor, pets, openings (doors and windows), structure (walls and columns), stairs (straight, L-shaped and U-shaped staircases) or services (electrical and plumbing).',
      ),
    room: z
      .enum(catalogRooms)
      .optional()
      .describe(
        'Room the item suits: living, bedroom, kids, kitchen, dining, bathroom, office, entry, laundry or outdoor.',
      ),
    category: z
      .string()
      .max(80)
      .optional()
      .describe('Original library group, for example Bedroom or IKEA. Prefer section and room.'),
    brand: z
      .string()
      .max(80)
      .optional()
      .describe('Manufacturer name, for example IKEA or Samsung.'),
    identity: z
      .enum(['generic', 'manufacturer'])
      .optional()
      .describe(
        'generic for planning presets, manufacturer for real products with article numbers.',
      ),
    representation: z
      .enum(['procedural', 'mesh'])
      .optional()
      .describe('procedural for generated geometry, mesh for textured 3D models.'),
    maxWidth: z
      .number()
      .positive()
      .max(100000)
      .optional()
      .describe('Maximum width in millimetres.'),
    maxDepth: z
      .number()
      .positive()
      .max(100000)
      .optional()
      .describe('Maximum depth in millimetres.'),
    maxHeight: z
      .number()
      .positive()
      .max(100000)
      .optional()
      .describe('Maximum height in millimetres.'),
    offset: z.number().int().min(0).max(10000).default(0).describe('Results to skip, for paging.'),
    limit: z.number().int().min(1).max(100).default(30).describe('Results to return, up to 100.'),
  })
  .strict();
export function describeCatalogItem(item: LibraryItem, category: string): CatalogItem {
  const metadata = item[5] as LibraryMetadata,
    product = metadata.product;
  return {
    id: metadata.id as string,
    aliases: [metadata.legacyId, metadata.assetId].filter(Boolean) as string[],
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
    ...classifyCatalogItem(item[0], category),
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
export function buildCatalog(library: Library): CatalogItem[] {
  return library
    .flatMap((category) =>
      category.items
        .filter((item) => item[5]?.id)
        .map((item) => describeCatalogItem(item, category.cat)),
    )
    .filter((item) => !/^(wall|window|door|balcony|roomzone|customglb)/.test(item.type));
}
export const catalog = buildCatalog(LIB);
export function resolveCatalogItem(items: CatalogItem[], id: string): CatalogItem | undefined {
  return items.find((item) => item.id === id || item.aliases?.includes(id));
}
export function placementProperties(
  item: CatalogItem,
): FurniturePatch & { catalogItemId: string; catalogVersion: number; representationId: string } {
  return {
    ...item.defaults,
    ...(item.h ? { h: item.h } : {}),
    catalogItemId: item.id,
    catalogVersion: item.version,
    representationId: item.representationId,
  };
}
export function searchCatalog(items: CatalogItem[], input: unknown = {}): CatalogItem[] {
  const options = catalogSearchSchema.parse(input);
  return searchLibrary(items, options).slice(options.offset, options.offset + options.limit);
}
export function catalogLabelKey(item: LibraryItem, ci: number, ii: number): string {
  return item[5]?.labelKey || `ui.catalog.item.${ci}.${ii}`;
}
