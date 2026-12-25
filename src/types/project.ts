import type { z } from 'zod';
import type { baselineSchema } from '../architecture/core/phases.ts';
import type { estimateSettingsSchema, savedQuoteSchema } from '../catalog/contracts.ts';
import type { bidSchema } from '../estimates/bids.ts';
import type { workPlanSettingsSchema } from '../estimates/workPlan.ts';
import type { systemSchema } from '../furniture/models/serviceSystems.ts';
import type { attachmentSchema, noteSchema, noteTargetSchema } from '../homeRecord/notes.ts';
import type { SashHinge, SashSide } from '../architecture/core/windowSpec.ts';
import type { RoomUse } from '../insights/roomUses.ts';
import type { projectFinishesSchema } from '../materials/projectFinishes.ts';
import type { openingSchema, floorPlanSchema } from '../editor/projectGeometry.ts';

export type Point = { x: number; y: number };
export type Pair = [number, number];
export type Polygon = Pair[];
export type Rect = [number, number, number, number];
export type Bounds = { x: number; y: number; w: number; h: number };

export type LegacyWallKind = 'b' | 'e' | 'n' | 'low';
export type LegacyWall = [number, number, number, number, LegacyWallKind?];
export type WallType = 'partition' | 'exterior' | 'structural' | 'low';
export type Wall = {
  id: string;
  start: Point;
  end: Point;
  thickness: number;
  height: number;
  type: WallType;
  loadBearing: boolean;
  materialId?: string | null;
  legacyKind?: LegacyWallKind;
  legacyRect?: LegacyWall;
};

export type FloorLayout = { pattern: string; angle: number };
export type Room = {
  id: string;
  name: string;
  poly: Polygon;
  mat: string;
  at?: Pair;
  use?: RoomUse;
  layout?: FloorLayout;
};
export type RoomSettings = {
  name?: string;
  mat?: string;
  use?: RoomUse;
  layout?: FloorLayout;
};

export type LegacyDoor = {
  rect: Rect;
  h: Pair;
  c: Pair;
  o: Pair;
  len: number;
  name?: string;
  entry?: boolean;
};
export type LegacySlide = { rect: Rect; v?: boolean; name?: string };

export type Architecture = {
  version?: number;
  ceilingHeight?: number;
  walls?: LegacyWall[];
  wallSegments?: Wall[];
  angledWalls?: Wall[];
  wallSchemaVersion?: number;
  windows?: Rect[];
  doors?: LegacyDoor[];
  slides?: LegacySlide[];
  rooms?: Room[];
};
export type FullArchitecture = Architecture &
  Required<Pick<Architecture, 'walls' | 'windows' | 'doors' | 'slides' | 'rooms'>>;

export type FurnitureValue = string | number | boolean | null | undefined;
export type Furniture = {
  id: string;
  type: string;
  name?: string;
  cx: number;
  cy: number;
  w: number;
  d: number;
  h?: number;
  rot?: number;
  elev?: number;
  color?: string;
  topColor?: string;
  el?: string;
  groupId?: string | null;
  smart?: { clearance?: number };
  wallId?: string;
  vertical?: boolean;
  catalogItemId?: string;
  catalogVersion?: number;
  representationId?: string;
  modelAssetId?: string;
  modelHeight?: number;
  system?: string;
  frontClearance?: number;
  frameColor?: string;
  integrated?: boolean;
  drawers?: boolean;
  handles?: boolean;
  fixtures?: boolean;
  uppers?: boolean;
  hood?: boolean;
  enclosure?: boolean;
  count?: number;
  sashHinge?: SashHinge;
  sashSide?: SashSide;
  sashWidth?: number;
  sillHeight?: number;
  windowHeight?: number;
  sections?: number;
  sillProjection?: number;
  sillThickness?: number;
  sillExtend?: number;
  gangs?: number;
  usb?: boolean;
  finish?: string;
  standard?: string;
  socketLayout?: string;
  switchKind?: string;
  outletKind?: string;
  lightKind?: string;
  drainKind?: string;
  water?: string;
  mount?: string;
  diameter?: number;
  toLevel?: string;
  rise?: number;
  steps?: number;
  width?: number;
  going?: number;
  landing?: number;
  landingType?: string;
  turn?: string;
  handrail?: string;
  openRisers?: boolean;
  walkLine?: boolean;
  openingAbove?: boolean;
};
export type FurnitureKey = keyof Furniture;
export type FurnitureRecord = Record<string, FurnitureValue>;
export type FurniturePatch = Partial<Omit<Furniture, 'id'>>;

export type Measure = { a: Point; b: Point; label?: number };
export type Opening = z.infer<typeof openingSchema>;
export type FloorPlan = z.infer<typeof floorPlanSchema>;
export type FloorPlanInput = z.input<typeof floorPlanSchema>;
export type Baseline = z.infer<typeof baselineSchema>;
export type ProjectFinishes = z.infer<typeof projectFinishesSchema>;
export type EstimateSettings = z.infer<typeof estimateSettingsSchema>;
export type SavedQuote = z.infer<typeof savedQuoteSchema>;
export type WorkPlanSettings = z.infer<typeof workPlanSettingsSchema>;
export type HomeNote = z.infer<typeof noteSchema>;
export type NoteTarget = z.infer<typeof noteTargetSchema>;
export type Attachment = z.infer<typeof attachmentSchema>;
export type ServiceSystem = z.infer<typeof systemSchema>;
export type Bid = z.infer<typeof bidSchema>;

export type Site = {
  latitude: number;
  longitude: number;
  timeZone: string;
  north?: number;
  label?: string;
};

export type Floor = {
  furniture: Furniture[];
  rooms: Record<string, RoomSettings>;
  architecture?: Architecture;
  demolished?: string[];
  measures?: Measure[];
  areaMeasurements?: Polygon[];
  baseline?: Baseline;
};
export type LevelContent = Floor;
export type Level = {
  id: string;
  name?: string;
  slab?: number;
  elevation?: number;
  content?: LevelContent;
};
export type Project = Floor & {
  layoutType?: string;
  site?: Site;
  finishes?: ProjectFinishes;
  estimateSettings?: EstimateSettings;
  quoteSnapshots?: SavedQuote[];
  insights?: { dismissed?: string[] };
  workPlan?: WorkPlanSettings;
  notes?: HomeNote[];
  attachments?: Attachment[];
  systems?: ServiceSystem[];
  bids?: Bid[];
  levels?: Level[];
  activeLevelId?: string;
  archVersion?: number;
};
