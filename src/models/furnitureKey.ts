import type { Furniture } from '../types/project.ts';
import { builtinExtras } from './builtinExtras.ts';
import { showsCounterFixtures } from './counterFixtures.ts';

type Surroundings = {
  furniture: Furniture[];
  rank: number;
  ceiling: number;
  light?: { light: string; share: number };
};

export function furnitureKey(
  item: Furniture,
  { furniture, rank, ceiling, light }: Surroundings,
): string {
  return JSON.stringify([
    item,
    builtinExtras(item, furniture),
    showsCounterFixtures(item, furniture),
    rank,
    ceiling,
    light,
  ]);
}
