import { LIB, MATS } from '../data/catalog.js';
export { MATS };
export const catalog = LIB.flatMap((category, ci) =>
  category.items.map((item, ii) => ({
    id: `builtin:${ci}:${ii}`,
    assetId: `floorcery:${item[0]}:${item[1]
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}`,
    version: 1,
    license: 'MIT',
    type: item[0],
    name: item[1],
    w: item[2],
    d: item[3],
    color: item[4],
    category: category.cat,
  })),
).filter((item) => !/^(wall|window|door|balcony|roomzone|customglb)/.test(item.type));
