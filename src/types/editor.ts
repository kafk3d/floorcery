import type { HomeNote, NoteTarget, Pair, Project, Site } from './project.ts';

export type TranslateParams = Record<string, string | number | null | undefined>;
export type Translate = (key: string, params?: TranslateParams) => string;
export type ViewMode = '2d' | '3d' | 'split';

export type Selection =
  | { kind: 'furn'; id: string }
  | { kind: 'room'; id: string }
  | { kind: 'wall'; index: number }
  | { kind: 'angledWall'; index: number }
  | { kind: 'door'; index: number }
  | { kind: 'window'; index: number };

export type ViewInset = { left?: number; right?: number; top?: number; bottom?: number };
export type FocusOptions = {
  levelId?: string | null;
  furnitureIds?: string[];
  roomId?: string | null;
  at?: Pair | null;
  inset?: ViewInset;
  select?: boolean;
  rings?: boolean;
  referencePoint?: boolean;
  duration?: number;
};
export type ViewState = {
  mode: ViewMode;
  language: string;
  layoutType: string;
  site: Site | null;
  readOnly: boolean;
};
export type HostActions = { share: (() => void) | null; render: (() => void) | null };
export type FocusNote = (
  target: NoteTarget | undefined,
  inset?: ViewInset,
  wallPhoto?: HomeNote['wallPhoto'],
) => Promise<void>;
export type ProjectListener = (
  project: Project,
  previous: Project,
  meta: { revision: number; reason: string },
) => void;

export type PlanLabelReport = {
  rooms: number;
  shrunk: number;
  areaDropped: number;
  unresolved: number;
  scale: number;
};
