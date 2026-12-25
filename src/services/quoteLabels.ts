import { catalogLabelKey } from './catalogIndex.ts';
import { serviceGroupLabel } from '../furniture/models/serviceTypes.ts';
import { LIB, MATS } from '../data/catalog.ts';
export function quoteRowName(row, translate) {
  if (row.scopeKey) return translate(`ui.quote.row.${row.scopeKey.replace('-', '.')}`);
  if (row.labelParts)
    return serviceGroupLabel({ labelKey: row.labelKey, ...row, parts: row.labelParts }, translate);
  if (row.labelKey) return translate(row.labelKey);
  if (row.productId) return row.name;
  if (row.materialId && Object.hasOwn(MATS, row.materialId))
    return translate(`ui.materials.floor.${row.materialId}`);
  for (let ci = 0; ci < LIB.length; ci++) {
    const ii = LIB[ci].items.findIndex((item) => item[1] === row.name);
    if (ii >= 0) return translate(catalogLabelKey(LIB[ci].items[ii], ci, ii));
  }
  return row.name;
}
