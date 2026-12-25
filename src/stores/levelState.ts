import { reactive } from 'vue';
import type { LevelRow } from '../architecture/core/levels.ts';

export type LevelVisibility = 'below' | 'all' | 'active';
export type LevelState = {
  activeId: string;
  levels: LevelRow[];
  visibility3d: LevelVisibility;
};

export const levelState = reactive<LevelState>({
  activeId: 'level-1',
  levels: [],
  visibility3d: 'below',
});
