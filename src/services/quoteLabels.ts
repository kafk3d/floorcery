import { catalogLabelKey } from './catalogIndex.ts';
import { serviceGroupLabel } from '../furniture/models/serviceTypes.ts';
import type { ServiceGroup, ServiceGroupPart } from '../furniture/models/serviceTypes.ts';
import { LIB, MATS } from '../data/catalog.ts';
import type { Translate } from '../types/editor.ts';

export type QuoteRow = {
  name: string;
  scopeKey?: string;
  labelParts?: ServiceGroupPart[];
  labelKey?: string | null;
  productId?: string;
  materialId?: string;
};
export function quoteRowName(row: QuoteRow, translate: Translate): string {
  if (row.scopeKey) return translate(`ui.quote.row.${row.scopeKey.replace('-', '.')}`);
  if (row.labelParts)
    return serviceGroupLabel(
      { labelKey: row.labelKey, ...row, parts: row.labelParts } as ServiceGroup,
      translate,
    );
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
