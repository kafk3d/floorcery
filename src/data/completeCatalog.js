import { LIB } from './catalog.js';

export function completeCatalog() {
  const duplicateGroup = LIB.findIndex((group) => group.cat === 'Plan objects');
  if (duplicateGroup !== -1) LIB.splice(duplicateGroup, 1);
}
