const searchEntries = new WeakMap();

export function indexLibraryItem(item, labels = []) {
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

export function searchLibrary(items, options = {}) {
  const query = String(options.query || '')
      .trim()
      .toLowerCase(),
    digits = /^[\d.\s-]{6,}$/.test(query) ? query.replace(/\D/g, '') : '',
    brand = options.brand?.toLowerCase(),
    category = options.category?.toLowerCase(),
    width = options.maxWidth || Infinity,
    depth = options.maxDepth || Infinity;
  return items.filter((item) => {
    let entry = item;
    if (typeof item.searchText !== 'string') {
      entry = searchEntries.get(item);
      if (!entry) {
        entry = indexLibraryItem(item);
        searchEntries.set(item, entry);
      }
    }
    return (
      (!query || entry.searchText.includes(query) || (digits && entry.articleDigits === digits)) &&
      (!brand || entry.brandKey === brand) &&
      (!category || entry.categoryKey === category) &&
      (!options.identity || item.identity === options.identity) &&
      (!options.section || item.section === options.section) &&
      (!options.room || item.rooms?.includes(options.room) || item.rooms?.includes('any')) &&
      (!options.representation || item.representation === options.representation) &&
      ((item.w <= width && item.d <= depth) || (item.d <= width && item.w <= depth)) &&
      (!options.maxHeight || (Number.isFinite(item.h) && item.h <= options.maxHeight))
    );
  });
}
