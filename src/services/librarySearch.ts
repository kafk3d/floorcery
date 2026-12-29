import type { CatalogItem } from '../types/catalog.ts';

export type IndexedLibraryItem = CatalogItem & {
  searchText: string;
  articleDigits: string;
  brandKey: string;
  categoryKey: string;
};
type SearchableItem = CatalogItem & Partial<IndexedLibraryItem>;
export type LibrarySearchOptions = {
  query?: string;
  brand?: string;
  category?: string;
  identity?: CatalogItem['identity'];
  section?: string;
  room?: string;
  representation?: CatalogItem['representation'];
  maxWidth?: number;
  maxDepth?: number;
  maxHeight?: number;
};

const searchEntries = new WeakMap<CatalogItem, IndexedLibraryItem>();

export function indexLibraryItem(item: CatalogItem, labels: string[] = []): IndexedLibraryItem {
  return {
    ...item,
    searchText: [
      item.name,
      item.type,
      item.category,
      ...(item.tags || []),
      ...labels,
      item.product?.brand,
      item.product?.series,
      item.product?.articleNumber,
      item.product?.articleNumber?.replace(/\D/g, ''),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase(),
    articleDigits: item.product?.articleNumber?.replace(/\D/g, '') || '',
    brandKey: item.product?.brand?.toLowerCase() || '',
    categoryKey: item.category?.toLowerCase() || '',
  };
}

export function searchLibrary<T extends SearchableItem>(
  items: readonly T[],
  options: LibrarySearchOptions = {},
): T[] {
  const query = String(options.query || '')
      .trim()
      .toLowerCase(),
    digits = /^[\d.\s-]{6,}$/.test(query) ? query.replace(/\D/g, '') : '',
    words = digits ? [query] : query.split(/\s+/),
    brand = options.brand?.toLowerCase(),
    category = options.category?.toLowerCase(),
    width = options.maxWidth || Infinity,
    depth = options.maxDepth || Infinity;
  return items.filter((item) => {
    let entry: IndexedLibraryItem | undefined = item as IndexedLibraryItem;
    if (typeof item.searchText !== 'string') {
      entry = searchEntries.get(item);
      if (!entry) {
        entry = indexLibraryItem(item);
        searchEntries.set(item, entry);
      }
    }
    return (
      (!query ||
        words.every((word) => entry.searchText.includes(word)) ||
        (digits && entry.articleDigits === digits)) &&
      (!brand || entry.brandKey === brand) &&
      (!category || entry.categoryKey === category) &&
      (!options.identity || item.identity === options.identity) &&
      (!options.section || item.section === options.section) &&
      (!options.room || item.rooms?.includes(options.room) || item.rooms?.includes('any')) &&
      (!options.representation || item.representation === options.representation) &&
      ((item.w <= width && item.d <= depth) || (item.d <= width && item.w <= depth)) &&
      (!options.maxHeight || (Number.isFinite(item.h) && (item.h as number) <= options.maxHeight))
    );
  });
}
