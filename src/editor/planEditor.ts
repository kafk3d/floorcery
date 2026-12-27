import type { AlignMode, DistributeMode } from '../furniture/core/alignmentEngine.ts';
import type { TargetResolver } from '../homeRecord/notes.ts';
import type { RoomFact } from '../insights/planFacts.ts';
import type { RoomUse } from '../insights/roomUses.ts';
import type {
  CatalogItem,
  LibraryItem,
  LibraryMetadata,
  ModelLibraryItem,
  PatternMaterial,
} from '../types/catalog.ts';
import type {
  FocusOptions,
  PlanLabelReport,
  Selection,
  TranslateParams,
  ViewInset,
  ViewMode,
} from '../types/editor.ts';
import type {
  Architecture,
  FullArchitecture,
  Furniture,
  LegacyDoor,
  LegacySlide,
  LegacyWall,
  LegacyWallKind,
  Measure,
  NoteTarget,
  Pair,
  Point,
  Polygon,
  Project,
  Rect,
  Room,
  RoomSettings,
  Wall,
} from '../types/project.ts';
import { h, render, watch } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { indexLibraryItem, searchLibrary } from '../services/librarySearch.ts';
import { brandLogoMarkup, brandLogos } from '../data/brandLogos.ts';
import { expandedFloorPatterns } from '../materials/floorPatterns.ts';
import { expandedPlanSymbol, texturedPlanSymbol } from '../furniture/models/expandedSymbols.ts';
import {
  embedPlanIllustrations,
  furnishedPlanSymbol,
  furnitureIllustrationUrl,
  furnitureSurface,
  furnitureSurfacePatterns,
  illustrationReady,
  technicalFurnitureLayer,
} from '../furniture/models/planIllustrations.ts';
import { registerEditorHost } from '../services/editorHost.ts';
import { createRenderCapture } from '../services/renderCapture.ts';
import { sanitizeProjectStrings, validateProject } from '../services/projectValidation.ts';
import {
  catalog,
  describeCatalogItem,
  placementProperties,
  catalogLabelKey,
} from '../services/catalogIndex.ts';
import { englishText, localeState, sourceEnglish, translateName } from '../i18n/index.ts';
import { authorizeExport } from '../services/exportAccess.ts';
import { createProjectQuote, projectQuoteSettings } from '../estimates/quoteEngine.ts';
import { formatCurrency } from '../i18n/currency.ts';
import { createProjectStore } from '../stores/projectStore.ts';
import { createSelectionManager } from './selectionManager.ts';
import { createSvgRenderer, setSvgLayerMarkup } from './svgRendering.ts';
import {
  pointInPolygon,
  createTextMeasurer,
  fitFurnitureLabel,
  layoutDimensionText,
  mergeShortSegments,
  placeRoomLabel,
  polylabel,
  roomLabelLines,
} from './planAnnotations.ts';
import {
  area,
  perim,
  bbox,
  aabb,
  fmt,
  ping,
  areaUnit,
  norm,
  setAreaDisplay,
} from './planMetrics.ts';
import {
  areaMeasurementLimit,
  movePolygonHandle,
  polygonPointLimit,
  validPlanPolygon,
  type PolygonHandle,
} from './planPolygons.ts';
import { areaDraftMarkup, areaMeasurementMarkup, floorOutlineMarkup } from './planPolygonMarkup.ts';
import { createHistoryManager } from './historyManager.ts';
import { createCommandSystem } from './commandSystem.ts';
import { createPointerController } from './pointerController.ts';
import { collectPlanIssues, chooseIssueSummary, makeDimensionLabel } from './planDiagnostics.ts';
import {
  queueProjectBackup,
  saveLegacyProject,
  recoverProject,
  flushProjectBackups,
} from '../services/projectStorage.ts';
import { createEditorApi } from './editorApi.ts';
import { inferRoomUse, roomUses } from '../insights/roomUse.ts';
import { netFloorArea } from '../insights/netFloorArea.ts';
import { renovationScope } from '../estimates/renovationScope.ts';
import { roomFacts } from '../insights/planFacts.ts';
import {
  centreHeight,
  isServicePoint,
  isWallMounted,
  serviceGroup,
  mountServicePoint,
} from '../furniture/models/serviceTypes.ts';
import { applyInstallationDefaults } from '../installation/installationSettings.ts';
import { isStair, mountStair, resizeStair, stairFootprint } from '../furniture/models/stairSpec.ts';
import {
  activeLevelId,
  levelContent,
  levelStack,
  levelVoids,
  projectLevels,
  stairTarget,
  swapActiveLevel,
  syncLevelStairs,
  withLevel,
} from '../architecture/core/levels.ts';
import { levelState } from '../stores/levelState.ts';
import { sunStudy } from '../stores/sunStudy.ts';
import { defaultSite } from '../data/cities.ts';
import { isoDateInZone, sunAt } from '../services/solarPosition.ts';
import { sunPatches, sunShadows } from '../architecture/core/sunPatches.ts';
import { plankPatternId, plankPatternMarkup } from '../materials/plankLayout.ts';
import {
  flooringProduct,
  flooringWaste,
  layoutPatterns,
  normalLayout,
  searchFlooring,
} from '../catalog/flooring.ts';
import { projectWalls } from './projectGeometry.ts';
import {
  applyRoomPlan,
  followWallsSync,
  wallSignature,
} from '../architecture/core/roomDetection.ts';
import { setStairLabels, stairLabelZone } from '../furniture/models/stairSymbols.ts';
import {
  snapServicePoint,
  placeServiceNearWall,
  serviceWallFields,
  moveServiceAlongWall,
  serviceSelection,
  serviceSchedule,
  servicePrintMarkup,
  serviceStackMap,
} from './serviceEditing.ts';
import { serviceStackBadge, serviceStackPrintLabel } from '../furniture/models/servicesSymbols.ts';
import { phaseChanges, phaseMarkup } from '../architecture/core/phases.ts';
import {
  bindSystemField,
  captureWallServices,
  carryWallServices,
  clearSystemDraft,
  systemFieldMarkup,
  systemTagMarkup,
} from './systemEditing.ts';
import { isConnectable } from '../furniture/models/serviceSystems.ts';
import {
  legacyWallToSegment,
  signatureOfWall,
} from '../architecture/adapters/legacyLayoutAdapter.ts';
import { registerEditorApi, isManualInteraction } from '../services/agentConnection.ts';
import { refreshModelCatalog } from '../furniture/models/modelStore.ts';
const openModelManager = async (
  options: Parameters<typeof import('../services/modelManager.ts').openModelManager>[0],
) => (await import('../services/modelManager.ts')).openModelManager(options);
import {
  rotateFurnitureSet,
  makeFurnitureGroup,
  clearFurnitureGroup,
} from '../furniture/core/groupEngine.ts';
import { alignFurniture, distributeFurniture } from '../furniture/core/alignmentEngine.ts';
import {
  checkFurnitureCollision,
  polygonForFurniture,
  excludedFurniture,
} from '../furniture/core/collisionEngine.ts';
import { calculateFurnitureSnap, wallSegmentsFromPlan } from '../furniture/core/snapEngine.ts';
import { projectCeilingHeight } from '../architecture/core/projectHeights.ts';
import { windowSpec, isStandardWindow, isWindow } from '../architecture/core/windowSpec.ts';
import {
  furniturePropertyFields,
  applyFurnitureProperties,
  hasOpeningClearance,
} from '../models/furnitureSpec.ts';
import { openingClearance } from '../insights/openingClearance.ts';
import { isOpening, wallCentreLines, placeOpening } from '../architecture/core/openingPlacement.ts';
const showFurniturePreview = async (item: LibraryItem) =>
  (await import('../services/furniturePreview3d.ts')).showFurniturePreview(item);
import { sceneController, ensureScene } from '../services/sceneController.ts';
import { editorPreferences, resolveAreaDisplay } from '../services/editorPreferences.ts';
import {
  actionsClass,
  btnClass,
  btnIconClass,
  btnNarrowClass,
  btnOutlineClass,
  btnRowClass,
  checkInputClass,
  checkMarkClass,
  checkWrapperClass,
  formClass,
  inputClass,
  statValueClass,
  statsClass,
  totalClass,
} from '../components/ui.ts';
import { synchronizeWallSegments, normalizeArchitecture } from '../architecture/core/wallEngine.ts';
import { segmentFootprint, length as segmentLength } from '../architecture/core/geometry.ts';
import {
  snapEndpoint,
  joinFootprints,
  rectWallCorners,
  openingRects,
} from '../architecture/core/cornerEngine.ts';
import { insertWallAtJunctions, snapToJunction } from '../architecture/core/junctionEngine.ts';
import { viewerProject, viewState } from '../stores/viewState.ts';
import { isPanelCollapsed, setPanelOpen } from '../stores/sidebarState.ts';
import { observeSelects } from '../components/selectEnhancer.ts';
import { currentPlan } from '../services/planSession.ts';
import { createPlanTools } from '../services/planTools.ts';
import { hatchPattern, printViewCss } from '../print/printSheet.ts';
import { catalogSectionIds, catalogSectionOf, catalogSections } from '../catalog/taxonomy.ts';
import { layouts, LAYOUT_GUIDES, layoutFurniture } from '../layouts/index.ts';
import { R, shell, entry } from '../layouts/shared.ts';
import { MATS, LIB, typeColor } from '../data/catalog.ts';
import { isSizePreset } from '../data/furnitureSizePresets.ts';
import { F, uid } from '../models/furniture.ts';
import { readableId, usedIds } from '../models/readableIds.ts';
import { createEmptyGeometry } from '../layouts/EmptyLayout.ts';
import { showsCounterFixtures } from '../models/counterFixtures.ts';
import { houseBounds, resizeArchitecture } from '../models/houseGeometry.ts';
import { balconyPresets } from '../data/balconyPresets.ts';
import { defaultDoorHeight, doorTop } from '../architecture/core/doorHeight.ts';
import { isSwingDoor } from '../architecture/core/walkOpenings.ts';
import { doorSwing } from '../architecture/core/doorSwing.ts';
import {
  doorGlassDefaults,
  doorGlassKeys,
  doorGlassLimits,
  doorGlassSize,
  doorPane,
  placedLeafHeight,
} from '../architecture/core/doorGlass.ts';
import { completeCatalog } from '../data/completeCatalog.ts';
import { subtractZone } from '../models/roomZones.ts';
import { createTargetResolver, noteAnchors } from '../homeRecord/notes.ts';
import { builtinExtras } from '../models/builtinExtras.ts';
import { planBounds, planViewFor } from '../scenes/cameraPoses.ts';
import { homeRecordState } from '../stores/homeRecordState.ts';
export type LiveDraft = Project & { archVersion?: number };
export type LiveProject = LiveDraft &
  Required<Pick<Project, 'architecture' | 'demolished' | 'measures' | 'layoutType'>>;
export type EditorLayers = {
  dims: boolean;
  labels: boolean;
  furn: boolean;
  grid: boolean;
  bearing: boolean;
  wallSnap: boolean;
  smartSnap: boolean;
  collisionWarnings: boolean;
  customDimensions: boolean;
  diagnostics: boolean;
  printView: boolean;
  circuitLabels: boolean;
  levelBelow: boolean;
  phases?: boolean;
};
export type EditorUi = {
  tool: string;
  sel: Selection | null;
  mA: Point | null;
  mCur: Point | null;
  wallStart: Point | null;
  wallCursor: Point | null;
  layers: EditorLayers;
  construction: boolean;
  savedLayers: EditorLayers | null;
  sideHover?: { from: Pair; to: Pair } | null;
};
export type PlanView = { x0: number; y0: number; s: number };
export type IdSelection = Extract<Selection, { id: string }>;
export type FloorOutlineDraft = {
  id: string;
  base: string;
  poly: Polygon;
  handle?: PolygonHandle | null;
};

setAreaDisplay(resolveAreaDisplay(localeState.locale));
const WALLS: LegacyWall[] = [],
  WINS: Rect[] = [],
  DOORS: LegacyDoor[] = [],
  SLIDES: LegacySlide[] = [],
  ROOMS: Room[] = [];
let WALL_SEGMENTS: Wall[] = [];
let stateReady = false;
let ceilingHeight: number | undefined;
const ANGLED_WALLS: Wall[] = [];

const LANG_KEY = 'huxing-lang';
const LANGS: string[] = [
  'en',
  'zh',
  'zh-TW',
  'ja',
  'ko',
  'tr',
  'ru',
  'vi',
  'th',
  'de',
  'es',
  'fr',
  'uk',
  'pl',
  'pt-BR',
  'ar',
  'fa',
  'id',
  'it',
  'el',
  'zht',
];
let LANG = (() => {
  try {
    const l = localStorage.getItem('floorplan:locale') || localStorage.getItem(LANG_KEY);
    return l === 'zh-TW' ? 'zht' : LANGS.includes(l as string) ? (l as string) : 'en';
  } catch (e) {
    return 'en';
  }
})();
const tr = (text: string, params?: TranslateParams): string =>
  window.floorplanTranslate?.(text, params) ?? text;
const T = (key: string, params?: TranslateParams): string =>
  window.floorplanTranslate?.(key, params) ?? key;
const money = (value: number | null | undefined): string =>
  formatCurrency(value, LANG, projectQuoteSettings(state).currency);
const nm = (value: string | null | undefined): string => translateName(value);

function applyStaticLang() {
  document.documentElement.lang = LANG === 'zht' ? 'zh-TW' : LANG;
  if (!readOnly) document.title = 'Floorcery — Floor plan editor';
  document.querySelectorAll<HTMLElement>('[data-en]').forEach((el) => {
    if (el.closest('.ribbon, .admin-page, .login-page, .help-overlay')) return;
    el.dataset.zh ??= el.textContent as string;
    el.textContent = tr(el.dataset.en as string);
  });
  document.querySelectorAll<HTMLElement>('[data-en-title]').forEach((el) => {
    if (el.closest('.ribbon, .admin-page, .login-page, .help-overlay')) return;
    el.dataset.zhTitle ??= el.title;
    el.title = tr(el.dataset.enTitle as string);
  });
  document.querySelectorAll<HTMLElement>('#langSel [data-lang]').forEach((b) => {
    const on = b.dataset.lang === LANG;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function applyLayoutGeometry(type: string): void {
  const p = layouts[type].geometry;
  ceilingHeight = p.ceilingHeight;
  const walls =
    type === '3' || p.complete
      ? p.walls
      : [
          ...shell(p.doors?.find((d) => d.entry)?.rect || entry.rect, p.height || 10560),
          ...p.walls,
        ];
  const doors = (type === '3' ? p.doors : p.doors) as LegacyDoor[];
  ROOMS.splice(0, ROOMS.length, ...structuredClone(p.rooms));
  WALLS.splice(0, WALLS.length, ...structuredClone(walls));
  WALL_SEGMENTS = synchronizeWallSegments(WALLS);
  ANGLED_WALLS.length = 0;
  WINS.splice(
    0,
    WINS.length,
    ...structuredClone<Rect[]>(
      p.wins || [
        [1800, -240, 3600, 0],
        [7000, -240, 9000, 0],
        [10270, 6500, 10510, 9000],
      ],
    ),
  );
  DOORS.splice(0, DOORS.length, ...structuredClone(doors));
  SLIDES.splice(0, SLIDES.length, ...structuredClone(p.slides || []));
}

function moveArchitecturalWindowsIntoFurniture(furniture: Furniture[]): void {
  if (!WINS.length) return;
  const converted: Furniture[] = WINS.map(([x0, y0, x1, y1]) => {
    const horizontal = x1 - x0 >= y1 - y0;
    return F(
      'windowbuilt',
      'Building Window',
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      horizontal ? x1 - x0 : y1 - y0,
      horizontal ? y1 - y0 : x1 - x0,
      horizontal ? 0 : 90,
      '#b9dce9',
    );
  });
  furniture.push(...converted);
  WINS.splice(0, WINS.length);
}

function makeState(type: string = '3'): LiveProject {
  applyLayoutGeometry(type);
  setPlanBounds(type);
  const rooms: Record<string, RoomSettings> = {};
  ROOMS.forEach((r) => (rooms[r.id] = { name: r.name, mat: r.mat }));
  const furniture = layoutFurniture(type);
  moveArchitecturalWindowsIntoFurniture(furniture);
  return {
    layoutType: type,
    furniture,
    rooms,
    architecture: captureArchitecture(rooms),
    demolished: [],
    measures: [],
    archVersion: 0,
  };
}

function defaultState(): LiveProject {
  return makeState('3');
}

const STORE = 'huxing-design-v1';
const ARCHITECTURE_VERSION = 2;

function captureArchitecture(roomSettings: Record<string, RoomSettings> = {}): FullArchitecture {
  return {
    version: ARCHITECTURE_VERSION,
    ...(Number.isFinite(ceilingHeight) ? { ceilingHeight } : {}),
    walls: structuredClone(WALLS),
    wallSegments: structuredClone([
      ...(WALL_SEGMENTS = synchronizeWallSegments(WALLS, WALL_SEGMENTS, takenIds)),
      ...ANGLED_WALLS,
    ]),
    angledWalls: structuredClone(ANGLED_WALLS),
    wallSchemaVersion: 1,
    windows: structuredClone(WINS),
    doors: structuredClone(DOORS),
    slides: structuredClone(SLIDES),
    rooms: structuredClone(ROOMS).map((room) => {
      const { id, poly, at } = room;
      return { ...room, ...roomSettings[id], id, poly, at };
    }),
  };
}
function hasArchitecture(a: Architecture | undefined): a is FullArchitecture {
  return (
    !!a &&
    Array.isArray(a.walls) &&
    Array.isArray(a.windows) &&
    Array.isArray(a.doors) &&
    Array.isArray(a.slides) &&
    Array.isArray(a.rooms)
  );
}
function restoreArchitecture(a: Architecture | undefined): boolean {
  if (!hasArchitecture(a)) return false;

  const architecture: FullArchitecture = JSON.parse(JSON.stringify(a));
  ceilingHeight = architecture.ceilingHeight;
  const normalized = normalizeArchitecture(architecture);
  WALLS.splice(0, WALLS.length, ...structuredClone(normalized.walls));
  WALL_SEGMENTS = normalized.wallSegments.filter((seg) => seg.legacyRect);
  ANGLED_WALLS.splice(
    0,
    ANGLED_WALLS.length,
    ...structuredClone(
      architecture.angledWalls || normalized.wallSegments.filter((seg) => !seg.legacyRect),
    ),
  );
  WINS.splice(0, WINS.length, ...structuredClone(architecture.windows));
  DOORS.splice(0, DOORS.length, ...structuredClone(architecture.doors));
  SLIDES.splice(0, SLIDES.length, ...structuredClone(architecture.slides));
  ROOMS.splice(0, ROOMS.length, ...structuredClone(architecture.rooms));
  return true;
}
function syncArchitecture(): void {
  if (!state) return;
  state.architecture = captureArchitecture(state.rooms || {});
}
function load(): LiveProject | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) as string);
    if (s && Array.isArray(s.furniture)) return fixState(s);
  } catch (e) {}
  return null;
}
const emptyArchitecture = (): Architecture => ({
  version: ARCHITECTURE_VERSION,
  walls: [],
  windows: [],
  doors: [],
  slides: [],
  rooms: [],
});
function fixState(s: Project): LiveProject {
  sanitizeProjectStrings(s);
  const levels = projectLevels(s),
    active = activeLevelId(s);
  if (levels.length > 1) {
    for (const level of levels)
      if (level.id !== active)
        withLevel(s, level.id, () => {
          if (!hasArchitecture(s.architecture))
            s.architecture = { ...emptyArchitecture(), ...s.architecture };
          fixFloor(s);
        });
    if (!hasArchitecture(s.architecture))
      s.architecture = { ...emptyArchitecture(), ...s.architecture };
  }
  fixFloor(s);
  syncLevelStairs(s);
  return s as LiveProject;
}
function fixFloor(s: LiveDraft): void {
  const type: string = LAYOUT_GUIDES[s.layoutType as string] ? (s.layoutType as string) : '3';
  const shouldRefreshDefaultArchitecture = !hasArchitecture(s.architecture);
  if (!shouldRefreshDefaultArchitecture && restoreArchitecture(s.architecture)) {
  } else {
    applyLayoutGeometry(type);
  }

  const convertedWindows: Furniture[] = [];
  moveArchitecturalWindowsIntoFurniture(convertedWindows);
  for (const f of convertedWindows) {
    const exists = s.furniture.some(
      (other) =>
        other.type === 'windowbuilt' &&
        Math.abs(other.cx - f.cx) < 3 &&
        Math.abs(other.cy - f.cy) < 3 &&
        Math.abs(other.w - f.w) < 3 &&
        Math.abs(other.d - f.d) < 3,
    );
    if (!exists) s.furniture.push(f);
  }
  const archRooms = Object.fromEntries(ROOMS.map((r) => [r.id, { name: r.name, mat: r.mat }]));
  s.rooms = Object.assign({}, archRooms, s.rooms || {});
  s.layoutType = type;
  s.demolished = s.demolished || [];
  s.measures = s.measures || [];
  s.archVersion = s.archVersion || 0;
  s.architecture = captureArchitecture(s.rooms);
}

const PX_MM = 25.4 / 96;
const COARSE = matchMedia('(pointer:coarse)').matches;
const TAP = COARSE ? 9 : 4;
const narrow = () => matchMedia('(max-width:1100px)').matches;
let BOUNDS = { x: -1850, y: -1750, w: 15600, h: 14100 };

function setPlanBounds(type: string): void {
  BOUNDS =
    type === '1'
      ? { x: -1500, y: -1550, w: 13300, h: 12100 }
      : { x: -1850, y: -1750, w: 15600, h: 14100 };
}
const $ = <T extends Element = HTMLElement>(s: string): T => document.querySelector(s) as T;
const svg = $<SVGSVGElement>('#plan');
let floorOutline: FloorOutlineDraft | null = null;
let areaDraft: Polygon = [];
let areaCursor: Pair | null = null;

const readOnly = !!viewerProject;
const initialStoredProject = readOnly ? fixState(viewerProject as Project) : load();
const projectStore = createProjectStore(initialStoredProject || defaultState());
let state: LiveProject = projectStore.getState() as LiveProject;
stateReady = true;

function replaceProject(next: Project): LiveProject {
  floorOutline = null;
  areaDraft = [];
  areaCursor = null;
  state = projectStore.replace(next) as LiveProject;
  return state;
}
setPlanBounds(state.layoutType);

if (!initialStoredProject) {
  const initialState = state;
  recoverProject()
    .then((recovered) => {
      if (!recovered || state !== initialState || undoStack.length || redoStack.length) return;
      replaceProject(fixState(recovered));
      setPlanBounds(state.layoutType);
      renderAll();
      toast(tr('ui.editor.plan.restored.from.local.backup'));
    })
    .catch((e) => console.warn('Could not load project backup', e));
}

const ui: EditorUi = {
  tool: 'select',
  sel: null,
  mA: null,
  mCur: null,
  wallStart: null,
  wallCursor: null,
  layers: {
    dims: true,
    labels: true,
    furn: true,
    grid: false,
    bearing: false,
    wallSnap: true,
    smartSnap: true,
    collisionWarnings: true,
    customDimensions: true,
    diagnostics: false,
    printView: false,
    circuitLabels: false,
    levelBelow: true,
  },
  construction: false,
  savedLayers: null,
};
let view: PlanView = { x0: 0, y0: 0, s: 0.06 };
let lastW = 0,
  lastH = 0;
const PLAN_FONT = "-apple-system,'PingFang SC','Microsoft YaHei',sans-serif";
const measureText = createTextMeasurer(PLAN_FONT, () =>
  document.createElement('canvas').getContext('2d'),
);
const zoomGate = (size: number, px: number = 6.5): string => {
  const min = px / size;
  return `data-min-zoom="${min.toFixed(5)}"${view.s < min ? ' data-zoom-hidden=""' : ''}`;
};
function syncZoomGates(): void {
  for (const node of svg.querySelectorAll<HTMLElement>('[data-min-zoom]'))
    node.toggleAttribute('data-zoom-hidden', view.s < Number(node.dataset.minZoom));
}
const history = createHistoryManager<LiveProject>({ limit: 150 });
const undoStack = history.undoEntries,
  redoStack = history.redoEntries;
const PHASE2_LAYERS_KEY = 'floorplan-layer-prefs-v2';
try {
  const layerPrefs: Partial<Record<keyof EditorLayers, unknown>> = readOnly
    ? {}
    : JSON.parse(localStorage.getItem(PHASE2_LAYERS_KEY) || '{}');
  for (const key of [
    'dims',
    'labels',
    'furn',
    'grid',
    'bearing',
    'wallSnap',
    'smartSnap',
    'collisionWarnings',
    'customDimensions',
    'diagnostics',
    'phases',
    'printView',
    'circuitLabels',
    'levelBelow',
  ] as const)
    if (typeof layerPrefs[key] === 'boolean') ui.layers[key] = layerPrefs[key] as boolean;
} catch {}

const selectionManager = createSelectionManager({ getFurniture: () => state.furniture });
const multiFurniture = selectionManager.ids;
function selectedFurniture(): Furniture[] {
  return state.furniture.filter((f) => multiFurniture.has(f.id));
}
function includeFurnitureGroup(id: string): string[] {
  const item = getF(id);
  return item?.groupId
    ? state.furniture.filter((f) => f.groupId === item.groupId).map((f) => f.id)
    : [id];
}
function updateMultiSelection(): void {
  syncMultiSelection();
  refreshArrangementButtons();
  refreshGroupButtons();
}
function syncMultiSelection(): void {
  selectionManager.reconcile(ui.sel);
}
function selectFurniture(id: string, additive: boolean = false): void {
  if ((ui.sel as IdSelection | null)?.id !== id) clearSystemDraft();
  ui.sel = selectionManager.selectFurniture(id, { additive, groupIds: includeFurnitureGroup(id) });
  svgRenderer.invalidate([8, 10]);
  svgRenderer.renderDirty();
  renderPanel();
  refreshGroupButtons();
}
function applyFurnitureArrangement(mode: AlignMode | DistributeMode): void {
  const items = selectedFurniture();
  if (items.length < 2) {
    toast(tr('ui.editor.hold.shift.to.select.at.least.2.items'));
    return;
  }
  const changes = mode.startsWith('distribute')
    ? distributeFurniture(items, mode as DistributeMode)
    : alignFurniture(items, mode as AlignMode);
  if (!changes.length) {
    toast(tr('ui.editor.this.feature.requires.at.least.3.items'));
    return;
  }
  mutate(() => {
    for (const change of changes) {
      const f = getF(change.id);
      if (f) {
        f.cx = change.cx;
        f.cy = change.cy;
      }
    }
  });
  toast(tr('ui.editor.furniture.arranged'));
}
function refreshArrangementButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-furn-arrange]').forEach((b) => {
    b.disabled = multiFurniture.size < 2;
  });
}
function refreshGroupButtons(): void {
  const n = selectedFurniture().length;
  document.querySelectorAll<HTMLButtonElement>('[data-furn-group]').forEach((b) => {
    b.disabled =
      b.dataset.furnGroup === 'create' ? n < 2 : !selectedFurniture().some((f) => f.groupId);
  });
}
function rotateFurnitureSelection(degrees: number): void {
  const selected = selectedFurniture();
  if (!selected.length) return toast(tr('ui.editor.please.select.furniture.first'));
  if (!Number.isFinite(degrees)) return toast(tr('ui.editor.please.enter.a.valid.angle'));
  const changes = rotateFurnitureSet(selected, degrees);
  mutate(() => {
    for (const change of changes) {
      const f = getF(change.id);
      if (f) Object.assign(f, change);
    }
  });
}
function groupFurnitureSelection(): void {
  const selected = selectedFurniture();
  if (selected.length < 2) return toast(tr('ui.editor.please.select.at.least.2.items'));
  const groupId = uid();
  mutate(() => {
    const oldGroups = new Set(selected.map((f) => f.groupId).filter(Boolean));
    const all = state.furniture.filter(
      (f) => selected.some((x) => x.id === f.id) || oldGroups.has(f.groupId),
    );
    makeFurnitureGroup(all, groupId);
    for (const item of all) multiFurniture.add(item.id);
  });
  toast(tr('ui.editor.furniture.grouped'));
}
function ungroupFurnitureSelection(): void {
  const selected = selectedFurniture(),
    ids = new Set(selected.map((f) => f.groupId).filter(Boolean));
  if (!ids.size) return toast(tr('ui.editor.selected.furniture.is.not.grouped'));
  mutate(() => clearFurnitureGroup(state.furniture, ids));
  toast(tr('ui.editor.group.disbanded'));
}

function save(): void {
  if (readOnly) return;
  syncArchitecture();
  window.dispatchEvent(new CustomEvent('floorplan:project-saved'));
  const legacyOK = saveLegacyProject(state);

  const reportBackupError = (e: unknown): void => {
    console.error('Project backup failed', e);
    window.dispatchEvent(
      new CustomEvent('floorplan:storage-error', {
        detail: { message: 'Backup failed; export the project as JSON to save it' },
      }),
    );
  };
  try {
    queueProjectBackup(state).catch(reportBackupError);
  } catch (error) {
    reportBackupError(error);
  }
  if (!legacyOK) toast(tr('ui.editor.local.storage.low.attempting.indexeddb.backup'));
}
const snap = () => history.snapshot(state);

function reconcileRoomsWithWalls(before: string | null): void {
  if (readOnly || !before) return;
  const previous = JSON.parse(before);
  if (wallSignature(previous) === wallSignature(state)) return;
  const plan = followWallsSync(previous, state, { materials: MATS });
  if (!plan) return;
  applyRoomPlan(state, plan);
  ROOMS.splice(0, ROOMS.length, ...JSON.parse(JSON.stringify(state.architecture.rooms)));
  validateSel();
}
function recordChange(before: string): boolean {
  syncArchitecture();
  reconcileRoomsWithWalls(before);
  syncLevelStairs(state);
  if (!history.record(before, state)) return false;
  save();
  return true;
}
function publishProjectChange(event: { changed?: boolean }): void {
  if (event.changed)
    window.dispatchEvent(
      new CustomEvent('floorplan:project-change', {
        detail: { ...event, revision: projectStore.revision, layoutType: state.layoutType },
      }),
    );
  renderAll();
}
const commandSystem = createCommandSystem({
  snapshot: snap,
  restore: (before) => {
    replaceProject(JSON.parse(before));
    restoreArchitecture(state.architecture);
  },
  record: recordChange,
  onChange: publishProjectChange,
});
function commit(before: string, name: string = 'edit-drag') {
  return commandSystem.complete(before, { name });
}
function cancelCommand(before: string, name: string = 'edit-drag') {
  return commandSystem.cancel(before, { name });
}
function mutate(fn: () => void, name: string = 'edit') {
  if (readOnly) return;
  return commandSystem.execute({ name, execute: () => projectStore.batch(fn) });
}

function restoreSnapshot(next: LiveProject | null): boolean {
  if (next === null) return false;
  replaceProject(next);
  if (!restoreArchitecture(state.architecture)) applyLayoutGeometry(state.layoutType);
  validateSel();
  save();
  renderAll();
  window.dispatchEvent(
    new CustomEvent('floorplan:project-change', {
      detail: {
        changed: true,
        type: 'restore',
        revision: projectStore.revision,
        layoutType: state.layoutType,
      },
    }),
  );
  return true;
}
function undo(): void {
  if (!restoreSnapshot(history.undo(state))) toast(tr('ui.editor.nothing.to.undo'));
}
function redo(): void {
  restoreSnapshot(history.redo(state));
}
function validateSel(): void {
  if (ui.sel?.kind === 'furn' && !getF(ui.sel.id)) ui.sel = null;
  if (ui.sel?.kind === 'room' && !ROOMS.some((room) => room.id === (ui.sel as IdSelection).id))
    ui.sel = null;
  syncMultiSelection();
  refreshGroupButtons();
}
const getF = (id: string | null | undefined): Furniture | undefined =>
  state.furniture.find((f) => f.id === id);

function snapRects() {
  return WALLS.filter((w, i) => !state.demolished.includes('w' + i)).concat(WINS);
}

function hex2rgb(h: string): number[] {
  h = h.replace('#', '');
  if (h.length === 3)
    h = h
      .split('')
      .map((c: string) => c + c)
      .join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(h: string, k: number): string {
  const f = (v: number): number =>
    Math.max(0, Math.min(255, Math.round(k > 1 ? v + (255 - v) * (k - 1) * 2 : v * k)));
  return (
    '#' +
    hex2rgb(h)
      .map((v) => f(v).toString(16).padStart(2, '0'))
      .join('')
  );
}

function buildDefs(): void {
  plankDefs.clear();
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  const plank = (
    id: string,
    base: string,
    line: string,
  ): string => `<pattern id="m-${id}" patternUnits="userSpaceOnUse" width="1800" height="360">
      <rect width="1800" height="360" fill="${base}"/>
      <path d="M0 0H1800M0 180H1800M1200 0V180M600 180V360" stroke="${line}" stroke-width="8"/>
      <path d="M100 70Q500 60 900 85T1700 75M200 260Q700 250 1100 275T1750 262" stroke="${line}" stroke-width="4" fill="none" opacity=".4"/></pattern>`;
  const tile = (
    id: string,
    size: number,
    base: string,
    line: string,
  ): string => `<pattern id="m-${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}">
      <rect width="${size}" height="${size}" fill="${base}"/><path d="M0 0H${size}M0 0V${size}" stroke="${line}" stroke-width="8"/></pattern>`;
  $('#defs').innerHTML =
    expandedFloorPatterns() +
    furnitureSurfacePatterns +
    plank('wood', isHand ? '#f2e5d5' : '#eedecb', isHand ? '#ddcbb6' : '#d8c2aa') +
    plank('walnut', isHand ? '#c7b29c' : '#bda188', isHand ? '#a8947e' : '#9d8169') +
    tile('tile800', 800, isHand ? '#f7f4ed' : '#f6f3ed', isHand ? '#e3dcd1' : '#e5dfd5') +
    tile('tile600', 600, isHand ? '#f1f3f0' : '#eef1ef', isHand ? '#dadfd9' : '#d7ddd9') +
    tile('antislip', 300, isHand ? '#e8edec' : '#e5ebea', isHand ? '#d0d8d6' : '#cbd4d2') +
    `<pattern id="m-marble" patternUnits="userSpaceOnUse" width="1200" height="1200">
      <rect width="1200" height="1200" fill="${isHand ? '#faf7f2' : '#faf8f5'}"/><path d="M0 0H1200M0 0V1200" stroke="${isHand ? '#e7dec9' : '#e8dfd5'}" stroke-width="8"/>
      <path d="M-50 300C250 260 380 520 700 470S1100 640 1260 600M200 1200C300 950 520 980 640 820" stroke="${isHand ? '#dcd2bf' : '#ded5c7'}" stroke-width="8" fill="none"/></pattern>
    <pattern id="m-terrazzo" patternUnits="userSpaceOnUse" width="500" height="500">
      <rect width="500" height="500" fill="${isHand ? '#ece3d6' : '#ece5da'}"/>
      <circle cx="60" cy="80" r="18" fill="#b9a58c"/><circle cx="310" cy="140" r="14" fill="#8fa3a0"/><circle cx="190" cy="330" r="22" fill="#c9b7a2"/>
      <circle cx="420" cy="400" r="16" fill="#a88f76"/><circle cx="90" cy="440" r="11" fill="#8fa3a0"/><circle cx="440" cy="40" r="9" fill="#b9a58c"/></pattern>
    <pattern id="m-carpet" patternUnits="userSpaceOnUse" width="120" height="120">
      <rect width="120" height="120" fill="${isHand ? '#ded8ce' : '#d9d4cc'}"/><circle cx="30" cy="30" r="8" fill="#c9c3ba"/><circle cx="90" cy="90" r="8" fill="#c9c3ba"/></pattern>
    <pattern id="grid" patternUnits="userSpaceOnUse" width="1000" height="1000">
      <path d="M500 0V1000M0 500H1000" stroke="${isHand ? '#eae1d2' : '#eae4d8'}" stroke-width="8"/><path d="M0 0V1000M0 0H1000" stroke="${isHand ? '#dbd1c0' : '#ddd6c9'}" stroke-width="14"/></pattern>
    <filter id="handDrawnFilter" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" xChannelSelector="R" yChannelSelector="G" />
    </filter>
    <filter id="handDrawnShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="8" dy="12" stdDeviation="8" flood-color="#543d2b" flood-opacity="0.25" />
    </filter>
    <filter id="furn-shadow" x="-35%" y="-35%" width="170%" height="170%">
      <feDropShadow dx="6" dy="15" stdDeviation="13" flood-color="#30251b" flood-opacity=".20"/>
    </filter>
    ${hatchPattern}<style>${printViewCss}</style>`;
}

const ST =
  'stroke="#443f3b" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
const ST_FINE =
  'stroke="#7d7368" stroke-width="0.7" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
const ST_FAINT =
  'stroke="#b2a89c" stroke-width="0.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
const rc = (
  x: number,
  y: number,
  w: number,
  h: number,
  f: string | undefined,
  ex: string = '',
): string =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" fill="${f}" ${ST} ${ex}/>`;
const ec = (cx: number, cy: number, rx: number, ry: number, f: string, ex: string = ''): string =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(0, rx)}" ry="${Math.max(0, ry)}" fill="${f}" ${ST} ${ex}/>`;
const ln = (x1: number, y1: number, x2: number, y2: number, ex: string = ''): string =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${ST} ${ex}/>`;
const pa = (d: string, f: string = 'none', ex: string = ''): string =>
  `<path d="${d}" fill="${f}" ${ST} ${ex}/>`;
const DASH = 'stroke-dasharray="4 3"';

function plantSvg(
  cx: number,
  cy: number,
  r: number,
  potCol: string = '#c48a60',
  leafCol: string = '#5f8a69',
): string {
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${potCol}" ${ST}/>`;
  const n = 8,
    lr = r * 0.75,
    lw = r * 0.38;
  for (let k = 0; k < n; k++) {
    const angle = (k * 360) / n;
    const lcol = k % 2 === 0 ? leafCol : shade(leafCol, 1.14);
    s += `<ellipse cx="${cx}" cy="${cy - r * 0.45}" rx="${lw}" ry="${lr}" transform="rotate(${angle} ${cx} ${cy})" fill="${lcol}" ${ST}/>`;
  }
  s += `<circle cx="${cx}" cy="${cy}" r="${r * 0.28}" fill="#3d5a44" ${ST}/>`;
  return s;
}

function bookSvg(
  bx: number,
  by: number,
  bw: number,
  bh: number,
  col: string = '#475569',
  rot: number = 0,
): string {
  const trans = rot ? `transform="rotate(${rot} ${bx + bw / 2} ${by + bh / 2})"` : '';
  return `<g ${trans}>
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="2" fill="${col}" ${ST_FINE}/>
    <rect x="${bx + 2}" y="${by + 2}" width="${bw - 4}" height="${bh - 4}" fill="#faf7f2" opacity="0.9"/>
    <line x1="${bx + bw * 0.42}" y1="${by}" x2="${bx + bw * 0.42}" y2="${by + bh}" stroke="${col}" stroke-width="0.8"/>
  </g>`;
}

function cupSvg(cx: number, cy: number, r: number = 26): string {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" ${ST_FINE}/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.72}" fill="#5a3d2e"/>
    <path d="M${cx + r * 0.8} ${cy - r * 0.3} Q${cx + r * 1.5} ${cy} ${cx + r * 0.8} ${cy + r * 0.3}" fill="none" ${ST_FINE}/>`;
}

function laptopSvg(cx: number, cy: number, w: number = 240, d: number = 160): string {
  const x = cx - w / 2,
    y = cy - d / 2;
  const kw = w * 0.82,
    kh = d * 0.46;
  const kx = cx - kw / 2,
    ky = y + d * 0.15;
  const tw = w * 0.28,
    th = d * 0.22;
  const tx = cx - tw / 2,
    ty = y + d * 0.68;
  return `<rect x="${x}" y="${y}" width="${w}" height="${d}" rx="8" fill="#d8dcde" ${ST}/>
    <rect x="${x + 4}" y="${y + 4}" width="${w - 8}" height="${d - 8}" rx="5" fill="#f1f3f5"/>
    <rect x="${kx}" y="${ky}" width="${kw}" height="${kh}" rx="3" fill="#2d3748" ${ST_FINE}/>
    <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="2" fill="#cbd5e1" ${ST_FAINT}/>`;
}

const HD_ST =
  'stroke="#43362a" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
const HD_FINE =
  'stroke="#6c5a48" stroke-width="0.75" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
const HD_FAINT =
  'stroke="#9c8774" stroke-width="0.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
const hdRc = (
  x: number,
  y: number,
  w: number,
  h: number,
  f: string | undefined,
  ex: string = '',
): string =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" fill="${f}" ${HD_ST} ${ex}/>`;
const hdEc = (cx: number, cy: number, rx: number, ry: number, f: string, ex: string = ''): string =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(0, rx)}" ry="${Math.max(0, ry)}" fill="${f}" ${HD_ST} ${ex}/>`;
const hdLn = (x1: number, y1: number, x2: number, y2: number, ex: string = ''): string =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${HD_ST} ${ex}/>`;
const hdPa = (d: string, f: string = 'none', ex: string = ''): string =>
  `<path d="${d}" fill="${f}" ${HD_ST} ${ex}/>`;

function hdPlantSvg(
  cx: number,
  cy: number,
  r: number,
  potCol: string = '#bf7049',
  leafCol: string = '#4d7553',
): string {
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${potCol}" ${HD_ST}/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="${r * 0.82}" fill="#543825" ${HD_FINE}/>`;
  const leaves = [
    { a: 0, scale: 1.0, col: '#466f4c' },
    { a: 45, scale: 0.9, col: '#5b8761' },
    { a: 90, scale: 1.05, col: '#3d6343' },
    { a: 135, scale: 0.88, col: '#729e78' },
    { a: 180, scale: 1.0, col: '#4e7754' },
    { a: 225, scale: 0.92, col: '#5b8761' },
    { a: 270, scale: 1.05, col: '#3a5e3f' },
    { a: 315, scale: 0.88, col: '#6a9670' },
  ];
  for (const l of leaves) {
    const lr = r * 0.95 * l.scale,
      lw = r * 0.44 * l.scale;
    s += `<g transform="rotate(${l.a} ${cx} ${cy})">
      <path d="M${cx} ${cy} C${cx - lw} ${cy - lr * 0.4} ${cx - lw * 0.8} ${cy - lr * 0.85} ${cx} ${cy - lr} C${cx + lw * 0.8} ${cy - lr * 0.85} ${cx + lw} ${cy - lr * 0.4} ${cx} ${cy} Z" fill="${l.col}" ${HD_ST}/>
      <line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - lr * 0.88}" stroke="#2a452e" stroke-width="0.8" vector-effect="non-scaling-stroke"/>
    </g>`;
  }
  s += `<circle cx="${cx}" cy="${cy}" r="${r * 0.22}" fill="#2a452e"/>`;
  return s;
}

function hdPillow(
  px: number,
  py: number,
  pw: number,
  ph: number,
  col: string,
  rot: number = 0,
): string {
  const trans = rot ? `transform="rotate(${rot} ${px + pw / 2} ${py + ph / 2})"` : '';
  return `<g ${trans}>
    <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="14" fill="${col}" ${HD_ST}/>
    <line x1="${px + pw * 0.25}" y1="${py + ph / 2}" x2="${px + pw * 0.75}" y2="${py + ph / 2}" stroke="${shade(col, 0.78)}" stroke-width="1.2" stroke-linecap="round"/>
  </g>`;
}

function hdBook(
  bx: number,
  by: number,
  bw: number,
  bh: number,
  col: string = '#bf624b',
  rot: number = 0,
): string {
  const trans = rot ? `transform="rotate(${rot} ${bx + bw / 2} ${by + bh / 2})"` : '';
  return `<g ${trans}>
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="3" fill="${col}" ${HD_ST}/>
    <rect x="${bx + 2}" y="${by + 2}" width="${bw - 4}" height="${bh - 4}" fill="#faf6ee" opacity="0.95"/>
    <line x1="${bx + bw * 0.45}" y1="${by}" x2="${bx + bw * 0.45}" y2="${by + bh}" stroke="${col}" stroke-width="1"/>
    <line x1="${bx + bw * 0.58}" y1="${by + bh * 0.25}" x2="${bx + bw * 0.85}" y2="${by + bh * 0.25}" ${HD_FAINT}/>
    <line x1="${bx + bw * 0.58}" y1="${by + bh * 0.5}" x2="${bx + bw * 0.85}" y2="${by + bh * 0.5}" ${HD_FAINT}/>
  </g>`;
}

function hdCup(cx: number, cy: number, r: number = 26): string {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 0.9}" fill="#fcf9f2" ${HD_ST}/>
    <ellipse cx="${cx}" cy="${cy}" rx="${r * 0.72}" ry="${r * 0.65}" fill="#6b462c"/>
    <ellipse cx="${cx - r * 0.18}" cy="${cy - r * 0.18}" rx="${r * 0.22}" ry="${r * 0.16}" fill="#a37651" opacity="0.65"/>
    <path d="M${cx + r * 0.85} ${cy - r * 0.3} Q${cx + r * 1.55} ${cy} ${cx + r * 0.85} ${cy + r * 0.3}" fill="none" ${HD_ST}/>`;
}

const doorGlassColor = '#cdeaf7';
function doorGlassMark(
  f: Furniture | null,
  width: number,
  x: number,
  y: number,
  thickness: number,
): string {
  const { left, right } = doorPane(width, placedLeafHeight, f || {});
  return `<rect data-door-glass x="${x}" y="${y + left}" width="${thickness}" height="${right - left}" fill="${doorGlassColor}" stroke="#5d7285" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
}
function handDrawnFurnSVG(
  t: string,
  w: number,
  d: number,
  c: string | undefined,
  f: Furniture | null = null,
): string {
  if (t === 'customglb')
    return (
      hdRc(-w / 2, -d / 2, w, d, '#e1ebf2') +
      hdLn(-w / 2, -d / 2, w / 2, d / 2, 'stroke="#547ca0"') +
      hdLn(w / 2, -d / 2, -w / 2, d / 2, 'stroke="#547ca0"')
    );
  const x = -w / 2,
    y = -d / 2,
    m = Math.min(w, d);
  switch (t) {
    case 'balconyutility':
    case 'balconylounge':
    case 'balconygarden':
    case 'roomzone':
      return (
        hdRc(x, y, w, d, c) +
        hdRc(x + w * 0.08, y + d * 0.08, w * 0.84, d * 0.84, 'none', DASH) +
        (t === 'balconylounge'
          ? hdEc(0, 0, w * 0.14, d * 0.23, '#ede3d1')
          : t === 'balconygarden'
            ? hdPlantSvg(-w * 0.22, 0, w * 0.12) + hdPlantSvg(w * 0.22, 0, w * 0.12)
            : t === 'balconyutility'
              ? hdRc(x + w * 0.1, y + d * 0.15, w * 0.25, d * 0.5, '#f8fafc')
              : '')
      );
    case 'bench':
      return (
        hdRc(x, y, w, d, '#cfae8d', 'rx="8"') +
        hdLn(x + 20, y + d / 3, x + w - 20, y + d / 3, HD_FINE) +
        hdLn(x + 20, y + (d * 2) / 3, x + w - 20, y + (d * 2) / 3, HD_FINE)
      );
    case 'wallbearing':
    case 'wallexterior':
    case 'wallpillar':
      return hdRc(
        x,
        y,
        w,
        d,
        t === 'wallbearing' ? '#38322c' : t === 'wallexterior' ? '#544d45' : '#38322c',
      );
    case 'wall':
      return (
        hdRc(x, y, w, d, c || '#7d7468', 'rx="4"') +
        hdLn(x, y + d * 0.25, x + w, y + d * 0.25, 'opacity=".4"') +
        hdLn(x, y + d * 0.75, x + w, y + d * 0.75, 'opacity=".4"')
      );
    case 'walllow':
      return (
        hdRc(x, y, w, d, c || '#b0a598', 'rx="4"') +
        hdLn(x, y + d * 0.5, x + w, y + d * 0.5, 'opacity=".4"')
      );
    case 'wallglass':
      return (
        hdRc(x, y, w, d, 'rgba(190,230,245,.48)') +
        hdLn(x + w * 0.33, y, x + w * 0.33, y + d, 'stroke="#5d7285"') +
        hdLn(x + w * 0.66, y, x + w * 0.66, y + d, 'stroke="#5d7285"')
      );
    case 'wallcurve':
      return hdPa(`M${x} ${y + d}Q0 ${y - d * 0.4} ${x + w} ${y + d}`, c || '#7d7468');
    case 'door':
    case 'dooropen':
    case 'doorentry':
    case 'doordouble':
    case 'doorslide':
    case 'doorfold':
    case 'doorglass':
    case 'doorglazed': {
      const s = hdRc(x, y, w, d, '#eedecb');
      if (isSwingDoor({ type: t })) {
        const entry = t === 'doorentry';
        const hingeX = x,
          baseY = y + d / 2,
          r = w;
        const thickness = Math.min(Math.max(d * 0.85, 58), entry ? 145 : 115);
        const wallShade = entry ? '#a68c74' : '#c8ab8d';
        const doorShade = entry ? '#7d634d' : '#9e856e';
        const openLeaf =
          `<rect x="${hingeX}" y="${baseY - r}" width="${thickness}" height="${r}" fill="${wallShade}" ${HD_ST}/>` +
          `<rect x="${hingeX}" y="${baseY - r}" width="${Math.max(thickness * 0.25, 12)}" height="${r}" fill="${doorShade}" opacity=".85"/>`;
        const threshold = `<line x1="${hingeX}" y1="${baseY}" x2="${hingeX + r}" y2="${baseY}" stroke="${entry ? '#be6e3b' : '#c6794b'}" stroke-width="${entry ? 5 : 4}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
        const swing = `<path d="M ${hingeX} ${baseY - r} A ${r} ${r} 0 0 1 ${hingeX + r} ${baseY}" fill="none" stroke="#77716b" stroke-width="1.2" stroke-dasharray="6 5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
        const glass = t === 'doorglazed' ? doorGlassMark(f, r, hingeX, baseY - r, thickness) : '';
        return openLeaf + glass + threshold + swing;
      }
      if (t === 'doorslide' || t === 'doorglass')
        return (
          hdRc(x, y, w, d, t === 'doorglass' ? 'rgba(190,230,245,.48)' : '#eedecb') +
          hdLn(0, y, 0, y + d, 'stroke="#7b5638"') +
          hdLn(x, y + d * 0.25, x + w, y + d * 0.25, 'stroke="#7b5638"') +
          hdLn(x, y + d * 0.75, x + w, y + d * 0.75, 'stroke="#7b5638"')
        );
      if (t === 'doorfold')
        return (
          s +
          hdLn(x + w * 0.33, y, x + w * 0.33, y + d, 'stroke="#7b5638"') +
          hdLn(x + w * 0.66, y, x + w * 0.66, y + d, 'stroke="#7b5638"')
        );
      if (t === 'doordouble')
        return (
          s +
          hdLn(0, y, 0, y + d, 'stroke="#7b5638"') +
          hdPa(`M${x} ${y + d}A${w / 2} ${w / 2} 0 0 1 0 ${y}`, 'none', 'stroke="#7b5638"') +
          hdPa(`M${x + w} ${y + d}A${w / 2} ${w / 2} 0 0 0 0 ${y}`, 'none', 'stroke="#7b5638"')
        );
      return (
        s +
        hdPa(`M${x} ${y + d}A${w} ${w} 0 0 1 ${x + w} ${y}`, 'none', 'stroke="#7b5638"') +
        hdLn(x, y + d, x + w, y, 'stroke="#7b5638"')
      );
    }
    case 'windowproject': {
      const side = Math.min(w * 0.1, 140),
        back = Math.min(d * 0.18, 95);
      return (
        hdRc(x, y, w, d, '#f5efe8') +
        hdRc(x + side, y + back, w - side * 2, d - back * 2, '#e8f4f8') +
        hdRc(x, y, side, d, '#c4b5a7') +
        hdRc(x + w - side, y, side, d, '#c4b5a7') +
        hdRc(x, y + d - back, w, back, '#c4e8eb') +
        hdLn(0, y + d - back, 0, y + d, 'stroke="#5d7285"') +
        hdLn(x, y, x + w, y, 'stroke="#756b62" stroke-dasharray="18 10"')
      );
    }
    case 'radiator': {
      let s = hdRc(x, y, w, d, c || '#f4f4f2');
      const n = Math.min(60, Math.max(2, Math.round(w / 50)));
      for (let i = 1; i < n; i++)
        s += hdLn(
          x + (w * i) / n,
          y + d * 0.2,
          x + (w * i) / n,
          y + d * 0.8,
          'stroke="#9c8774" stroke-width="0.6"',
        );
      return s;
    }
    case 'pipe': {
      const n = Math.max(1, Math.min(8, Math.round(f?.count ?? 2)));
      if (f?.vertical === false) {
        let s = '';
        for (let i = 0; i < n; i++)
          s += hdLn(
            x,
            y + (d * (i + 0.5)) / n,
            x + w,
            y + (d * (i + 0.5)) / n,
            'stroke="#8a7f72" stroke-width="2"',
          );
        return hdRc(x, y, w, d, 'none', 'stroke-dasharray="6 4"') + s;
      }
      let s = '';
      for (let i = 0; i < n; i++)
        s += `<circle cx="${x + (w * (i + 0.5)) / n}" cy="${y + d / 2}" r="${Math.min(w / n, d) / 2}" fill="#e7e3dc" stroke="#6b6157" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
      return s;
    }
    case 'accesspanel':
      return (
        hdRc(x, y, w, d, c || '#f2efe9', 'stroke-dasharray="10 6"') +
        hdLn(x, y, x + w, y + d, 'stroke="#9c8774"') +
        hdLn(x + w, y, x, y + d, 'stroke="#9c8774"')
      );
    case 'windowbuilt':
    case 'window':
    case 'windowwide':
    case 'windowslide':
    case 'windowbay':
    case 'windowcorner': {
      let s = hdRc(x, y, w, d, '#eaf5fb');
      const n = windowSpec(f || { type: t }).sections;
      for (let i = 1; i < n; i++)
        s += hdLn(x + (w * i) / n, y, x + (w * i) / n, y + d, 'stroke="#5d7285"');
      return (
        s +
        hdLn(x, y + d * 0.25, x + w, y + d * 0.25, 'stroke="#5d7285"') +
        hdLn(x, y + d * 0.75, x + w, y + d * 0.75, 'stroke="#5d7285"')
      );
    }
    case 'bed': {
      if (w < 1350) {
        const pw = Math.min(w - 160, 520),
          ph = Math.min(270, d * 0.16);
        const px = x + (w - pw) / 2,
          py = y + 105;
        const by = y + d * 0.46,
          bh = y + d - 28 - by;
        return (
          hdRc(x, y, w, 72, '#bfa182', 'rx="8"') +
          hdRc(x + 10, y + 62, w - 20, d - 72, '#cca986', 'rx="16"') +
          hdRc(x + 20, y + 72, w - 40, d - 92, '#faf6ef', 'rx="12"') +
          hdRc(px, py, pw, ph, '#ffffff', 'rx="26"') +
          hdLn(
            px + pw * 0.3,
            py + ph / 2,
            px + pw * 0.7,
            py + ph / 2,
            'stroke="#b0a294" stroke-width="0.9"',
          ) +
          hdRc(x + 20, by, w - 40, bh, '#728970', 'rx="14"') +
          hdRc(x + 20, by, w - 40, 75, '#879e85', 'rx="8"') +
          hdLn(x + 28, by + 75, x + w - 28, by + 75, 'stroke="#566e54" stroke-dasharray="8 6"') +
          hdRc(x + 10, y + d - 18, w - 20, 14, '#bfa182', 'rx="4"')
        );
      }

      const pw = (w - 160) / 2,
        ph = Math.min(300, d * 0.17),
        py = y + 115;
      const dy = py + ph + 35;
      const ry = y + d * 0.62,
        rh = y + d - 28 - ry;
      return (
        hdRc(x, y, w, 82, '#bfa182', 'rx="10"') +
        hdRc(x + 10, y + 72, w - 20, d - 82, '#cca986', 'rx="18"') +
        hdRc(x + 20, y + 82, w - 40, d - 102, '#faf6ef', 'rx="14"') +
        hdRc(x + 32, py, pw - 18, ph, '#ffffff', 'rx="28"') +
        hdLn(x + 55, py + ph / 2, x + 15 + pw, py + ph / 2, 'stroke="#b0a294" stroke-width="0.9"') +
        hdRc(x + 50 + pw, py, pw - 18, ph, '#ffffff', 'rx="28"') +
        hdLn(
          x + 72 + pw,
          py + ph / 2,
          x + 32 + 2 * pw,
          py + ph / 2,
          'stroke="#b0a294" stroke-width="0.9"',
        ) +
        hdRc(x + 20, dy, w - 40, y + d - 28 - dy, '#728970', 'rx="14"') +
        hdRc(x + 20, dy, w - 40, 80, '#869d84', 'rx="8"') +
        hdLn(x + 28, dy + 80, x + w - 28, dy + 80, 'stroke="#566e54" stroke-dasharray="8 6"') +
        hdRc(x + 20, ry, w - 40, rh, '#be654d', 'rx="12"') +
        hdRc(x + 20, ry, w - 40, 65, '#cb7962', 'rx="8"') +
        hdLn(x + 28, ry + 65, x + w - 28, ry + 65, 'stroke="#9e4a33" stroke-dasharray="10 8"') +
        hdRc(x + 10, y + d - 18, w - 20, 14, '#bfa182', 'rx="4"')
      );
    }
    case 'sofa': {
      const col = c || '#eae2d5';
      const aw = Math.min(180, Math.max(110, w * 0.11)),
        bd = Math.min(220, Math.max(140, d * 0.25));
      const n = w >= 1900 ? 3 : 2,
        cw = (w - 2 * aw - 28) / n;
      let s =
        hdRc(x, y, w, d, '#d6ccbe', 'rx="24"') +
        hdRc(x + 10, y + 10, w - 20, bd, col, 'rx="18"') +
        hdRc(x + 10, y + 10, aw, d - 20, col, 'rx="18"') +
        hdRc(x + w - aw - 10, y + 10, aw, d - 20, col, 'rx="18"');
      for (let i = 0; i < n; i++) {
        const cx_i = x + aw + 14 + i * cw;
        s +=
          hdRc(cx_i, y + bd + 10, cw, d - bd - 22, shade(col, 1.04), 'rx="16"') +
          hdLn(cx_i + 14, y + d - 24, cx_i + cw - 14, y + d - 24, HD_FAINT);
      }
      const pw = Math.min(220, w * 0.13),
        ph = Math.min(170, d * 0.22);
      s += hdPillow(x + aw + 14, y + bd + 18, pw, ph, '#be654d', 18);
      s += hdPillow(x + w - aw - pw - 14, y + bd + 18, pw, ph, '#6b846b', -18);
      return s;
    }
    case 'cornersofa': {
      const col = c || '#eae2d5';
      const cw = Math.min(1050, w * 0.38),
        sd = Math.min(950, d * 0.48),
        b = 180;
      let s = hdPa(
        `M${x + 30} ${y} H${x + w - 50} Q${x + w} ${y} ${x + w} ${y + 50} V${y + d - 30} Q${x + w} ${y + d} ${x + w - 30} ${y + d} H${x + w - cw + 30} Q${x + w - cw} ${y + d} ${x + w - cw} ${y + d - 30} V${y + sd + 30} Q${x + w - cw} ${y + sd} ${x + w - cw - 30} ${y + sd} H${x + 30} Q${x} ${y + sd} ${x} ${y + sd - 30} V${y + 30} Q${x} ${y} ${x + 30} ${y} Z`,
        '#d6ccbe',
      );
      s +=
        hdRc(x + 10, y + 10, w - 20, b, col, 'rx="16"') +
        hdRc(x + w - b - 10, y + 10, b, d - 20, col, 'rx="16"') +
        hdRc(x + 10, y + 10, b, sd - 20, col, 'rx="16"');
      const n = 2,
        mw = (w - cw - b - 20) / n;
      for (let i = 0; i < n; i++)
        s += hdRc(x + b + 10 + i * mw, y + b + 10, mw, sd - b - 20, shade(col, 1.04), 'rx="14"');
      s += hdRc(x + w - cw + 10, y + b + 10, cw - b - 20, d - b - 20, shade(col, 1.04), 'rx="16"');
      s += hdPillow(x + b + 16, y + b + 24, 150, 125, '#6b846b', 20);
      s += hdPillow(x + w - cw - 40, y + b + 24, 150, 125, '#be654d', -24);
      s += hdPillow(x + w - b - 20, y + d * 0.48, 140, 115, '#c99a4e', 12);
      return s;
    }
    case 'armchair': {
      const col = c || '#728970';
      const aw = Math.min(150, Math.max(100, w * 0.17)),
        bd = Math.min(200, Math.max(120, d * 0.25));
      const cw = w - 2 * aw - 24;
      const pillowCol = col === '#728970' || col === '#76937f' ? '#be654d' : '#728970';
      let s =
        hdRc(x, y, w, d, shade(col, 0.9), 'rx="20"') +
        hdRc(x + 10, y + 10, w - 20, bd, col, 'rx="16"') +
        hdRc(x + 10, y + 10, aw, d - 20, col, 'rx="14"') +
        hdRc(x + w - aw - 10, y + 10, aw, d - 20, col, 'rx="14"') +
        hdRc(x + aw + 12, y + bd + 10, cw, d - bd - 22, shade(col, 1.06), 'rx="14"') +
        hdLn(x + aw + 24, y + d - 24, x + w - aw - 24, y + d - 24, HD_FAINT);
      const pw = Math.min(240, w * 0.34),
        ph = Math.min(170, d * 0.22);
      s += hdPillow(x + w / 2 - pw / 2 + 8, y + bd + 15, pw, ph, pillowCol, -14);
      return s;
    }
    case 'nightstand': {
      return (
        hdRc(x, y, w, d, '#cca986', 'rx="16"') +
        hdRc(x + 10, y + 10, w - 20, d - 20, '#dbbfa0', 'rx="12"') +
        `<circle cx="${x + w * 0.72}" cy="${y + d * 0.35}" r="${w * 0.22}" fill="#fff4d4" ${HD_ST}/>` +
        `<circle cx="${x + w * 0.72}" cy="${y + d * 0.35}" r="${w * 0.13}" fill="#ffe1a8"/>` +
        hdBook(x + w * 0.14, y + d * 0.48, w * 0.38, d * 0.36, '#be654d', -12)
      );
    }
    case 'wardrobe': {
      const n = w >= 1500 ? 3 : 2,
        pw = (w - 20) / n;
      let s = hdRc(x, y, w, d, '#cca986', 'rx="8"');
      for (let i = 0; i < n; i++) {
        const px = x + 10 + i * pw;
        s +=
          hdRc(px, y + 10, pw, d - 20, '#dfcbb5', 'rx="4"') +
          hdLn(
            px + pw - 24,
            y + d / 2 - 40,
            px + pw - 24,
            y + d / 2 + 40,
            'stroke="#614a38" stroke-width="2.5"',
          ) +
          hdLn(px + 28, y + 28, px + pw - 28, y + d - 28, HD_FAINT);
      }
      return s;
    }
    case 'desk': {
      const lw = Math.min(320, w * 0.26),
        ld = Math.min(200, d * 0.4);
      return (
        hdRc(x, y, w, d, '#cca986', 'rx="12"') +
        hdRc(x + 10, y + 10, w - 20, d - 20, '#dbbfa0', 'rx="8"') +
        laptopSvg(0, 0, lw, ld) +
        hdCup(x + w - 160, 0, Math.min(34, d * 0.08)) +
        hdPlantSvg(x + 160, 0, Math.min(68, d * 0.14), '#bf7049', '#4d7553')
      );
    }
    case 'officechair': {
      let s = '';
      for (let k = 0; k < 5; k++)
        s += `<line x1="0" y1="0" x2="0" y2="${m * 0.48}" transform="rotate(${k * 72})" stroke="#43362a" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
        <circle cx="0" cy="${m * 0.48}" r="12" transform="rotate(${k * 72})" fill="#2d2218"/>`;
      return (
        s +
        hdRc(x + w * 0.14, y + d * 0.22, w * 0.72, d * 0.56, '#728192', 'rx="30"') +
        hdRc(x + w * 0.18, y + d * 0.06, w * 0.64, d * 0.18, '#596778', 'rx="14"') +
        hdRc(x + w * 0.3, y - d * 0.04, w * 0.4, d * 0.1, '#445161', 'rx="8"') +
        hdRc(x + w * 0.04, y + d * 0.3, w * 0.1, d * 0.36, '#384350', 'rx="12"') +
        hdRc(x + w * 0.86, y + d * 0.3, w * 0.1, d * 0.36, '#384350', 'rx="12"')
      );
    }
    case 'chair': {
      return (
        hdRc(x + 20, y, w - 40, d * 0.22, '#5c4634', 'rx="12"') +
        hdRc(x + 24, y + d * 0.18, w - 48, d * 0.76, c || '#be654d', 'rx="20"') +
        hdLn(x + 36, y + d - 20, x + w - 36, y + d - 20, HD_FAINT)
      );
    }
    case 'table': {
      const col = c || '#cca986';
      let s =
        hdRc(x + w * 0.05, y, w * 0.9, d, col, 'rx="24"') +
        hdRc(x + w * 0.05 + 10, y + 10, w * 0.9 - 20, d - 20, '#dbbfa0', 'rx="18"') +
        hdPlantSvg(0, 0, Math.min(w, d) * 0.18, '#bf7049', '#4d7553');
      const cw = Math.min(280, w * 0.22),
        cd = Math.min(160, d * 0.22);
      if (builtinExtras(f as Furniture, state.furniture).seats !== false) {
        s +=
          hdRc(-w * 0.28, y - cd * 0.55, cw, cd, '#be654d', 'rx="18"') +
          hdRc(w * 0.06, y - cd * 0.55, cw, cd, '#6b846b', 'rx="18"') +
          hdRc(-w * 0.28, y + d - cd * 0.45, cw, cd, '#6b846b', 'rx="18"') +
          hdRc(w * 0.06, y + d - cd * 0.45, cw, cd, '#be654d', 'rx="18"');
        if (w >= 1700) {
          s +=
            hdRc(x - cd * 0.4, -cw * 0.5, cd, cw, '#be654d', 'rx="18"') +
            hdRc(x + w - cd * 0.6, -cw * 0.5, cd, cw, '#6b846b', 'rx="18"');
        }
      }
      return s;
    }
    case 'roundtable': {
      let s =
        hdEc(0, 0, w / 2, d / 2, '#cca986') +
        hdEc(0, 0, w / 2 - 14, d / 2 - 14, '#dbbfa0') +
        hdPlantSvg(0, 0, w * 0.18, '#bf7049', '#4d7553');
      const r = w / 2,
        cr = w * 0.16;
      s +=
        hdEc(0, -r - cr * 0.3, cr * 1.3, cr * 0.7, '#be654d') +
        hdEc(0, r + cr * 0.3, cr * 1.3, cr * 0.7, '#be654d') +
        hdEc(-r - cr * 0.3, 0, cr * 0.7, cr * 1.3, '#6b846b') +
        hdEc(r + cr * 0.3, 0, cr * 0.7, cr * 1.3, '#6b846b');
      return s;
    }
    case 'coffeetable': {
      if (Math.abs(w - d) < 120) {
        return (
          hdEc(0, 0, w / 2, d / 2, '#f6efe6') +
          hdPa(
            `M${-w * 0.2} ${-d * 0.3} Q0 ${-d * 0.1} ${w * 0.3} ${-d * 0.25}`,
            'none',
            'stroke="#ded3c3" stroke-width="1.5"',
          ) +
          hdBook(-w * 0.28, -d * 0.12, w * 0.28, d * 0.36, '#475569', -12) +
          hdCup(0, d * 0.22, Math.min(22, w * 0.12)) +
          hdPlantSvg(w * 0.2, -d * 0.14, w * 0.15, '#bf7049', '#4d7553')
        );
      }

      return (
        `<path d="M${x + w * 0.2} ${y + 12} C${x + w * 0.5} ${y + d * 0.22} ${x + w * 0.8} ${y + 12} ${x + w - 20} ${y + d * 0.35} C${x + w} ${y + d * 0.75} ${x + w * 0.75} ${y + d - 12} ${x + w * 0.48} ${y + d - 28} C${x + w * 0.25} ${y + d - 15} ${x + 15} ${y + d * 0.8} ${x + 15} ${y + d * 0.4} C${x + 15} ${y + d * 0.15} ${x + w * 0.08} ${y + 12} ${x + w * 0.2} ${y + 12}Z" fill="#cca986" ${HD_ST}/>` +
        hdBook(-w * 0.1, -d * 0.12, w * 0.24, d * 0.38, '#be654d', -15) +
        hdCup(w * 0.18, d * 0.1, Math.min(24, d * 0.12))
      );
    }
    case 'sidetable': {
      return (
        hdEc(0, 0, w / 2, d / 2, '#f6efe6') +
        hdEc(0, 0, w / 2 - 10, d / 2 - 10, '#ede4d8') +
        hdPlantSvg(0, 0, w * 0.22, '#bf7049', '#4d7553')
      );
    }
    case 'tvstand': {
      return (
        hdRc(x, y, w, d, '#cca986', 'rx="10"') +
        hdRc(x + 10, y + 10, w - 20, d - 20, '#dbbfa0', 'rx="6"') +
        (builtinExtras(f as Furniture, state.furniture).screen !== false
          ? hdRc(-180, y + d * 0.44, 360, d * 0.14, '#2d2218', 'rx="4"') +
            hdRc(-w * 0.28, y + d * 0.4, w * 0.56, d * 0.1, '#1a1918', 'rx="3"')
          : '') +
        hdPlantSvg(x + w - 180, 0, d * 0.24, '#bf7049', '#4d7553')
      );
    }
    case 'bookshelf': {
      let s = hdRc(x, y, w, d, '#cca986', 'rx="6"');
      const bookCols = [
        '#faf6ee',
        '#475569',
        '#be654d',
        '#6b846b',
        '#cca986',
        '#334155',
        '#e2e8f0',
        '#bf7049',
      ];
      let bx = x + 30;
      while (bx < -120) {
        const bw = 35 + ((bx * 7) % 25);
        s += hdRc(bx, y + 10, bw, d - 20, bookCols[Math.abs(bx) % bookCols.length], 'rx="2"');
        bx += bw + 8;
      }
      s += hdPlantSvg(0, 0, d * 0.32, '#bf7049', '#4d7553');
      bx = 120;
      while (bx < x + w - 40) {
        const bw = 35 + ((bx * 11) % 25);
        s += hdRc(bx, y + 10, bw, d - 20, bookCols[Math.abs(bx) % bookCols.length], 'rx="2"');
        bx += bw + 8;
      }
      return s;
    }
    case 'cabinet':
    case 'shoecab': {
      let s =
        hdRc(x, y, w, d, '#cca986', 'rx="8"') +
        hdRc(x + 10, y + 10, w * 0.38, d - 20, '#dbbfa0', 'rx="4"') +
        hdRc(x + w * 0.38 + 15, y + 10, w * 0.62 - 25, d - 20, '#eae0d2', 'rx="4"');
      for (let fx = x + w * 0.38 + 35; fx < x + w - 25; fx += 35) {
        s += hdLn(fx, y + 12, fx, y + d - 12, HD_FAINT);
      }
      return s + hdPlantSvg(x + w - 140, 0, d * 0.22, '#bf7049', '#4d7553');
    }
    case 'dresser': {
      return (
        hdRc(x, y, w, d, '#cca986', 'rx="10"') +
        hdRc(x + 10, y + 10, w - 20, d - 20, '#dbbfa0', 'rx="6"') +
        hdLn(x + w * 0.15, y + 25, x + w * 0.85, y + 25, 'stroke="#614a38" stroke-width="2"') +
        (builtinExtras(f as Furniture, state.furniture).seat !== false
          ? hdEc(0, d / 2 + 180, 160, 140, '#dbbfa0')
          : '')
      );
    }
    case 'counter': {
      if (!showsCounterFixtures(f as Furniture, state.furniture))
        return (
          hdRc(x, y, w, d, f?.topColor || '#f6efe6', 'rx="8"') +
          hdLn(x, y + d - 40, x + w, y + d - 40, HD_FINE)
        );

      return (
        hdRc(x, y, w, d, f?.topColor || '#f6efe6', 'rx="8"') +
        hdRc(x + 120, y + 70, 560, d - 140, '#cbd5e1', 'rx="16"') +
        hdRc(x + 140, y + 90, 520, d - 180, '#94a3b8', 'rx="12"') +
        `<circle cx="${x + 400}" cy="0" r="32" fill="#e2e8f0" ${HD_FINE}/>` +
        `<circle cx="${x + 400}" cy="${y + 45}" r="24" fill="#cbd5e1" ${HD_ST}/>` +
        hdRc(x + w - 850, y + 65, 720, d - 130, '#1f2937', 'rx="12"') +
        `<circle cx="${x + w - 670}" cy="0" r="140" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${x + w - 670}" cy="0" r="65" fill="#374151" ${HD_FINE}/>` +
        `<circle cx="${x + w - 310}" cy="0" r="140" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${x + w - 310}" cy="0" r="65" fill="#374151" ${HD_FINE}/>`
      );
    }
    case 'island': {
      return (
        hdRc(x, y, w, d, f?.topColor || '#f6efe6', 'rx="12"') +
        hdRc(-300, y + 100, 600, 400, '#cbd5e1', 'rx="16"') +
        `<circle cx="0" cy="${y + 300}" r="30" fill="#e2e8f0" ${HD_FINE}/>` +
        `<circle cx="0" cy="${y + 60}" r="24" fill="#94a3b8" ${HD_ST}/>` +
        hdEc(-w * 0.28, y + d + 30, 150, 95, '#6b846b') +
        hdEc(0, y + d + 30, 150, 95, '#6b846b') +
        hdEc(w * 0.28, y + d + 30, 150, 95, '#6b846b')
      );
    }
    case 'barstool': {
      return (
        hdEc(0, 0, w / 2, d / 2, '#6b846b') + hdEc(0, -d * 0.12, w * 0.38, d * 0.22, '#879e85')
      );
    }
    case 'stove': {
      return (
        hdRc(x, y, w, d, '#1f2937', 'rx="12"') +
        `<circle cx="${-w / 4}" cy="0" r="${m * 0.3}" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${-w / 4}" cy="0" r="${m * 0.14}" fill="#374151"/>` +
        `<circle cx="${w / 4}" cy="0" r="${m * 0.3}" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${w / 4}" cy="0" r="${m * 0.14}" fill="#374151"/>`
      );
    }
    case 'ksink': {
      return (
        hdRc(x, y, w, d, '#d5d9dd', 'rx="12"') +
        hdRc(x + 50, y + 60, w - 100, d - 120, '#94a3b8', 'rx="14"') +
        `<circle cx="0" cy="0" r="30" fill="#e2e8f0" ${HD_FINE}/>` +
        `<circle cx="0" cy="${y + 35}" r="22" fill="#cbd5e1" ${HD_ST}/>`
      );
    }
    case 'fridge': {
      return (
        hdRc(x, y, w, d, '#d5d9dd', 'rx="14"') +
        hdLn(
          x + 10,
          y + d * 0.68,
          x + w - 10,
          y + d * 0.68,
          'stroke="#7c858e" stroke-width="2.5"',
        ) +
        hdRc(x + w * 0.2, y + d * 0.64, w * 0.6, 20, '#586576', 'rx="4"')
      );
    }
    case 'washer':
    case 'dryer': {
      return (
        hdRc(x, y, w, d, '#ffffff', 'rx="14"') +
        hdLn(x + 10, y + 100, x + w - 10, y + 100, HD_FINE) +
        `<circle cx="${x + w - 130}" cy="${y + 50}" r="24" fill="#e2e8f0" ${HD_FINE}/>` +
        hdRc(x + 40, y + 36, 120, 28, '#1e293b', 'rx="3"') +
        `<circle cx="0" cy="${y + 340}" r="210" fill="#cbd5e1" ${HD_ST}/>` +
        `<circle cx="0" cy="${y + 340}" r="175" fill="${t === 'dryer' ? '#374151' : '#1e293b'}"/>` +
        hdEc(
          30,
          y + 310,
          120,
          80,
          'rgba(255,255,255,0.22)',
          `transform="rotate(-25 30 ${y + 310})"`,
        )
      );
    }
    case 'toilet':
    case 'bidettoilet': {
      return (
        hdRc(x + 20, y, w - 40, 200, '#ffffff', 'rx="16"') +
        hdRc(-35, y + 80, 70, 36, '#e2e8f0', 'rx="8"') +
        hdEc(0, y + 440, w * 0.46, d * 0.34, '#ffffff') +
        hdEc(0, y + 440, w * 0.36, d * 0.26, '#f8fafc') +
        hdEc(0, y + 460, w * 0.24, d * 0.16, '#e2e8f0')
      );
    }
    case 'vanity': {
      return (
        hdRc(x, y, w, d, '#cca986', 'rx="10"') +
        hdRc(x + 50, y + 60, w - 100, d - 120, '#ffffff', 'rx="12"') +
        hdRc(x + 75, y + 85, w - 150, d - 170, '#f1f5f9', 'rx="8"') +
        `<circle cx="0" cy="${y + d * 0.58}" r="20" fill="#cbd5e1"/>` +
        hdRc(-15, y + 30, 30, 50, '#cbd5e1', 'rx="6"')
      );
    }
    case 'shower': {
      return (
        hdRc(x, y, w, d, '#f1f5f9', 'rx="8"') +
        hdRc(x, y, 20, d, 'rgba(186,230,253,0.5)', 'stroke="#5d7285"') +
        hdRc(x, y + d - 20, w * 0.7, 20, 'rgba(186,230,253,0.5)', 'stroke="#5d7285"') +
        `<circle cx="${x + w - 180}" cy="${y + 180}" r="70" fill="#cbd5e1" ${HD_ST}/>` +
        `<circle cx="${x + w - 180}" cy="${y + 180}" r="25" fill="#94a3b8"/>` +
        hdRc(x + w - 210, y + 150, 60, 60, '#cbd5e1', 'rx="4"')
      );
    }
    case 'bathtub': {
      return (
        hdRc(x, y, w, d, '#ffffff', 'rx="120"') +
        hdRc(x + 35, y + 30, w - 70, d - 60, '#c2e9eb', 'rx="95"') +
        hdRc(x + 70, y + 55, w - 140, d - 110, '#aee0e3', 'rx="80"') +
        hdRc(x + w * 0.38, y + 18, w * 0.24, d - 36, '#cca986', 'rx="6"') +
        hdRc(x + w * 0.42, y + d * 0.22, w * 0.16, d * 0.26, '#ffffff', 'rx="4"') +
        `<circle cx="${x + w * 0.5}" cy="${y + d * 0.72}" r="16" fill="#fff4d4" ${HD_FINE}/>` +
        `<circle cx="${x + w * 0.5}" cy="${y + d * 0.72}" r="6" fill="#d97736"/>` +
        `<circle cx="${x + 110}" cy="0" r="24" fill="#cbd5e1" ${HD_FINE}/>`
      );
    }
    case 'plant': {
      return hdPlantSvg(0, 0, m / 2, '#bf7049', '#4d7553');
    }
    case 'rug': {
      return (
        hdRc(x, y, w, d, '#eae2d5', 'rx="30"') +
        hdRc(
          x + 70,
          y + 70,
          w - 140,
          d - 140,
          'none',
          'rx="20" stroke="#cbbfae" stroke-dasharray="8 6"',
        )
      );
    }
    case 'floorlamp': {
      return (
        `<circle cx="0" cy="0" r="${m * 0.45}" fill="#fff4d4" ${HD_ST}/>` +
        `<circle cx="0" cy="0" r="${m * 0.28}" fill="none" stroke="#eed8aa" stroke-dasharray="4 3"/>` +
        `<circle cx="0" cy="0" r="${m * 0.1}" fill="#d9894f"/>`
      );
    }
    case 'piano': {
      const kx = x + 80,
        kw = w - 160,
        kd = d * 0.24;
      let s =
        hdRc(x, y, w, d * 0.58, '#242322', 'rx="8"') +
        hdRc(x + 40, y + d * 0.58, w - 80, d * 0.38, '#32302e', 'rx="8"') +
        hdRc(kx, y + d * 0.58, kw, kd, '#faf8f5');
      for (let i = 1; i < 26; i++)
        s += hdLn(
          kx + (kw * i) / 26,
          y + d * 0.58,
          kx + (kw * i) / 26,
          y + d * 0.58 + kd,
          HD_FAINT,
        );
      return s;
    }
    case 'treadmill': {
      return (
        hdRc(x, y, w, d, '#374151', 'rx="40"') +
        hdRc(x + 90, y + 300, w - 180, d - 420, '#111827', 'rx="20"') +
        hdRc(x, y, w, 240, '#4b5563', 'rx="30"')
      );
    }
    case 'crib': {
      let s =
        hdRc(x, y, w, d, '#dfcbba', 'rx="16"') +
        hdRc(x + 40, y + 40, w - 80, d - 80, '#ffffff', 'rx="12"');
      for (let sx = x + 80; sx < x + w - 50; sx += 80)
        s += hdLn(sx, y, sx, y + 40, HD_FAINT) + hdLn(sx, y + d - 40, sx, y + d, HD_FAINT);
      return s;
    }
    case 'beanbag': {
      return (
        hdEc(0, 0, w / 2, d / 2, '#eae2d5') +
        hdEc(-w * 0.06, -d * 0.06, w * 0.32, d * 0.28, '#cca986', 'opacity=".8"')
      );
    }
    case 'waterheater': {
      return (
        hdRc(x, y, w, d, '#f8fafc', `rx="${d / 2}"`) +
        hdRc(
          x + w * 0.2,
          y + 10,
          w * 0.6,
          d - 20,
          'none',
          'stroke="#cbd5e1" stroke-dasharray="4 3"',
        )
      );
    }
    case 'aircon': {
      return (
        hdRc(x, y, w, d, '#ffffff', 'rx="20"') +
        hdLn(x + 30, y + d * 0.7, x + w - 30, y + d * 0.7, HD_FINE)
      );
    }
    case 'acwall': {
      return (
        hdRc(x, y, w, d, '#ffffff', 'rx="16"') +
        hdLn(x + 30, y + d * 0.65, x + w - 30, y + d * 0.65, HD_FINE)
      );
    }
    case 'dishwasher': {
      return (
        hdRc(x, y, w, d, '#d5d9dd', 'rx="12"') +
        hdLn(x + 10, y + d - 70, x + w - 10, y + d - 70, HD_FINE) +
        hdRc(x + w * 0.3, y + d - 45, w * 0.4, 20, '#586576', 'rx="3"')
      );
    }
    case 'ovencol': {
      return (
        hdRc(x, y, w, d, '#dfcbba', 'rx="8"') +
        hdRc(x + 40, y + 40, w - 80, d * 0.45, '#1e293b', 'rx="6"') +
        hdRc(x + 40, y + d * 0.52, w - 80, d * 0.42, '#1e293b', 'rx="6"')
      );
    }
    case 'purifier': {
      return (
        hdRc(x, y, w, d, '#ffffff', 'rx="30"') +
        hdRc(
          x + 30,
          y + 30,
          w - 60,
          d - 60,
          'none',
          'rx="20" stroke="#cbd5e1" stroke-dasharray="3 3"',
        )
      );
    }
    case 'tv': {
      return (
        hdRc(x, y, w, d, '#1a1918', 'rx="3"') +
        hdRc(x + 6, y + 2, w - 12, d - 4, '#2d2b29', 'rx="2"')
      );
    }
    case 'baycushion': {
      return (
        hdRc(x, y, w, d, '#e4d8c8', 'rx="12"') +
        hdPillow(x + 20, y + 20, Math.min(180, w - 40), Math.min(120, d - 40), '#be654d', 12)
      );
    }
    default:
      return hdRc(x, y, w, d, c || '#cca986', 'rx="8"');
  }
}

function defaultFurnSVG(
  t: string,
  w: number,
  d: number,
  c: string | undefined,
  f: Furniture | null = null,
): string {
  if (t === 'customglb')
    return (
      rc(-w / 2, -d / 2, w, d, '#dae7f2') +
      ln(-w / 2, -d / 2, w / 2, d / 2, 'stroke="#547ca0"') +
      ln(w / 2, -d / 2, -w / 2, d / 2, 'stroke="#547ca0"')
    );
  const x = -w / 2,
    y = -d / 2,
    m = Math.min(w, d);
  switch (t) {
    case 'balconyutility':
    case 'balconylounge':
    case 'balconygarden':
    case 'roomzone':
      return (
        rc(x, y, w, d, c) +
        rc(x + w * 0.08, y + d * 0.08, w * 0.84, d * 0.84, 'none', DASH) +
        (t === 'balconylounge'
          ? ec(0, 0, w * 0.14, d * 0.23, '#ede3d1')
          : t === 'balconygarden'
            ? plantSvg(-w * 0.22, 0, w * 0.12, '#c48a60', '#5c8766') +
              plantSvg(w * 0.22, 0, w * 0.12, '#c48a60', '#5c8766')
            : t === 'balconyutility'
              ? rc(x + w * 0.1, y + d * 0.15, w * 0.25, d * 0.5, '#f8fafc')
              : '')
      );
    case 'bench':
      return (
        rc(x, y, w, d, '#d8bea2', 'rx="8"') +
        ln(x + 20, y + d / 3, x + w - 20, y + d / 3, ST_FINE) +
        ln(x + 20, y + (d * 2) / 3, x + w - 20, y + (d * 2) / 3, ST_FINE)
      );
    case 'wallbearing':
    case 'wallexterior':
    case 'wallpillar':
      return rc(x, y, w, d, c);
    case 'wall':
      return (
        rc(x, y, w, d, c, 'rx="6"') +
        ln(x, y + d * 0.25, x + w, y + d * 0.25, 'opacity=".35"') +
        ln(x, y + d * 0.75, x + w, y + d * 0.75, 'opacity=".35"')
      );
    case 'walllow':
      return rc(x, y, w, d, c, 'rx="6"') + ln(x, y + d * 0.5, x + w, y + d * 0.5, 'opacity=".4"');
    case 'wallglass':
      return (
        rc(x, y, w, d, 'rgba(186,230,253,.45)') +
        ln(x + w * 0.33, y, x + w * 0.33, y + d, 'stroke="#64748b"') +
        ln(x + w * 0.66, y, x + w * 0.66, y + d, 'stroke="#64748b"')
      );
    case 'wallcurve':
      return (
        pa(`M${x} ${y + d}Q0 ${y - d * 0.4} ${x + w} ${y + d}`, c) +
        pa(`M${x} ${y + d}Q0 ${y - d * 0.4} ${x + w} ${y + d}`, 'none', 'stroke="#443f3b"')
      );
    case 'door':
    case 'dooropen':
    case 'doorentry':
    case 'doordouble':
    case 'doorslide':
    case 'doorfold':
    case 'doorglass':
    case 'doorglazed': {
      const s = rc(x, y, w, d, '#eedecb');
      if (isSwingDoor({ type: t })) {
        const entry = t === 'doorentry';
        const hingeX = x,
          baseY = y + d / 2,
          r = w;
        const thickness = Math.min(Math.max(d * 0.85, 58), entry ? 145 : 115);
        const wallShade = entry ? '#a68c74' : '#c8ab8d';
        const doorShade = entry ? '#7d634d' : '#9e856e';
        const openLeaf =
          `<rect x="${hingeX}" y="${baseY - r}" width="${thickness}" height="${r}" fill="${wallShade}"/>` +
          `<rect x="${hingeX}" y="${baseY - r}" width="${Math.max(thickness * 0.25, 12)}" height="${r}" fill="${doorShade}" opacity=".85"/>`;
        const threshold = `<line x1="${hingeX}" y1="${baseY}" x2="${hingeX + r}" y2="${baseY}" stroke="${entry ? '#be6e3b' : '#c6794b'}" stroke-width="${entry ? 5 : 4}" vector-effect="non-scaling-stroke"/>`;
        const swing = `<path d="M ${hingeX} ${baseY - r} A ${r} ${r} 0 0 1 ${hingeX + r} ${baseY}" fill="none" stroke="#77716b" stroke-width="1.2" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>`;
        const glass = t === 'doorglazed' ? doorGlassMark(f, r, hingeX, baseY - r, thickness) : '';
        return openLeaf + glass + threshold + swing;
      }
      if (t === 'doorslide' || t === 'doorglass')
        return (
          rc(x, y, w, d, t === 'doorglass' ? 'rgba(186,230,253,.45)' : '#eedecb') +
          ln(0, y, 0, y + d, 'stroke="#7b5638"') +
          ln(x, y + d * 0.25, x + w, y + d * 0.25, 'stroke="#7b5638"') +
          ln(x, y + d * 0.75, x + w, y + d * 0.75, 'stroke="#7b5638"')
        );
      if (t === 'doorfold')
        return (
          s +
          ln(x + w * 0.33, y, x + w * 0.33, y + d, 'stroke="#7b5638"') +
          ln(x + w * 0.66, y, x + w * 0.66, y + d, 'stroke="#7b5638"')
        );
      if (t === 'doordouble')
        return (
          s +
          ln(0, y, 0, y + d, 'stroke="#7b5638"') +
          pa(`M${x} ${y + d}A${w / 2} ${w / 2} 0 0 1 0 ${y}`, 'none', 'stroke="#7b5638"') +
          pa(`M${x + w} ${y + d}A${w / 2} ${w / 2} 0 0 0 0 ${y}`, 'none', 'stroke="#7b5638"')
        );
      return (
        s +
        pa(`M${x} ${y + d}A${w} ${w} 0 0 1 ${x + w} ${y}`, 'none', 'stroke="#7b5638"') +
        ln(x, y + d, x + w, y, 'stroke="#7b5638"')
      );
    }
    case 'windowproject': {
      const side = Math.min(w * 0.1, 140),
        back = Math.min(d * 0.18, 95);
      return (
        rc(x, y, w, d, '#f5f0ea') +
        rc(x + side, y + back, w - side * 2, d - back * 2, '#e8f4f8') +
        rc(x, y, side, d, '#bdaea1') +
        rc(x + w - side, y, side, d, '#bdaea1') +
        rc(x, y + d - back, w, back, '#bae6fd') +
        ln(0, y + d - back, 0, y + d, 'stroke="#64748b"') +
        ln(x, y, x + w, y, 'stroke="#655e56" stroke-dasharray="18 10"')
      );
    }
    case 'radiator': {
      let s = rc(x, y, w, d, c || '#f4f4f2');
      const n = Math.min(60, Math.max(2, Math.round(w / 50)));
      for (let i = 1; i < n; i++)
        s += ln(
          x + (w * i) / n,
          y + d * 0.2,
          x + (w * i) / n,
          y + d * 0.8,
          'stroke="#94a3b8" stroke-width=".6"',
        );
      return s;
    }
    case 'pipe': {
      const n = Math.max(1, Math.min(8, Math.round(f?.count ?? 2)));
      if (f?.vertical === false) {
        let s = '';
        for (let i = 0; i < n; i++)
          s += ln(
            x,
            y + (d * (i + 0.5)) / n,
            x + w,
            y + (d * (i + 0.5)) / n,
            'stroke="#64748b" stroke-width="2"',
          );
        return rc(x, y, w, d, 'none', 'stroke-dasharray="6 4"') + s;
      }
      let s = '';
      for (let i = 0; i < n; i++)
        s += `<circle cx="${x + (w * (i + 0.5)) / n}" cy="${y + d / 2}" r="${Math.min(w / n, d) / 2}" fill="#e7e3dc" stroke="#475569" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
      return s;
    }
    case 'accesspanel':
      return (
        rc(x, y, w, d, c || '#f2efe9', 'stroke-dasharray="10 6"') +
        ln(x, y, x + w, y + d, 'stroke="#94a3b8"') +
        ln(x + w, y, x, y + d, 'stroke="#94a3b8"')
      );
    case 'windowbuilt':
    case 'window':
    case 'windowwide':
    case 'windowslide':
    case 'windowbay':
    case 'windowcorner': {
      let s = rc(x, y, w, d, '#eaf5fb');
      const n = windowSpec(f || { type: t }).sections;
      for (let i = 1; i < n; i++)
        s += ln(x + (w * i) / n, y, x + (w * i) / n, y + d, 'stroke="#64748b"');
      return (
        s +
        ln(x, y + d * 0.25, x + w, y + d * 0.25, 'stroke="#64748b"') +
        ln(x, y + d * 0.75, x + w, y + d * 0.75, 'stroke="#64748b"')
      );
    }
    case 'bed': {
      if (w < 1350) {
        const pw = Math.min(w - 160, 520),
          ph = Math.min(270, d * 0.16);
        const px = x + (w - pw) / 2,
          py = y + 105;
        const by = y + d * 0.46,
          bh = y + d - 30 - by;
        return (
          rc(x, y, w, 70, '#c8ab8d', 'rx="6"') +
          rc(x + 10, y + 60, w - 20, d - 70, '#d4bca2', 'rx="16"') +
          rc(x + 22, y + 72, w - 44, d - 92, '#faf8f5', 'rx="12"') +
          rc(px, py, pw, ph, '#ffffff', 'rx="28"') +
          ln(px + pw * 0.3, py + ph / 2, px + pw * 0.7, py + ph / 2, ST_FAINT) +
          rc(x + 22, by, w - 44, bh, '#8ea896', 'rx="12"') +
          rc(x + 22, by, w - 44, 75, '#9eb8a5', 'rx="8"') +
          ln(x + 30, by + 75, x + w - 30, by + 75, 'stroke="#6b8f75" stroke-dasharray="8 6"') +
          rc(x + 10, y + d - 18, w - 20, 14, '#c8ab8d', 'rx="4"')
        );
      }

      const pw = (w - 160) / 2,
        ph = Math.min(300, d * 0.17),
        py = y + 115;
      const dy = py + ph + 35;
      const ry = y + d * 0.58,
        rh = y + d - 30 - ry;
      return (
        rc(x, y, w, 80, '#c8ab8d', 'rx="8"') +
        rc(x + 10, y + 70, w - 20, d - 80, '#d4bca2', 'rx="18"') +
        rc(x + 22, y + 82, w - 44, d - 102, '#faf8f5', 'rx="14"') +
        rc(x + 35, py, pw - 20, ph, '#ffffff', 'rx="30"') +
        ln(x + 55, py + ph / 2, x + 15 + pw, py + ph / 2, ST_FAINT) +
        rc(x + 55 + pw, py, pw - 20, ph, '#ffffff', 'rx="30"') +
        ln(x + 75 + pw, py + ph / 2, x + 35 + 2 * pw, py + ph / 2, ST_FAINT) +
        rc(x + 22, dy, w - 44, y + d - 30 - dy, '#f4efe8', 'rx="14"') +
        rc(x + 22, ry, w - 44, rh, '#d5bfab', 'rx="14"') +
        rc(x + 22, ry, w - 44, 80, '#e2cfbd', 'rx="8"') +
        ln(x + 30, ry + 80, x + w - 30, ry + 80, 'stroke="#b59c86" stroke-dasharray="10 8"') +
        rc(x + 10, y + d - 18, w - 20, 14, '#c8ab8d', 'rx="4"')
      );
    }
    case 'sofa': {
      const col = c || '#ede8df';
      const aw = Math.min(180, Math.max(110, w * 0.11)),
        bd = Math.min(220, Math.max(140, d * 0.25));
      const n = w >= 1900 ? 3 : 2,
        cw = (w - 2 * aw - 28) / n;
      let s =
        rc(x, y, w, d, shade(col, 0.94), 'rx="24"') +
        rc(x + 10, y + 10, w - 20, bd, col, 'rx="18"') +
        rc(x + 10, y + 10, aw, d - 20, col, 'rx="18"') +
        rc(x + w - aw - 10, y + 10, aw, d - 20, col, 'rx="18"');
      for (let i = 0; i < n; i++) {
        const cx_i = x + aw + 14 + i * cw;
        s +=
          rc(cx_i, y + bd + 10, cw, d - bd - 22, shade(col, 1.04), 'rx="16"') +
          ln(cx_i + 12, y + d - 25, cx_i + cw - 12, y + d - 25, ST_FAINT);
      }

      const pw = Math.min(220, w * 0.12),
        ph = Math.min(180, d * 0.22);
      const px = x + w - aw - pw - 15,
        py = y + bd + 20;
      s += `<g transform="rotate(-18 ${px + pw / 2} ${py + ph / 2})">
        <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="14" fill="#cbb094" ${ST}/>
        <line x1="${px + pw * 0.25}" y1="${py + ph / 2}" x2="${px + pw * 0.75}" y2="${py + ph / 2}" stroke="#a88c70" stroke-width="1.2"/>
      </g>`;
      return s;
    }
    case 'cornersofa': {
      const col = c || '#ede8df';
      const cw = Math.min(1050, w * 0.38),
        sd = Math.min(950, d * 0.48),
        b = 180;
      let s = pa(
        `M${x + 30} ${y} H${x + w - 50} Q${x + w} ${y} ${x + w} ${y + 50} V${y + d - 30} Q${x + w} ${y + d} ${x + w - 30} ${y + d} H${x + w - cw + 30} Q${x + w - cw} ${y + d} ${x + w - cw} ${y + d - 30} V${y + sd + 30} Q${x + w - cw} ${y + sd} ${x + w - cw - 30} ${y + sd} H${x + 30} Q${x} ${y + sd} ${x} ${y + sd - 30} V${y + 30} Q${x} ${y} ${x + 30} ${y} Z`,
        shade(col, 0.94),
      );

      s +=
        rc(x + 10, y + 10, w - 20, b, col, 'rx="16"') +
        rc(x + w - b - 10, y + 10, b, d - 20, col, 'rx="16"') +
        rc(x + 10, y + 10, b, sd - 20, col, 'rx="16"');

      const n = 2,
        mw = (w - cw - b - 20) / n;
      for (let i = 0; i < n; i++)
        s += rc(x + b + 10 + i * mw, y + b + 10, mw, sd - b - 20, shade(col, 1.04), 'rx="14"');
      s += rc(x + w - cw + 10, y + b + 10, cw - b - 20, d - b - 20, shade(col, 1.04), 'rx="16"');

      const p1x = x + b + 15,
        p1y = y + b + 25;
      s += `<g transform="rotate(22 ${p1x + 70} ${p1y + 60})"><rect x="${p1x}" y="${p1y}" width="140" height="120" rx="12" fill="#76937f" ${ST}/></g>`;
      const p2x = x + w - cw - 40,
        p2y = y + b + 25;
      s += `<g transform="rotate(-25 ${p2x + 70} ${p2y + 60})"><rect x="${p2x}" y="${p2y}" width="140" height="120" rx="12" fill="#76937f" ${ST}/></g>`;
      return s;
    }
    case 'armchair': {
      const col = c || '#76937f';
      const aw = Math.min(150, Math.max(100, w * 0.17)),
        bd = Math.min(200, Math.max(120, d * 0.25));
      const cw = w - 2 * aw - 24;
      const pillowCol = col === '#76937f' || col === '#5c8766' ? '#b87462' : '#76937f';
      let s =
        rc(x, y, w, d, shade(col, 0.92), 'rx="20"') +
        rc(x + 10, y + 10, w - 20, bd, col, 'rx="16"') +
        rc(x + 10, y + 10, aw, d - 20, col, 'rx="14"') +
        rc(x + w - aw - 10, y + 10, aw, d - 20, col, 'rx="14"');

      s +=
        rc(x + aw + 12, y + bd + 10, cw, d - bd - 22, shade(col, 1.06), 'rx="14"') +
        ln(x + aw + 24, y + d - 25, x + w - aw - 24, y + d - 25, ST_FAINT);

      const pw = Math.min(240, w * 0.32),
        ph = Math.min(170, d * 0.22);
      const px = x + w / 2 - pw / 2 + 10,
        py = y + bd + 15;
      s += `<g transform="rotate(-15 ${px + pw / 2} ${py + ph / 2})">
        <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="12" fill="${pillowCol}" ${ST}/>
        <line x1="${px + pw * 0.25}" y1="${py + ph / 2}" x2="${px + pw * 0.75}" y2="${py + ph / 2}" stroke="${shade(pillowCol, 0.8)}" stroke-width="1.2"/>
      </g>`;
      return s;
    }
    case 'nightstand': {
      return (
        rc(x, y, w, d, '#d8bea2', 'rx="16"') +
        rc(x + 12, y + 12, w - 24, d - 24, '#dfcbb5', 'rx="12"') +
        `<circle cx="${x + w * 0.72}" cy="${y + d * 0.35}" r="${w * 0.22}" fill="#fff6dd" ${ST}/>` +
        `<circle cx="${x + w * 0.72}" cy="${y + d * 0.35}" r="${w * 0.13}" fill="#ffeed0" ${ST_FINE}/>` +
        `<circle cx="${x + w * 0.72}" cy="${y + d * 0.35}" r="${w * 0.06}" fill="#e5a86a"/>` +
        bookSvg(x + w * 0.14, y + d * 0.48, w * 0.38, d * 0.36, '#475569', -12)
      );
    }
    case 'wardrobe': {
      const n = w >= 1500 ? 3 : 2,
        pw = (w - 20) / n;
      const rail = y + d * 0.45,
        reach = Math.min(190, d * 0.26),
        front = y + d - Math.min(70, d * 0.12);
      let s =
        rc(x, y, w, d, '#c8ab8d', 'rx="8"') +
        rc(x + 10, y + 10, w - 20, d - 20, '#e4d3c3', 'rx="4"');
      for (let hx = x + 110; hx <= x + w - 90; hx += 180)
        s += ln(hx - reach * 0.18, rail - reach, hx + reach * 0.18, rail + reach, ST_FAINT);
      s +=
        ln(x + 40, rail, x + w - 40, rail, ST_FINE) + ln(x + 10, front, x + w - 10, front, ST_FINE);
      for (let i = 1; i < n; i++)
        s += ln(x + 10 + i * pw, front, x + 10 + i * pw, y + d - 10, ST_FINE);
      return s;
    }
    case 'desk': {
      const lw = Math.min(340, w * 0.26),
        ld = Math.min(220, d * 0.4);
      return (
        rc(x, y, w, d, '#d8bea2', 'rx="12"') +
        rc(x + 12, y + 12, w - 24, d - 24, '#dfcbb5', 'rx="8"') +
        laptopSvg(0, 0, lw, ld) +
        cupSvg(x + w - 160, 0, Math.min(38, d * 0.08)) +
        plantSvg(x + 160, 0, Math.min(70, d * 0.14), '#c48a60', '#5c8766')
      );
    }
    case 'officechair': {
      let s = '';
      for (let k = 0; k < 5; k++)
        s += `<line x1="0" y1="0" x2="0" y2="${m * 0.48}" transform="rotate(${k * 72})" stroke="#475569" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
        <circle cx="0" cy="${m * 0.48}" r="12" transform="rotate(${k * 72})" fill="#1e293b"/>`;
      return (
        s +
        rc(x + w * 0.14, y + d * 0.22, w * 0.72, d * 0.56, '#8a95a5', 'rx="32"') +
        rc(x + w * 0.18, y + d * 0.06, w * 0.64, d * 0.18, '#6b7787', 'rx="16"') +
        rc(x + w * 0.3, y - d * 0.04, w * 0.4, d * 0.1, '#535c69', 'rx="10"') +
        rc(x + w * 0.04, y + d * 0.3, w * 0.1, d * 0.36, '#475569', 'rx="14"') +
        rc(x + w * 0.86, y + d * 0.3, w * 0.1, d * 0.36, '#475569', 'rx="14"')
      );
    }
    case 'chair': {
      return (
        rc(x + 20, y, w - 40, d * 0.22, '#5c534b', 'rx="12"') +
        rc(x + 25, y + d * 0.18, w - 50, d * 0.76, c || '#b87462', 'rx="22"') +
        ln(x + 40, y + d - 20, x + w - 40, y + d - 20, ST_FAINT)
      );
    }
    case 'table': {
      const col = c || '#d8bea2';
      let s =
        rc(x + w * 0.05, y, w * 0.9, d, col, 'rx="24"') +
        rc(x + w * 0.05 + 12, y + 12, w * 0.9 - 24, d - 24, '#dfcbb5', 'rx="18"') +
        plantSvg(0, 0, Math.min(w, d) * 0.16, '#c48a60', '#5c8766');

      const cw = Math.min(280, w * 0.22),
        cd = Math.min(160, d * 0.22);
      if (builtinExtras(f as Furniture, state.furniture).seats !== false) {
        s +=
          rc(-w * 0.28, y - cd * 0.55, cw, cd, '#b87462', 'rx="18"') +
          rc(w * 0.06, y - cd * 0.55, cw, cd, '#b87462', 'rx="18"') +
          rc(-w * 0.28, y + d - cd * 0.45, cw, cd, '#b87462', 'rx="18"') +
          rc(w * 0.06, y + d - cd * 0.45, cw, cd, '#b87462', 'rx="18"');
        if (w >= 1700) {
          s +=
            rc(x - cd * 0.4, -cw * 0.5, cd, cw, '#b87462', 'rx="18"') +
            rc(x + w - cd * 0.6, -cw * 0.5, cd, cw, '#b87462', 'rx="18"');
        }
      }
      return s;
    }
    case 'roundtable': {
      let s =
        ec(0, 0, w / 2, d / 2, '#d8bea2') +
        ec(0, 0, w / 2 - 14, d / 2 - 14, '#dfcbb5') +
        plantSvg(0, 0, w * 0.16, '#c48a60', '#5c8766');
      const r = w / 2,
        cr = w * 0.16;
      s +=
        ec(0, -r - cr * 0.3, cr * 1.3, cr * 0.7, '#b87462') +
        ec(0, r + cr * 0.3, cr * 1.3, cr * 0.7, '#b87462') +
        ec(-r - cr * 0.3, 0, cr * 0.7, cr * 1.3, '#b87462') +
        ec(r + cr * 0.3, 0, cr * 0.7, cr * 1.3, '#b87462');
      return s;
    }
    case 'coffeetable': {
      if (Math.abs(w - d) < 120) {
        return (
          ec(0, 0, w / 2, d / 2, '#f8f8f7') +
          pa(
            `M${-w * 0.2} ${-d * 0.3} Q${0} ${-d * 0.1} ${w * 0.3} ${-d * 0.25}`,
            'none',
            'stroke="#e5e5e5" stroke-width="1.5"',
          ) +
          bookSvg(-w * 0.28, -d * 0.12, w * 0.28, d * 0.36, '#475569', -12) +
          plantSvg(w * 0.2, -d * 0.14, w * 0.15, '#c48a60', '#5c8766')
        );
      }

      return (
        `<path d="M${x + w * 0.2} ${y + 12} C${x + w * 0.5} ${y + d * 0.22} ${x + w * 0.8} ${y + 12} ${x + w - 20} ${y + d * 0.35} C${x + w} ${y + d * 0.75} ${x + w * 0.75} ${y + d - 12} ${x + w * 0.48} ${y + d - 28} C${x + w * 0.25} ${y + d - 15} ${x + 15} ${y + d * 0.8} ${x + 15} ${y + d * 0.4} C${x + 15} ${y + d * 0.15} ${x + w * 0.08} ${y + 12} ${x + w * 0.2} ${y + 12}Z" fill="#d8bea2" ${ST}/>` +
        bookSvg(-w * 0.08, -d * 0.12, w * 0.24, d * 0.38, '#475569', -15)
      );
    }
    case 'sidetable': {
      return (
        ec(0, 0, w / 2, d / 2, '#f8f8f7') +
        ec(0, 0, w / 2 - 10, d / 2 - 10, '#f0efe9') +
        plantSvg(0, 0, w * 0.22, '#c48a60', '#5c8766')
      );
    }
    case 'tvstand': {
      return (
        rc(x, y, w, d, '#d8bea2', 'rx="10"') +
        rc(x + 10, y + 10, w - 20, d - 20, '#dfcbb5', 'rx="6"') +
        (builtinExtras(f as Furniture, state.furniture).screen !== false
          ? rc(-180, y + d * 0.44, 360, d * 0.14, '#2d3748', 'rx="4"') +
            rc(-w * 0.28, y + d * 0.4, w * 0.56, d * 0.1, '#1a202c', 'rx="3"')
          : '') +
        plantSvg(x + w - 180, 0, d * 0.22, '#c48a60', '#5c8766')
      );
    }
    case 'bookshelf': {
      let s = rc(x, y, w, d, '#d8bea2', 'rx="6"');
      const bookCols = [
        '#f8fafc',
        '#475569',
        '#b87462',
        '#76937f',
        '#d8bea2',
        '#334155',
        '#e2e8f0',
        '#c48a60',
      ];
      let bx = x + 30;
      while (bx < -120) {
        const bw = 35 + ((bx * 7) % 25);
        s += rc(bx, y + 10, bw, d - 20, bookCols[Math.abs(bx) % bookCols.length], 'rx="2"');
        bx += bw + 8;
      }
      s += plantSvg(0, 0, d * 0.32, '#c48a60', '#5c8766');
      bx = 120;
      while (bx < x + w - 40) {
        const bw = 35 + ((bx * 11) % 25);
        s += rc(bx, y + 10, bw, d - 20, bookCols[Math.abs(bx) % bookCols.length], 'rx="2"');
        bx += bw + 8;
      }
      return s;
    }
    case 'cabinet':
    case 'shoecab': {
      let s =
        rc(x, y, w, d, '#d8bea2', 'rx="8"') +
        rc(x + 10, y + 10, w * 0.38, d - 20, '#dfcbb5', 'rx="4"') +
        rc(x + w * 0.38 + 15, y + 10, w * 0.62 - 25, d - 20, '#ebe1d3', 'rx="4"');
      for (let fx = x + w * 0.38 + 35; fx < x + w - 25; fx += 35) {
        s += ln(fx, y + 12, fx, y + d - 12, ST_FAINT);
      }
      return s + plantSvg(x + w - 140, 0, d * 0.22, '#c48a60', '#5c8766');
    }
    case 'dresser': {
      return (
        rc(x, y, w, d, '#d8bea2', 'rx="10"') +
        rc(x + 10, y + 10, w - 20, d - 20, '#dfcbb5', 'rx="6"') +
        ln(x + w * 0.15, y + 25, x + w * 0.85, y + 25, 'stroke="#64748b" stroke-width="2"') +
        (builtinExtras(f as Furniture, state.furniture).seat !== false
          ? ec(0, d / 2 + 180, 160, 140, '#dfcbb5')
          : '')
      );
    }
    case 'counter': {
      if (!showsCounterFixtures(f as Furniture, state.furniture))
        return (
          rc(x, y, w, d, f?.topColor || '#f8f8f7', 'rx="8"') +
          ln(x, y + d - 40, x + w, y + d - 40, ST_FINE)
        );

      return (
        rc(x, y, w, d, f?.topColor || '#f8f8f7', 'rx="8"') +
        rc(x + 120, y + 70, 560, d - 140, '#cbd5e1', 'rx="16"') +
        rc(x + 140, y + 90, 520, d - 180, '#94a3b8', 'rx="12"') +
        `<circle cx="${x + 400}" cy="0" r="32" fill="#e2e8f0" ${ST_FINE}/>` +
        `<circle cx="${x + 400}" cy="${y + 45}" r="24" fill="#cbd5e1" ${ST}/>` +
        rc(x + w - 850, y + 65, 720, d - 130, '#1f2937', 'rx="12"') +
        `<circle cx="${x + w - 670}" cy="0" r="140" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${x + w - 670}" cy="0" r="65" fill="#374151" ${ST_FINE}/>` +
        `<circle cx="${x + w - 310}" cy="0" r="140" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${x + w - 310}" cy="0" r="65" fill="#374151" ${ST_FINE}/>`
      );
    }
    case 'island': {
      return (
        rc(x, y, w, d, f?.topColor || '#f8f8f7', 'rx="12"') +
        rc(-300, y + 100, 600, 400, '#cbd5e1', 'rx="16"') +
        `<circle cx="0" cy="${y + 300}" r="30" fill="#e2e8f0" ${ST_FINE}/>` +
        `<circle cx="0" cy="${y + 60}" r="24" fill="#94a3b8" ${ST}/>` +
        ec(-w * 0.28, y + d + 30, 150, 95, '#76937f') +
        ec(0, y + d + 30, 150, 95, '#76937f') +
        ec(w * 0.28, y + d + 30, 150, 95, '#76937f')
      );
    }
    case 'barstool': {
      return ec(0, 0, w / 2, d / 2, '#76937f') + ec(0, -d * 0.12, w * 0.38, d * 0.22, '#8ea896');
    }
    case 'stove': {
      return (
        rc(x, y, w, d, '#1f2937', 'rx="12"') +
        `<circle cx="${-w / 4}" cy="0" r="${m * 0.3}" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${-w / 4}" cy="0" r="${m * 0.14}" fill="#374151"/>` +
        `<circle cx="${w / 4}" cy="0" r="${m * 0.3}" fill="none" stroke="#4b5563" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
        `<circle cx="${w / 4}" cy="0" r="${m * 0.14}" fill="#374151"/>`
      );
    }
    case 'ksink': {
      return (
        rc(x, y, w, d, '#d5d9dd', 'rx="12"') +
        rc(x + 50, y + 60, w - 100, d - 120, '#94a3b8', 'rx="14"') +
        `<circle cx="0" cy="0" r="30" fill="#e2e8f0" ${ST_FINE}/>` +
        `<circle cx="0" cy="${y + 35}" r="22" fill="#cbd5e1" ${ST}/>`
      );
    }
    case 'fridge': {
      return (
        rc(x, y, w, d, '#d5d9dd', 'rx="14"') +
        ln(x + 10, y + d * 0.68, x + w - 10, y + d * 0.68, 'stroke="#8a9299" stroke-width="2.5"') +
        rc(x + w * 0.2, y + d * 0.64, w * 0.6, 20, '#64748b', 'rx="4"')
      );
    }
    case 'washer':
    case 'dryer': {
      return (
        rc(x, y, w, d, '#ffffff', 'rx="14"') +
        ln(x + 10, y + 100, x + w - 10, y + 100, ST_FINE) +
        `<circle cx="${x + w - 130}" cy="${y + 50}" r="24" fill="#e2e8f0" ${ST_FINE}/>` +
        rc(x + 40, y + 36, 120, 28, '#1e293b', 'rx="3"') +
        `<circle cx="0" cy="${y + 340}" r="210" fill="#cbd5e1" ${ST}/>` +
        `<circle cx="0" cy="${y + 340}" r="175" fill="${t === 'dryer' ? '#374151' : '#1e293b'}"/>` +
        ec(30, y + 310, 120, 80, 'rgba(255,255,255,0.18)', `transform="rotate(-25 30 ${y + 310})"`)
      );
    }
    case 'toilet':
    case 'bidettoilet': {
      return (
        rc(x + 20, y, w - 40, 200, '#ffffff', 'rx="16"') +
        rc(-35, y + 80, 70, 36, '#e2e8f0', 'rx="8"') +
        ec(0, y + 440, w * 0.46, d * 0.34, '#ffffff') +
        ec(0, y + 440, w * 0.36, d * 0.26, '#f8fafc') +
        ec(0, y + 460, w * 0.24, d * 0.16, '#e2e8f0')
      );
    }
    case 'vanity': {
      return (
        rc(x, y, w, d, '#ffffff', 'rx="10"') +
        rc(x + 60, y + 70, w - 120, d - 140, '#f1f5f9', 'rx="12"') +
        rc(x + 85, y + 95, w - 170, d - 190, '#e2e8f0', 'rx="8"') +
        `<circle cx="0" cy="${y + d * 0.58}" r="20" fill="#cbd5e1"/>` +
        rc(-15, y + 30, 30, 50, '#cbd5e1', 'rx="6"')
      );
    }
    case 'shower': {
      return (
        rc(x, y, w, d, '#f1f5f9', 'rx="8"') +
        rc(x, y, 20, d, 'rgba(186,230,253,0.5)', 'stroke="#64748b"') +
        rc(x, y + d - 20, w * 0.7, 20, 'rgba(186,230,253,0.5)', 'stroke="#64748b"') +
        `<circle cx="${x + w - 180}" cy="${y + 180}" r="70" fill="#cbd5e1" ${ST}/>` +
        `<circle cx="${x + w - 180}" cy="${y + 180}" r="25" fill="#94a3b8"/>` +
        rc(x + w - 210, y + 150, 60, 60, '#cbd5e1', 'rx="4"')
      );
    }
    case 'bathtub': {
      return (
        rc(x, y, w, d, '#ffffff', 'rx="120"') +
        rc(x + 40, y + 35, w - 80, d - 70, '#bae6fd', 'rx="100"') +
        rc(x + 80, y + 65, w - 160, d - 130, '#93c5fd', 'rx="80"') +
        `<circle cx="${x + 120}" cy="0" r="24" fill="#cbd5e1" ${ST_FINE}/>`
      );
    }
    case 'plant': {
      return plantSvg(0, 0, m / 2, '#c48a60', '#5f8a69');
    }
    case 'rug': {
      return (
        rc(x, y, w, d, '#ede7dc', 'rx="30"') +
        rc(
          x + 80,
          y + 80,
          w - 160,
          d - 160,
          'none',
          'rx="20" stroke="#d5ccbe" stroke-dasharray="6 6"',
        )
      );
    }
    case 'floorlamp': {
      return (
        `<circle cx="0" cy="0" r="${m * 0.45}" fill="#fff6dd" ${ST}/>` +
        `<circle cx="0" cy="0" r="${m * 0.28}" fill="none" stroke="#f0d8a8" stroke-dasharray="4 3"/>` +
        `<circle cx="0" cy="0" r="${m * 0.1}" fill="#e5a86a"/>`
      );
    }
    case 'piano': {
      const kx = x + 80,
        kw = w - 160,
        kd = d * 0.24;
      let s =
        rc(x, y, w, d * 0.58, '#242322', 'rx="8"') +
        rc(x + 40, y + d * 0.58, w - 80, d * 0.38, '#32302e', 'rx="8"') +
        rc(kx, y + d * 0.58, kw, kd, '#faf8f5');
      for (let i = 1; i < 26; i++)
        s += ln(kx + (kw * i) / 26, y + d * 0.58, kx + (kw * i) / 26, y + d * 0.58 + kd, ST_FAINT);
      return s;
    }
    case 'treadmill': {
      return (
        rc(x, y, w, d, '#374151', 'rx="40"') +
        rc(x + 90, y + 300, w - 180, d - 420, '#111827', 'rx="20"') +
        rc(x, y, w, 240, '#4b5563', 'rx="30"')
      );
    }
    case 'crib': {
      let s =
        rc(x, y, w, d, '#dfcbba', 'rx="16"') +
        rc(x + 40, y + 40, w - 80, d - 80, '#ffffff', 'rx="12"');
      for (let sx = x + 80; sx < x + w - 50; sx += 80)
        s += ln(sx, y, sx, y + 40, ST_FAINT) + ln(sx, y + d - 40, sx, y + d, ST_FAINT);
      return s;
    }
    case 'beanbag': {
      return (
        ec(0, 0, w / 2, d / 2, '#ede8df') +
        ec(-w * 0.06, -d * 0.06, w * 0.32, d * 0.28, '#dfcbba', 'opacity=".8"')
      );
    }
    case 'waterheater': {
      return (
        rc(x, y, w, d, '#f8fafc', `rx="${d / 2}"`) +
        rc(x + w * 0.2, y + 10, w * 0.6, d - 20, 'none', 'stroke="#cbd5e1" stroke-dasharray="4 3"')
      );
    }
    case 'aircon': {
      return (
        rc(x, y, w, d, '#ffffff', 'rx="20"') +
        ln(x + 30, y + d * 0.7, x + w - 30, y + d * 0.7, ST_FINE)
      );
    }
    case 'acwall': {
      return (
        rc(x, y, w, d, '#ffffff', 'rx="16"') +
        ln(x + 30, y + d * 0.65, x + w - 30, y + d * 0.65, ST_FINE)
      );
    }
    case 'dishwasher': {
      return (
        rc(x, y, w, d, '#d5d9dd', 'rx="12"') +
        ln(x + 10, y + d - 70, x + w - 10, y + d - 70, ST_FINE) +
        rc(x + w * 0.3, y + d - 45, w * 0.4, 20, '#64748b', 'rx="3"')
      );
    }
    case 'ovencol': {
      return (
        rc(x, y, w, d, '#dfcbba', 'rx="8"') +
        rc(x + 40, y + 40, w - 80, d * 0.45, '#1e293b', 'rx="6"') +
        rc(x + 40, y + d * 0.52, w - 80, d * 0.42, '#1e293b', 'rx="6"')
      );
    }
    case 'purifier': {
      return (
        rc(x, y, w, d, '#ffffff', 'rx="30"') +
        rc(
          x + 30,
          y + 30,
          w - 60,
          d - 60,
          'none',
          'rx="20" stroke="#cbd5e1" stroke-dasharray="3 3"',
        )
      );
    }
    default:
      return rc(x, y, w, d, c, 'rx="8"');
  }
}

function furnSVG(
  t: string,
  w: number,
  d: number,
  c: string | undefined,
  f: Furniture | null = null,
  furnished: boolean = false,
): string {
  const textured = texturedPlanSymbol(t, w, d, c as string, f);
  if (textured) return textured;
  const surface = furnitureSurface(t, w, d, c as string, f, furnished);
  if (surface) return surface;
  const expanded = expandedPlanSymbol(
    t,
    w,
    d,
    c as string,
    editorPreferences.renderStyle === 'handDrawn',
    f,
  );
  if (expanded) return expanded;
  if (editorPreferences.renderStyle === 'handDrawn') {
    return handDrawnFurnSVG(t, w, d, c, f);
  }
  return defaultFurnSVG(t, w, d, c, f);
}

const insidePlanRoom = (px: number, py: number): boolean =>
  ROOMS.some((room) => {
    const poly = room.poly;
    if (!poly || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i],
        b = poly[j];
      if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0])
        inside = !inside;
    }
    return inside;
  });

function sillBoardSVG(f: Furniture): string {
  if (!isStandardWindow(f)) return '';
  const board = windowSpec(f).board;
  if (!board) return '';
  const a = ((f.rot || 0) * Math.PI) / 180,
    nx = -Math.sin(a),
    ny = Math.cos(a),
    r = f.d / 2 + 150;
  const minus =
    insidePlanRoom(f.cx - nx * r, f.cy - ny * r) && !insidePlanRoom(f.cx + nx * r, f.cy + ny * r);
  const y = minus ? -f.d / 2 - board.projection : f.d / 2;
  return `<rect x="${-f.w / 2 - board.extend}" y="${y}" width="${f.w + 2 * board.extend}" height="${board.projection}" fill="#f4f1ea" stroke="#8c8173" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
}

const NOLABEL = [
  'plant',
  'floorlamp',
  'sidetable',
  'barstool',
  'beanbag',
  'nightstand',
  'coffeetable',
  'tvstand',
  'chair',
  'stove',
  'ksink',
  'rug',
  'counter',
  'toilet',
  'bidettoilet',
];
const plankDefs = new Set<string>();
function roomFill(settings: RoomSettings): string {
  const material = MATS[settings?.mat as string];
  if (!material?.product || !settings.layout) return `url(#m-${settings?.mat})`;
  const id = plankPatternId(settings.mat as string, settings.layout);
  if (!plankDefs.has(id)) {
    plankDefs.add(id);
    $('#defs').insertAdjacentHTML(
      'beforeend',
      plankPatternMarkup(settings.mat as string, material as PatternMaterial, settings.layout),
    );
  }
  return `url(#${id})`;
}
function renderRooms() {
  let s = '';
  ROOMS.forEach(
    (r) =>
      (s += `<polygon class="room in-[.tool-select]:hover:opacity-80" data-room="${esc(r.id)}" points="${r.poly.map((p) => p.join(',')).join(' ')}" fill="${roomFill(state.rooms[r.id])}"/>`),
  );
  const sill = ([a, b, c, d]: Rect): string =>
    `<rect x="${a}" y="${b}" width="${c - a}" height="${d - b}" fill="#eedecb" stroke="#c8ab8d" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  DOORS.forEach((d) => (s += sill(d.rect)));
  SLIDES.forEach((d) => (s += sill(d.rect)));
  setSvgLayerMarkup('#gRooms', s);
}

function furnitureLabelZone(f: Furniture): Rect | null {
  if (isStair(f)) return stairLabelZone(f);
  const { w, d, type } = f,
    x = -w / 2,
    y = -d / 2;
  if (type === 'bed') {
    const top = w < 1350 ? y + 125 + Math.min(270, d * 0.16) : y + 150 + Math.min(300, d * 0.17);
    return [x + 30, top, x + w - 30, w < 1350 ? y + d * 0.46 : y + d * 0.58];
  }
  if (type === 'sofa') {
    const arm = Math.min(180, Math.max(110, w * 0.11)),
      back = Math.min(220, Math.max(140, d * 0.25));
    return [x + arm + 14, y + back + 10, x + w - arm - 14, y + d - 30];
  }
  if (type === 'cornersofa') {
    const chaise = Math.min(1050, w * 0.38),
      seat = Math.min(950, d * 0.48);
    return [x + 190, y + 190, x + w - chaise, y + seat - 10];
  }
  if (type === 'table' || type === 'roundtable') {
    const plant = Math.min(w, d) * 0.16 * 1.25,
      inset = type === 'roundtable' ? w * 0.2 : w * 0.05 + 24;
    return [x + inset, plant, x + w - inset, y + d - (type === 'roundtable' ? d * 0.12 : 24)];
  }
  if (type === 'desk') return [x + 24, Math.min(220, d * 0.4) / 2 + 10, x + w - 24, y + d - 12];
  return null;
}

function furnitureLabel(f: Furniture): string {
  const text = String(nm(f.name) || '').trim();
  if (!text) return '';
  const fit = fitFurnitureLabel({
    text,
    w: f.w,
    d: f.d,
    rot: f.rot,
    zone: furnitureLabelZone(f),
    measure: measureText,
  });
  if (!fit) return '';
  return `<text class="furn-label" translate="no" transform="translate(${Math.round(fit.x)} ${Math.round(fit.y)}) rotate(${-(f.rot as number)})" font-size="${fit.size}" text-anchor="middle" dominant-baseline="central" fill="#4a443c" stroke="#fbf9f4" stroke-opacity=".85" stroke-width="${Math.round(fit.size * 0.24)}" stroke-linejoin="round" paint-order="stroke" pointer-events="none" ${zoomGate(fit.size)}>${esc(fit.text)}</text>`;
}

let serviceStacks = new Map();
let illustrationFrame = 0;
function refreshPlanIllustrations() {
  if (illustrationFrame) return;
  illustrationFrame = requestAnimationFrame(() => {
    illustrationFrame = 0;
    renderFurn();
    syncZoomGates();
  });
}
function renderFurn() {
  const g = $('#gFurn');
  g.setAttribute('display', ui.layers.furn ? 'inline' : 'none');
  const furnished = editorPreferences.renderStyle === 'furnished' && !ui.layers.printView;

  serviceStacks = serviceStackMap(state.furniture);
  setStairLabels({ up: T('ui.stairs.up') });
  const markup = state.furniture
    .map((f) => {
      const stack = serviceStacks.get(f.id);
      if (stack && stack[0] !== f) return '';
      const badge = stack ? serviceStackBadge(f, stack.length, Math.min(140, 11 / view.s)) : '';
      const opening = f.type.startsWith('window') || f.type.startsWith('door');
      const label =
        !opening && !NOLABEL.includes(f.type) && !isServicePoint(f) && !isStair(f)
          ? furnitureLabel(f)
          : '';
      const hitArea = opening
        ? `<rect x="${-f.w / 2 - 80}" y="${-f.d / 2 - 80}" width="${f.w + 160}" height="${f.d + 160}" fill="transparent" pointer-events="all"/>`
        : '';
      let symbol = furnSVG(f.type, f.w, f.d, f.color, f, furnished);
      const gap = isSwingDoor(f)
        ? `<rect data-door-gap x="${-f.w / 2}" y="${-f.d / 2}" width="${f.w}" height="${f.d}" fill="#f4efe6"/>`
        : '';
      if (furnished) {
        const url = furnitureIllustrationUrl(f.type, f.color, f);
        symbol = furnishedPlanSymbol(
          f.type,
          f.w,
          f.d,
          symbol,
          illustrationReady(url, refreshPlanIllustrations) ? url : '',
          isServicePoint(f),
        );
      }
      return `<g class="furn cursor-move" data-fid="${esc(f.id)}" data-type="${esc(f.type)}" transform="translate(${f.cx} ${f.cy}) rotate(${f.rot})">${sillBoardSVG(f)}${gap}${symbol}${label}${hitArea}${badge}</g>`;
    })
    .join('');
  setSvgLayerMarkup('#gFurn', markup);
  renderSystemTags();
}
function renderSystemTags() {
  const g = $('#gSystemTags');
  if (!g) return;
  const size = Math.min(260, 11 / view.s);
  setSvgLayerMarkup(
    g,
    ui.layers.circuitLabels && ui.layers.furn && state?.systems?.length
      ? state.furniture
          .filter((f) => !serviceStacks.has(f.id))
          .map((f) => systemTagMarkup(state, f, { size }))
          .join('')
      : '',
  );
}

const railingStroke = ' stroke="#5c5750" stroke-width="1" vector-effect="non-scaling-stroke"';
function railingBars(start: Point, end: Point, thickness: number): string {
  return `<line class="pointer-events-none" x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="#5c5750" stroke-width="${thickness * 0.5}" stroke-dasharray="20 94"/>`;
}
function renderWalls() {
  const joins = joinFootprints(ANGLED_WALLS);
  const angledMarkup = ANGLED_WALLS.map(
    (w, i) =>
      `<polygon class="wall cursor-pointer" data-angled="${i}" points="${joins[i].map((p) => p.join(',')).join(' ')}" fill="${w.type === 'structural' ? '#b8412c' : w.type === 'exterior' ? '#5c5750' : w.type === 'railing' ? '#fbfaf7' : '#8a8378'}"${w.type === 'railing' ? railingStroke : ''}/>${w.type === 'railing' ? railingBars(w.start, w.end, w.thickness) : ''}`,
  ).join('');
  const markup =
    angledMarkup +
    WALLS.map((w, i) => {
      const [x0, y0, x1, y1, k] = w,
        id = 'w' + i,
        dem = state.demolished.includes(id);
      let fill =
        k === 'b'
          ? ui.layers.bearing
            ? '#b8412c'
            : '#3f3c38'
          : k === 'low'
            ? '#e9e3d8'
            : k === 'railing'
              ? '#fbfaf7'
              : k === 'e'
                ? '#5c5750'
                : '#8a8378';
      let ex =
        k === 'low'
          ? 'stroke="#8f897d" stroke-width="1" vector-effect="non-scaling-stroke"'
          : k === 'railing'
            ? railingStroke
            : '';
      if (dem) {
        fill = 'rgba(198,91,58,.12)';
        ex =
          'stroke="#c65b3a" stroke-width="1.2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"';
      }
      const segment = k === 'railing' && !dem ? legacyWallToSegment(w, liveWallGeometry) : null,
        bars = segment ? railingBars(segment.start, segment.end, segment.thickness) : '';
      return `<rect class="wall cursor-pointer" data-wall="${id}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${fill}" ${ex}/>${bars}`;
    }).join('');
  const openings = openingRects({
    windows: WINS,
    doors: DOORS,
    slides: SLIDES,
    furniture: state.furniture,
  });
  const corners = rectWallCorners(WALLS, state.demolished, openings, ANGLED_WALLS)
    .map(({ rect: [x0, y0, x1, y1], kind }) => {
      const fill =
        kind === 'b'
          ? ui.layers.bearing
            ? '#b8412c'
            : '#3f3c38'
          : kind === 'e'
            ? '#5c5750'
            : '#8a8378';
      return `<rect class="wall pointer-events-none" data-wall-corner x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${fill}"/>`;
    })
    .join('');
  setSvgLayerMarkup('#gWalls', markup + corners);
}

function renderOpenings() {
  const WS = 'stroke="#4f7394" stroke-width="1.25" vector-effect="non-scaling-stroke"';
  let s = '';
  WINS.forEach(([x0, y0, x1, y1], index) => {
    const w = x1 - x0,
      h = y1 - y0;
    s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f7fbfd" ${WS}/>`;
    if (w >= h)
      [1 / 3, 2 / 3].forEach(
        (t) => (s += `<line x1="${x0}" y1="${y0 + h * t}" x2="${x1}" y2="${y0 + h * t}" ${WS}/>`),
      );
    else
      [1 / 3, 2 / 3].forEach(
        (t) => (s += `<line x1="${x0 + w * t}" y1="${y0}" x2="${x0 + w * t}" y2="${y1}" ${WS}/>`),
      );
  });
  const DS = 'stroke="#3d3a34" stroke-width="1.25" vector-effect="non-scaling-stroke"';
  DOORS.forEach((d) => {
    const [hx, hy] = d.h,
      L = d.len,
      T = 40;
    const ox = hx + d.o[0] * L,
      oy = hy + d.o[1] * L,
      cx = hx + d.c[0] * L,
      cy = hy + d.c[1] * L;
    const sweep = d.o[0] * d.c[1] - d.o[1] * d.c[0] > 0 ? 1 : 0;
    const col = d.entry ? '#476657' : '#3d3a34';
    s += `<polygon class="furn cursor-move" data-door="${DOORS.indexOf(d)}" points="${hx},${hy} ${ox},${oy} ${ox + d.c[0] * T},${oy + d.c[1] * T} ${hx + d.c[0] * T},${hy + d.c[1] * T}" fill="#fff" stroke="${col}" stroke-width="${d.entry ? 2 : 1.25}" vector-effect="non-scaling-stroke"/>`;
    if (d.glazed) {
      const { left, right } = doorPane(L, doorTop(d, Infinity), d),
        corner = (along: number, across: number): string =>
          `${hx + d.o[0] * along + d.c[0] * across},${hy + d.o[1] * along + d.c[1] * across}`;
      s += `<polygon data-door-glass points="${corner(left, 0)} ${corner(right, 0)} ${corner(right, T)} ${corner(left, T)}" fill="${doorGlassColor}" stroke="${col}" stroke-width="0.85" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    }
    s += `<path d="M${ox} ${oy}A${L} ${L} 0 0 ${sweep} ${cx} ${cy}" fill="none" stroke="#3d3a34" stroke-width="0.85" vector-effect="non-scaling-stroke" stroke-dasharray="5 3" opacity=".75"/>`;
  });
  SLIDES.forEach(({ rect: [x0, y0, x1, y1], v }) => {
    if (v) {
      const L = y1 - y0,
        m = (x0 + x1) / 2;
      s += `<rect x="${m - 45}" y="${y0}" width="40" height="${L * 0.55}" fill="#fff" ${DS}/><rect x="${m + 5}" y="${y1 - L * 0.55}" width="40" height="${L * 0.55}" fill="#fff" ${DS}/>`;
    } else {
      const L = x1 - x0,
        m = (y0 + y1) / 2;
      s += `<rect x="${x0}" y="${m - 45}" width="${L * 0.55}" height="40" fill="#fff" ${DS}/><rect x="${x1 - L * 0.55}" y="${m + 5}" width="${L * 0.55}" height="40" fill="#fff" ${DS}/>`;
    }
  });

  const entryDoor = DOORS.find((d) => d.entry);
  if (entryDoor) {
    const [x0, y0, x1, y1] = entryDoor.rect;
    const cx = (x0 + x1) / 2,
      baseY = Math.max(y0, y1);
    s += `<g class="entry-mark"><path d="M${cx} ${baseY + 380}V${baseY + 120}M${cx - 100} ${baseY + 220}L${cx} ${baseY + 120}L${cx + 100} ${baseY + 220}" fill="none" stroke="#e8492b" stroke-width="2" vector-effect="non-scaling-stroke"/>
          <text x="${cx + 150}" y="${baseY + 240}" font-size="150" text-anchor="start" dominant-baseline="central" fill="#476657" stroke="#fbf9f4" stroke-width="30" stroke-linejoin="round" paint-order="stroke">${tr('ui.entry')}</text></g>`;
  }

  WINS.forEach((r, i) => {
    const [x0, y0, x1, y1] = r,
      pad = 65;
    s += `<rect data-window="${i}" x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad * 2}" fill="transparent" pointer-events="all" / class="[cursor:pointer]">`;
  });
  DOORS.forEach((d, i) => {
    const [x0, y0, x1, y1] = d.rect,
      pad = 65;
    s += `<rect data-door="${i}" x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad * 2}" fill="transparent" pointer-events="all" / class="[cursor:pointer]">`;
  });
  setSvgLayerMarkup('#gOpen', s);
}

const LABEL_FREE_TYPES = /^(rug|roomzone|balconyutility|balconylounge|balconygarden|window)/;
const roundedPoly = (poly: Polygon): Polygon =>
  poly.map(([x, y]): Pair => [Math.round(x), Math.round(y)]);
const boundsOverlap = (a: Rect, b: Rect): boolean =>
  a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
function furnitureFootprint(f: Furniture): Polygon {
  const top = isSwingDoor(f) ? Math.min(-f.d / 2, f.d / 2 - f.w) : -f.d / 2;
  const a = ((f.rot || 0) * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [
    [-f.w / 2, top],
    [f.w / 2, top],
    [f.w / 2, f.d / 2],
    [-f.w / 2, f.d / 2],
  ].map(([x, y]): Pair => [f.cx + x * c - y * s, f.cy + x * s + y * c]);
}
function roomLabelContext() {
  const walls = [
    ...WALLS.filter((_, i) => !state.demolished.includes('w' + i)).map(([x0, y0, x1, y1]) =>
      R(x0, y0, x1, y1),
    ),
    ...joinFootprints(ANGLED_WALLS),
    ...state.furniture.filter((f) => f.type.startsWith('wall')).map(furnitureFootprint),
  ].map((poly) => ({ poly: roundedPoly(poly), bounds: bbox(poly) }));
  const obstacles = [
    ...state.furniture
      .filter(
        (f) =>
          !f.type.startsWith('wall') &&
          !LABEL_FREE_TYPES.test(f.type) &&
          !isServicePoint(f) &&
          f.w > 0 &&
          f.d > 0,
      )
      .map((f) => ({ poly: roundedPoly(furnitureFootprint(f)), weight: 1 })),
    ...state.furniture
      .filter((f) => f.type === 'rug' && f.w > 0 && f.d > 0)
      .map((f) => ({ poly: roundedPoly(furnitureFootprint(f)), weight: 0.25 })),
    ...DOORS.map((d) => {
      const [hx, hy] = d.h,
        L = d.len,
        k = L * Math.SQRT1_2;
      return {
        poly: roundedPoly([
          [hx, hy],
          [hx + d.o[0] * L, hy + d.o[1] * L],
          [hx + (d.o[0] + d.c[0]) * k, hy + (d.o[1] + d.c[1]) * k],
          [hx + d.c[0] * L, hy + d.c[1] * L],
        ]),
        weight: 0.8,
      };
    }),
  ].map((o) => ({ ...o, bounds: bbox(o.poly) }));
  return { walls, obstacles };
}
const roomLabelCache = new Map();
function roomLabelPlacement(r: Room, context: ReturnType<typeof roomLabelContext>) {
  const name = String(nm(state.rooms[r.id]?.name ?? r.name) || '').trim(),
    areaText = areaUnit(area(r.poly)),
    box = bbox(r.poly),
    size = area(r.poly);
  const blocked = [
    ...context.walls.filter((w) => boundsOverlap(w.bounds, box)).map((w) => w.poly),
    ...ROOMS.filter(
      (o) =>
        o !== r &&
        o.poly?.length > 2 &&
        boundsOverlap(bbox(o.poly), box) &&
        (area(o.poly) < size || (area(o.poly) === size && ROOMS.indexOf(o) > ROOMS.indexOf(r))),
    ).map((o) => roundedPoly(o.poly)),
  ];
  const obstacles = context.obstacles.filter((o) => boundsOverlap(o.bounds, box));
  const key = JSON.stringify([
    name,
    areaText,
    roundedPoly(r.poly),
    blocked,
    obstacles.map((o) => [o.poly, o.weight]),
  ]);
  if (roomLabelCache.has(key)) return roomLabelCache.get(key);
  const placement = placeRoomLabel({
    poly: r.poly,
    name,
    area: areaText,
    blocked,
    obstacles,
    measure: measureText,
  });
  if (roomLabelCache.size > 400) roomLabelCache.clear();
  roomLabelCache.set(key, placement);
  return placement;
}
function renderLabels() {
  const g = $('#gLabels');
  g.setAttribute('display', ui.layers.labels ? 'inline' : 'none');
  const context = roomLabelContext();
  const markup = ROOMS.filter((r) => r.at && r.poly?.length > 2)
    .map((r) => {
      const placement = roomLabelPlacement(r, context);
      if (!placement) return '';
      return roomLabelLines(placement)
        .map(
          (line) =>
            `<text x="${Math.round(line.x)}" y="${Math.round(line.y)}" font-size="${line.size}"${line.name ? ' font-weight="600"' : ''} text-anchor="middle" dominant-baseline="central" translate="no" fill="${line.name ? '#2b2824' : '#6f665a'}" stroke="#fbf9f4" stroke-width="${Math.round(line.size * 0.2)}" stroke-linejoin="round" paint-order="stroke">${esc(line.text)}</text>`,
        )
        .join('');
    })
    .join('');
  setSvgLayerMarkup(g, markup);
}

function renderDims() {
  const DC = '#6f6556',
    LS = `stroke="${DC}" stroke-width="0.75" vector-effect="non-scaling-stroke"`,
    TK = `stroke="${DC}" stroke-width="1.6" vector-effect="non-scaling-stroke"`;
  const txt = (
    x: number,
    y: number,
    label: ReturnType<typeof layoutDimensionText>[number],
    rot?: boolean,
  ): string =>
    `<text x="${Math.round(x)}" y="${Math.round(y)}" font-size="${label.size}" text-anchor="middle" fill="${DC}" ${rot ? `transform="rotate(-90 ${Math.round(x)} ${Math.round(y)})"` : ''}${label.row ? ` ${zoomGate(label.size, 5.5)}` : ''}>${label.text}</text>`;
  const chain = (horiz: boolean, at: number, start: number, segs: number[]): string => {
    const pts = [start];
    segs.forEach((v) => pts.push(pts[pts.length - 1] + v));
    let s = horiz
      ? `<line x1="${pts[0]}" y1="${at}" x2="${pts.at(-1)}" y2="${at}" ${LS}/>`
      : `<line x1="${at}" y1="${pts[0]}" x2="${at}" y2="${pts.at(-1)}" ${LS}/>`;
    pts.forEach(
      (p) =>
        (s += horiz
          ? `<line x1="${p}" y1="${at - 170}" x2="${p}" y2="${at + 170}" ${LS}/><line x1="${p - 80}" y1="${at + 80}" x2="${p + 80}" y2="${at - 80}" ${TK}/>`
          : `<line x1="${at - 170}" y1="${p}" x2="${at + 170}" y2="${p}" ${LS}/><line x1="${at - 80}" y1="${p + 80}" x2="${at + 80}" y2="${p - 80}" ${TK}/>`),
    );

    for (const label of layoutDimensionText(pts, {
      measure: measureText,
      size: 180 * dimensionScale,
      minSize: 130 * dimensionScale,
    })) {
      const offset = label.row ? 70 + label.size * 0.74 : -70;
      s += horiz ? txt(label.mid, at + offset, label) : txt(at + offset, label.mid, label, true);
    }
    return s;
  };
  const g = $('#gDims');

  const [frameLeft, frameTop, frameRight, frameBottom] =
    captureDimensionFrame ?? houseBounds(ROOMS);

  const dimensionWalls = [
    ...WALLS.filter((_, i) => !state.demolished.includes('w' + i)),
    ...state.furniture
      .filter((f) => f.type.startsWith('wall'))
      .map((f): LegacyWall => {
        const vertical =
          Math.abs(Math.sin(((f.rot as number) * Math.PI) / 180)) >
          Math.abs(Math.cos(((f.rot as number) * Math.PI) / 180));
        const len = f.w,
          thick = f.d;
        return vertical
          ? [f.cx - thick / 2, f.cy - len / 2, f.cx + thick / 2, f.cy + len / 2, 'n']
          : [f.cx - len / 2, f.cy - thick / 2, f.cx + len / 2, f.cy + thick / 2, 'n'];
      }),
  ];

  const EDGE_TOL = 300;
  const uniqueSorted = (values: number[]): number[] =>
    values.sort((a, b) => a - b).filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > 1);
  const onOuterEdge = (w: LegacyWall, side: string): boolean => {
    const [x0, y0, x1, y1] = w;
    if (side === 'top')
      return Math.min(y0, y1) <= frameTop + EDGE_TOL && Math.max(y0, y1) >= frameTop - EDGE_TOL;
    if (side === 'bottom')
      return (
        Math.min(y0, y1) <= frameBottom + EDGE_TOL && Math.max(y0, y1) >= frameBottom - EDGE_TOL
      );
    if (side === 'left')
      return Math.min(x0, x1) <= frameLeft + EDGE_TOL && Math.max(x0, x1) >= frameLeft - EDGE_TOL;
    return Math.min(x0, x1) <= frameRight + EDGE_TOL && Math.max(x0, x1) >= frameRight - EDGE_TOL;
  };
  const segmentOnSide = (side: string) => {
    const horiz = side === 'top' || side === 'bottom';
    const start = horiz ? frameLeft : frameTop;
    const end = horiz ? frameRight : frameBottom;
    const edges = dimensionWalls
      .filter((w) => onOuterEdge(w, side))
      .filter((w) =>
        horiz
          ? Math.abs(w[2] - w[0]) <= Math.abs(w[3] - w[1])
          : Math.abs(w[3] - w[1]) <= Math.abs(w[2] - w[0]),
      )
      .flatMap((w) => (horiz ? [w[0], w[2]] : [w[1], w[3]]))
      .filter((v) => v > start && v < end);
    const pts = mergeShortSegments(uniqueSorted([start, ...edges, end]), 30);
    return pts.slice(1).map((v, i) => v - pts[i]);
  };
  const topSegments = segmentOnSide('top');
  const bottomSegments = segmentOnSide('bottom');
  const leftSegments = segmentOnSide('left');
  const rightSegments = segmentOnSide('right');
  g.innerHTML =
    chain(true, frameTop - 750, frameLeft, topSegments) +
    chain(true, frameTop - 1250, frameLeft, [frameRight - frameLeft]) +
    chain(true, frameBottom + 790, frameLeft, bottomSegments) +
    chain(true, frameBottom + 1290, frameLeft, [frameRight - frameLeft]) +
    chain(false, frameLeft - 800, frameTop, leftSegments) +
    chain(false, frameLeft - 1300, frameTop, [frameBottom - frameTop]) +
    chain(false, frameRight + 800, frameTop, rightSegments) +
    chain(false, frameRight + 1300, frameTop, [frameBottom - frameTop]);
  g.setAttribute('display', ui.layers.dims ? 'inline' : 'none');
}

function renderGrid() {
  $('#gGrid').innerHTML =
    `<rect x="-20000" y="-20000" width="55000" height="55000" fill="${ui.layers.grid ? 'url(#grid)' : 'transparent'}" data-bg="1"/>`;
}

function renderMeasure(): void {
  const k = 1 / view.s,
    fs = 12 * k;
  const one = (a: Point, b: Point, tmp: boolean, item?: Measure): string => {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) return '';
    let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (ang > 90 || ang < -90) ang += 180;
    const mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2,
      nx = (-(b.y - a.y) / L) * 5 * k,
      ny = ((b.x - a.x) / L) * 5 * k;
    const col = tmp ? '#c23a1f' : '#e8492b',
      S = `stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"`;
    const label = `${tmp ? Math.round(L) : (item?.label ?? Math.round(L))} mm`,
      width = measureText(label, fs, 600),
      along = width + 12 * k > L ? L / 2 + width / 2 + 8 * k : 0;
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" ${S}/>
      <line x1="${a.x - nx}" y1="${a.y - ny}" x2="${a.x + nx}" y2="${a.y + ny}" ${S}/><line x1="${b.x - nx}" y1="${b.y - ny}" x2="${b.x + nx}" y2="${b.y + ny}" ${S}/>
      <text x="${mx + along}" y="${my - 5 * k}" font-size="${fs}" text-anchor="middle" fill="${col}" font-weight="600" transform="rotate(${ang} ${mx} ${my})"
        stroke="#fff" stroke-width="${3.5 * k}" stroke-linejoin="round" paint-order="stroke">${label}</text>`;
  };
  let s = state.measures.map((m) => one(m.a, m.b, false, m)).join('');
  s += (state.areaMeasurements || []).map((poly) => areaMeasurementMarkup(poly, k)).join('');
  if (ui.mA && ui.mCur) s += one(ui.mA, ui.mCur, true);
  if (ui.mA) s += `<circle cx="${ui.mA.x}" cy="${ui.mA.y}" r="${3 * k}" fill="#2f5d62"/>`;
  setSvgLayerMarkup('#gMeasure', s);
  $('#gMeasure').setAttribute('display', ui.layers.customDimensions ? 'inline' : 'none');
}

function renderPolygonTools(): void {
  const scale = 1 / view.s;
  const measuring = ui.tool === 'measureArea';
  const editing = ui.tool === 'floorOutline' && floorOutline;
  setSvgLayerMarkup('#gAreaDraft', measuring ? areaDraftMarkup(areaDraft, areaCursor, scale) : '');
  setSvgLayerMarkup(
    '#gFloorOutline',
    editing ? floorOutlineMarkup(floorOutline!.poly, floorOutline!.handle, scale, COARSE) : '',
  );
  $('#floorOutlineActions').hidden = !editing;
  $('#areaMeasureActions').hidden = !measuring;
  if (editing) {
    const { handle, poly } = floorOutline!;
    const edge = handle?.kind === 'edge';
    const corner = handle?.kind === 'corner';
    $<HTMLButtonElement>('#floorAddCorner').disabled = !edge || poly.length >= polygonPointLimit;
    $('#floorRemoveEdge').hidden = corner;
    $<HTMLButtonElement>('#floorRemoveEdge').disabled = !edge || poly.length < 5;
    $('#floorRemoveCorner').hidden = !corner;
    $<HTMLButtonElement>('#floorRemoveCorner').disabled = poly.length < 4;
  }
  if (measuring) {
    const value = $('#areaMeasureValue');
    value.textContent =
      areaDraft.length >= 3 && validPlanPolygon(areaDraft) ? areaUnit(area(areaDraft)) : '';
    value.hidden = !value.textContent;
    $<HTMLButtonElement>('#areaMeasureBack').disabled = !areaDraft.length;
    $<HTMLButtonElement>('#areaMeasureDone').disabled = areaDraft.length < 3;
  }
}

function renderSel(): void {
  const k = 1 / view.s;
  let s = '';
  if (ui.sel?.kind === 'furn') {
    const f = getF(ui.sel.id);
    if (f) {
      if (hasOpeningClearance(f) && (f.frontClearance || f.sashWidth)) {
        const { mode, zone, blockers } = openingClearance(state, f);
        const tone = blockers.length
          ? 'fill-accent-600/10 stroke-accent-600'
          : 'fill-sage-100/55 stroke-sage-700';
        const points = (polygon: Pair[]): string =>
          polygon.map((point) => point.join(',')).join(' ');
        if (zone.length)
          s += `<g pointer-events="none" aria-hidden="true">
            <polygon data-opening-clearance="${esc(f.id)}" ${mode === 'appliance' ? `data-appliance-clearance="${esc(f.id)}"` : ''} points="${points(zone)}" class="${tone}" vector-effect="non-scaling-stroke" stroke-width="1.5" stroke-dasharray="6 4"/>
            ${blockers.map((blocker) => `<polygon data-clearance-blocker="${esc(blocker.id)}"${blocker.part ? ` data-clearance-part="${esc(blocker.part)}"` : ''} points="${points(blocker.polygon)}" class="fill-accent-600/30 stroke-accent-600" vector-effect="non-scaling-stroke" stroke-width="1.5"/>`).join('')}
          </g>`;
      }
      const p = 5 * k,
        A = 'stroke="#e8492b" vector-effect="non-scaling-stroke"',
        hs = COARSE ? 1.7 : 1,
        ro = (COARSE ? 40 : 26) * k,
        hit = (COARSE ? 24 : 11) * k;
      const sx = f.w / 2 + p,
        sy = f.d / 2 + p;
      s += `<g transform="translate(${f.cx} ${f.cy}) rotate(${f.rot})">
        <rect x="${-f.w / 2 - p}" y="${-f.d / 2 - p}" width="${f.w + 2 * p}" height="${f.d + 2 * p}" fill="none" ${A} stroke-width="1.5" stroke-dasharray="5 3" pointer-events="none"/>
        <line x1="0" y1="${-f.d / 2 - p}" x2="0" y2="${-f.d / 2 - ro}" ${A} stroke-width="1" pointer-events="none"/>
        <circle data-handle="rot" cx="0" cy="${-f.d / 2 - ro}" r="${hit}" fill="transparent"/>
        <circle data-handle="rot" cx="0" cy="${-f.d / 2 - ro}" r="${6 * hs * k}" fill="#fff" ${A} stroke-width="1.5"><title>${tr('ui.editor.drag.to.rotate.shift.for.free.angle')}</title></circle>
        <circle data-handle="size" cx="${sx}" cy="${sy}" r="${hit}" fill="transparent"/>
        <rect data-handle="size" x="${sx - 5 * hs * k}" y="${sy - 5 * hs * k}" width="${10 * hs * k}" height="${10 * hs * k}" fill="#e8492b"><title>${tr('ui.editor.drag.to.resize')}</title></rect></g>`;
      const { hh } = aabb(f);
      s += `<text x="${f.cx}" y="${f.cy + hh + 24 * k}" font-size="${12 * k}" text-anchor="middle" fill="#c23a1f" font-weight="600" pointer-events="none"
        stroke="#fff" stroke-width="${3 * k}" paint-order="stroke">${f.w} × ${f.d}</text>`;
      s += serviceSelection(state, f, k);
    }
  } else if (ui.sel?.kind === 'window') {
    const r = WINS[ui.sel.index];
    if (r)
      s += `<rect x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" fill="none" stroke="#e8492b" stroke-width="3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  } else if (ui.sel?.kind === 'room' && ui.tool !== 'floorOutline') {
    const r = ROOMS.find((r) => r.id === (ui.sel as { id: string }).id);
    if (r)
      s += `<polygon points="${r.poly.map((p) => p.join(',')).join(' ')}" fill="rgba(232,73,43,.06)" stroke="#e8492b" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  } else if (ui.sel?.kind === 'angledWall') {
    const w = ANGLED_WALLS[ui.sel.index];
    if (w) {
      const poly = joinFootprints(ANGLED_WALLS)[ui.sel.index];
      s += `<polygon points="${poly.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#e8492b" stroke-width="3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
      for (const [i, p] of [w.start, w.end].entries())
        s += `<circle data-angled-end="${i}" cx="${p.x}" cy="${p.y}" r="${12 / view.s}" fill="#fff" stroke="#e8492b" stroke-width="2" vector-effect="non-scaling-stroke" / class="[cursor:move]">`;
    }
  } else if (ui.sel?.kind === 'wall') {
    const w = WALLS[ui.sel.index];
    if (w)
      s += `<rect x="${w[0]}" y="${w[1]}" width="${w[2] - w[0]}" height="${w[3] - w[1]}" fill="none" stroke="#e8492b" stroke-width="3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
    if (w) {
      const horizontal = w[2] - w[0] >= w[3] - w[1];
      const ends = horizontal
        ? [
            [w[0], (w[1] + w[3]) / 2],
            [w[2], (w[1] + w[3]) / 2],
          ]
        : [
            [(w[0] + w[2]) / 2, w[1]],
            [(w[0] + w[2]) / 2, w[3]],
          ];
      ends.forEach(
        ([x, y], i) =>
          (s += `<circle data-wall-end="${i}" cx="${x}" cy="${y}" r="${14 * k}" fill="transparent" style="cursor:${horizontal ? 'ew' : 'ns'}-resize"/><circle data-wall-end="${i}" cx="${x}" cy="${y}" r="${6 * k}" fill="#fff" stroke="#e8492b" stroke-width="2" vector-effect="non-scaling-stroke" style="cursor:${horizontal ? 'ew' : 'ns'}-resize"><title>Drag to resize the wall; Shift disables snapping</title></circle>`),
      );
      s += `<text x="${(w[0] + w[2]) / 2}" y="${w[1] - 16 * k}" font-size="${12 * k}" fill="#c23a1f" text-anchor="middle">${Math.round(Math.max(w[2] - w[0], w[3] - w[1]))} mm</text>`;
    }
  }
  for (const f of selectedFurniture()) {
    if (ui.sel?.kind === 'furn' && ui.sel.id === f.id) continue;
    s += `<g transform="translate(${f.cx} ${f.cy}) rotate(${f.rot})"><rect x="${-f.w / 2}" y="${-f.d / 2}" width="${f.w}" height="${f.d}" fill="rgba(30,136,180,.10)" stroke="#198cbd" stroke-width="2" vector-effect="non-scaling-stroke" stroke-dasharray="7 5" pointer-events="none"/></g>`;
  }
  if (ui.sel?.kind === 'room' && ui.sideHover) {
    const [[x0, y0], [x1, y1]] = [ui.sideHover.from, ui.sideHover.to];
    s += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="#e8492b" stroke-width="7" stroke-linecap="round" stroke-opacity=".85" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  }
  setSvgLayerMarkup('#gSel', s);
  refreshArrangementButtons();
  refreshGroupButtons();
}

function renderWallDraft(): void {
  const node = $('#gWallDraft');
  if (!node) return;
  if (ui.tool !== 'wallDraw' || !ui.wallStart || !ui.wallCursor) {
    setSvgLayerMarkup(node, '');
    return;
  }
  const a = ui.wallStart,
    b = ui.wallCursor;
  if (Math.hypot(a.x - b.x, a.y - b.y) < 30) {
    setSvgLayerMarkup(node, '');
    return;
  }
  const poly = segmentFootprint({ start: a, end: b, thickness: 180 });
  setSvgLayerMarkup(
    node,
    `<polygon points="${poly.map((p) => p.join(',')).join(' ')}" fill="rgba(232,73,43,.09)" stroke="#e8492b" stroke-dasharray="9 5" pointer-events="none"/>`,
  );
}
const svgRenderer = createSvgRenderer({
  layers: [
    renderGrid,
    renderRooms,
    renderFurn,
    renderWalls,
    renderOpenings,
    renderDims,
    renderLabels,
    renderMeasure,
    renderSel,
    renderWallDraft,
    renderCollisionWarnings,
    renderPlanDiagnostics,
    renderPhases,
    renderNotes,
    renderPolygonTools,
    renderLevels,
    renderSun,
  ],
  afterRender: () => {
    renderPanel();
    updateHeader();
    syncModeHint();
    syncLevels();
    sceneController?.sync();
  },
});
function syncLevels(): void {
  const levels = levelStack(state).map(({ id, name, index, elevation, height, slab, active }) => ({
    id,
    name,
    index,
    elevation,
    height,
    slab,
    active,
  }));
  const active = activeLevelId(state);
  if (levelState.activeId !== active) levelState.activeId = active;
  if (JSON.stringify(levelState.levels) !== JSON.stringify(levels)) levelState.levels = levels;
}
function renderSun() {
  if (!sunStudy.active) return setSvgLayerMarkup('#gSun', '');
  const site = state.site || defaultSite(),
    date = sunStudy.date || isoDateInZone(new Date(), site.timeZone),
    position = sunAt(date, sunStudy.minutes, site);
  const patches = sunPatches(
    { furniture: state.furniture, rooms: ROOMS.filter((room) => room.counted !== false) },
    position,
    site.north || 0,
  );
  const points = (poly: Pair[]): string => poly.map((p) => p.map(Math.round).join(',')).join(' ');
  const shadows = patches.length
    ? sunShadows(
        {
          furniture: state.furniture,
          walls: projectWalls(state).filter(
            (wall, index) =>
              !state.demolished.includes(wall.id) && !state.demolished.includes(`w${index}`),
          ),
        },
        position,
        site.north || 0,
      )
    : [];
  setSvgLayerMarkup(
    '#gSun',
    patches.length
      ? `<mask id="sun-shade" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><rect x="-100000" y="-100000" width="200000" height="200000" fill="#fff"/>${shadows.map((shadow) => `<polygon points="${points(shadow.poly)}" fill="#000"/>`).join('')}</mask><g mask="url(#sun-shade)">${patches
          .map(
            (patch) =>
              `<polygon data-sun-patch="${esc(patch.id)}" points="${points(patch.beam)}" fill="#fbbf24" fill-opacity=".28" stroke="#f59e0b" stroke-opacity=".4" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`,
          )
          .join('')}</g>`
      : '',
  );
}
watch(
  () => [sunStudy.active, sunStudy.date, Math.round(sunStudy.minutes)],
  () => renderSun(),
);
function setActiveLevel(id: string, { silent = false }: { silent?: boolean } = {}): boolean {
  if (id === activeLevelId(state)) return true;
  if (drag || switching || !levelStack(state).some((level) => level.id === id)) return false;
  if (['wallDraw', 'measure', 'measureArea', 'floorOutline'].includes(ui.tool) && !silent)
    setTool('select');
  ui.mA = null;
  ui.wallStart = null;
  syncArchitecture();
  replaceProject(swapActiveLevel(JSON.parse(JSON.stringify(state)), id));
  restoreArchitecture(state.architecture);
  if (!silent) {
    ui.sel = null;
    selectionManager.clear?.();
    multiFurniture.clear();
    clearFurnitureGuides();
  }
  svgRenderer.invalidate();
  if (readOnly && viewMode === '2d') fitView();
  renderAll();
  if (!silent)
    window.dispatchEvent(
      new CustomEvent('floorplan:level-change', {
        detail: { levelId: id, revision: projectStore.revision },
      }),
    );
  return true;
}
function stepLevel(direction: number): void {
  const stack = levelStack(state),
    index = stack.findIndex((level) => level.active),
    next = stack[index + direction];
  if (next) setActiveLevel(next.id);
}
function renderLevels(): void {
  const stack = levelStack(state),
    index = stack.findIndex((level) => level.active);
  let under = '';
  if (ui.layers.levelBelow && index > 0) {
    const below = levelContent(state, stack[index - 1].id),
      demolished = new Set(below.demolished || []);
    const points = (poly: Pair[]): string => poly.map((p) => p.join(',')).join(' ');
    for (const room of below.architecture?.rooms || [])
      if (room.poly?.length >= 3)
        under += `<polygon points="${points(room.poly)}" fill="none" stroke="#b7afa2" stroke-width="1" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>`;
    projectWalls({ architecture: below.architecture || {} }).forEach((wall, i) => {
      if (demolished.has(wall.id) || demolished.has(`w${i}`)) return;
      under += `<polygon points="${points(segmentFootprint(wall))}" fill="#cfc8bc" fill-opacity=".55"/>`;
    });
    for (const item of below.furniture || [])
      if (isStair(item) && item.toLevel !== stack[index].id)
        under += `<polygon points="${stairFootprint(item)
          .map((p) => `${p.x},${p.y}`)
          .join(
            ' ',
          )}" fill="none" stroke="#b7afa2" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }
  setSvgLayerMarkup('#gUnderlay', under);
  const voids = levelVoids(state, stack[index]?.id)
    .map((opening) => {
      const pts = opening.poly.map((p) => p.join(',')).join(' ');
      const rails = opening.rails
        .map(
          ([a, b]) =>
            `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#3d3833" stroke-width="2.2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`,
        )
        .join('');
      const cx = opening.poly.reduce((sum, p) => sum + p[0], 0) / opening.poly.length,
        cy = opening.poly.reduce((sum, p) => sum + p[1], 0) / opening.poly.length,
        size = Math.min(140, 11 / view.s);
      return `<g data-void="${esc(opening.stairId)}"><polygon points="${pts}" fill="#fbf9f4"/><polygon points="${pts}" fill="url(#fc-hatch)" opacity=".16"/><polygon points="${pts}" fill="none" stroke="#59665c" stroke-width="1" stroke-dasharray="10 6" vector-effect="non-scaling-stroke"/>${rails}<text x="${cx}" y="${cy}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="#59665c" stroke="#fbf9f4" stroke-width="${size * 0.24}" paint-order="stroke">${esc(T(opening.exit ? 'ui.levels.void.down' : 'ui.levels.void.open'))}</text></g>`;
    })
    .join('');
  setSvgLayerMarkup('#gVoids', voids);
}
function fitLibraryPreviews(root: ParentNode): void {
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  probe.setAttribute(
    'style',
    'position:absolute;left:-9999px;top:0;width:10px;height:10px;visibility:hidden',
  );
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  probe.append(group);
  document.body.append(probe);
  for (const svg of root.querySelectorAll('.item-preview > svg')) {
    group.innerHTML = svg.innerHTML;
    let box: DOMRect;
    try {
      box = group.getBBox();
    } catch {
      continue;
    }
    if (!box.width || !box.height) continue;
    const pad = Math.max(box.width, box.height) * 0.06;
    svg.setAttribute(
      'viewBox',
      `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`,
    );
  }
  probe.remove();
}
function renderAll(): void {
  svgRenderer.render();
}
function renderChangedLayers(indices: number[]): void {
  svgRenderer.invalidate(indices);
  svgRenderer.renderDirty();
}

function updateHeader(): void {
  if (readOnly) return;
  const tot = ROOMS.filter((r) => r.counted !== false).reduce((a, r) => a + area(r.poly), 0);
  const guide = LAYOUT_GUIDES[state.layoutType],
    layout = guide.name;
  $<HTMLSelectElement>('#layoutType').value = state.layoutType;
  if (viewState) {
    viewState.layoutType = state.layoutType;
    viewState.site = state.site ? { ...state.site } : null;
  }
  $('#brandTitle').textContent = 'Floorcery';
  const layoutName = T(`ui.layout.name.${state.layoutType}`);
  document.title = `${currentPlan()?.name || layoutName} — Floorcery`;
  $('#subtitle').textContent = areaUnit(tot);
  $<HTMLButtonElement>('#undo').disabled = !undoStack.length;
  $<HTMLButtonElement>('#redo').disabled = !redoStack.length;
  $('#undo').style.opacity = String(undoStack.length ? 1 : 0.4);
  $('#redo').style.opacity = String(redoStack.length ? 1 : 0.4);
}

const esc = (s: unknown): string =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c],
  );

function wallSegmentOf(w: LegacyWall): Wall | undefined {
  const key = w.slice(0, 5).join(':');
  return WALL_SEGMENTS.find(
    (seg) => seg.legacyRect && seg.legacyRect.slice(0, 5).join(':') === key,
  );
}
function selectedIds(): string[] {
  const sel = ui.sel;
  if (sel?.kind === 'furn') return multiFurniture.size > 1 ? [...multiFurniture] : [sel.id];
  if (sel?.kind === 'room') return [sel.id];
  if (sel?.kind === 'wall')
    return [WALLS[sel.index] && wallSegmentOf(WALLS[sel.index])?.id].filter(Boolean) as string[];
  if (sel?.kind === 'angledWall') return [ANGLED_WALLS[sel.index]?.id].filter(Boolean) as string[];
  return [];
}
const idChip = (id: string | undefined): string =>
  id
    ? `<button type="button" class="inline-flex max-w-full min-w-0 items-center gap-1 self-center rounded-md border border-line bg-sheet px-1.5 py-0.5 font-mono text-[11px] tracking-normal text-graphite normal-case hover:border-accent-600 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent-600" data-copy-id="${esc(id)}" title="${esc(T('ui.id.copy'))}" aria-label="${esc(T('ui.id.copy.label', { id }))}"><span class="truncate">@${esc(id)}</span>${iconMarkup('copy', 12)}</button>`
    : '';
async function copyId(id: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(`@${id}`);
    toast(T('ui.id.copied', { id }));
  } catch {
    toast(T('ui.id.copy.failed', { id }));
  }
}
function syncNoteTarget(): void {
  const sel = ui.sel;
  let target: NoteTarget | false | null = null;
  if (sel?.kind === 'furn')
    target = multiFurniture.size > 1 ? false : { kind: 'furniture', id: sel.id };
  else if (sel?.kind === 'room') target = { kind: 'room', id: sel.id };
  else if (sel?.kind === 'wall') {
    const id = WALLS[sel.index] && wallSegmentOf(WALLS[sel.index])?.id;
    target = id ? { kind: 'wall', id } : false;
  } else if (sel?.kind === 'angledWall') {
    const id = ANGLED_WALLS[sel.index]?.id;
    target = id ? { kind: 'wall', id } : false;
  } else if (sel) target = false;
  if (JSON.stringify(target) !== JSON.stringify(homeRecordState.target))
    homeRecordState.target = target;
}
function renderNotes(): void {
  const anchors = state.notes?.length ? noteAnchors(state) : [];
  const r = 4.5 / view.s,
    ring = 1.5 / view.s,
    inset = 14 / view.s;
  setSvgLayerMarkup(
    '#gNotes',
    anchors
      .filter((a) => a.kind !== 'furniture' || ui.layers.furn)
      .map(
        (a) =>
          `<circle data-note-badge="${esc(a.kind)}:${esc(a.id)}" cx="${Math.round(a.inset ? a.x - inset : a.x)}" cy="${Math.round(a.inset ? a.y + inset : a.y)}" r="${r.toFixed(1)}" fill="${a.issue ? '#d97706' : '#3f3f46'}" stroke="#ffffff" stroke-width="${ring.toFixed(1)}"/>`,
      )
      .join(''),
  );
}
function renderPanel(): void {
  if (readOnly) return;
  syncNoteTarget();
  renderFab();
  const p = $('#panel');
  if (ui.sideHover && ui.sel?.kind !== 'room') ui.sideHover = null;
  p.onclick = (event) => {
    const chip = (event.target as HTMLElement).closest?.('[data-copy-id]') as
      | HTMLElement
      | null
      | undefined;
    if (chip) copyId(chip.dataset.copyId!);
  };
  if (ui.sel?.kind === 'furn' && multiFurniture.size > 1) {
    p.innerHTML = `<div class="section"><h3>${T('ui.room.multi.selection', { count: multiFurniture.size })}</h3><p class="muted text-xs leading-relaxed text-mute">${T('ui.room.multi.help')}</p><label>${T('ui.room.multi.rotation')}<input type="number" id="multiRotAngle" value="45" step="1"></label><div class="${actionsClass}"><button class="${btnClass}" id="multiRotApply">${T('ui.room.multi.rotate.all')}</button><button class="${btnClass}" id="clearFurnMulti">${T('ui.keyboard.deselect.description')}</button></div></div>`;
    $('#multiRotApply').onclick = () =>
      rotateFurnitureSelection(Number($<HTMLInputElement>('#multiRotAngle').value));
    $('#clearFurnMulti').onclick = () => select(null);
    return;
  }
  if (ui.sel?.kind === 'furn') {
    const f = getF(ui.sel.id);
    if (f) {
      p.innerHTML = furnPanel(f);
      bindFurnPanel(f);
      return;
    }
  }
  if (ui.sel?.kind === 'door') {
    p.innerHTML = doorPanel(ui.sel.index);
    bindDoorPanel(ui.sel.index);
    return;
  }
  if (ui.sel?.kind === 'window') {
    p.innerHTML = windowPanel(ui.sel.index);
    bindWindowPanel(ui.sel.index);
    return;
  }
  const room = ui.sel?.kind === 'room' && ROOMS.find((r) => r.id === (ui.sel as { id: string }).id);
  if (room) {
    p.innerHTML = roomPanel(room);
    bindRoomPanel();
    return;
  }
  if (ui.sel?.kind === 'wall') {
    p.innerHTML = wallPanel(ui.sel.index);
    bindWallPanel(ui.sel.index);
    return;
  }
  if (ui.sel?.kind === 'angledWall') {
    p.innerHTML = angledWallPanel(ui.sel.index);
    bindAngledWallPanel(ui.sel.index);
    return;
  }
  p.innerHTML = overviewPanel();
  bindOverview();
}

function overviewPanel(): string {
  const areaMeasurements = state.areaMeasurements || [];
  const rows = ROOMS.filter((r) => r.counted !== false)
    .map((r) => {
      const st = state.rooms[r.id];
      return `<tr class="click cursor-pointer hover:bg-sheet" data-room="${esc(r.id)}"><td><span class="sw mr-1.5 inline-block size-3 rounded-sm border border-black/10 align-middle" style="background:${MATS[st.mat!].sw}"></span>${esc(nm(st.name))}${r.counted === false ? ' <span class="muted text-xs leading-relaxed text-mute">*</span>' : ''}</td>
      <td class="r text-right">${areaUnit(area(r.poly))}</td></tr>`;
    })
    .join('');
  const net = netFloorArea(ROOMS, state.rooms);
  const byMat: Record<string, number> = {};
  ROOMS.filter((r) => r.counted !== false).forEach((r) => {
    const m = state.rooms[r.id].mat!;
    byMat[m] = (byMat[m] || 0) + area(r.poly);
  });
  const floorQuote = createProjectQuote(state).rows.filter((row) => row.materialId);
  const cost = floorQuote.some((row) => row.amountMinor === null)
    ? null
    : floorQuote.reduce((sum, row) => sum + row.total!, 0);
  const matRows = Object.entries(byMat)
    .map(([m, a]) => {
      const c = floorQuote.find((row) => row.materialId === m)?.total ?? null;
      return `<tr><td><span class="sw mr-1.5 inline-block size-3 rounded-sm border border-black/10 align-middle" style="background:${MATS[m].sw}"></span>${MATS[m].product ? esc(MATS[m].name) : T(({ 'Oak Flooring': 'ui.room.flooring.oak', 'Walnut Flooring': 'ui.room.flooring.walnut', '300 Anti-slip Tile': 'ui.room.flooring.antislip', '800 Tile': 'ui.room.flooring.tile800', '600 Tile': 'ui.room.flooring.tile600', Marble: 'ui.materials.floor.marble', Terrazzo: 'ui.materials.floor.terrazzo', 'Wall-to-wall Carpet': 'ui.materials.floor.carpet' } as Record<string, string>)[MATS[m].name] || `ui.materials.floor.${m}`)}</td><td class="r text-right">${fmt(a, 1)} m²</td><td class="r text-right">${money(c)}</td></tr>`;
    })
    .join('');
  const dem = state.demolished.map((id) => WALLS[+id.slice(1)]);
  const demLen = dem.reduce((a, w) => a + Math.max(w[2] - w[0], w[3] - w[1]), 0) / 1000;
  return `
  <section><h3>${T('ui.room.areas')} <small>${T('ui.room.flooring.help')}</small></h3>
    <table>${rows}</table>
    <div class="${totalClass}"><span>${T('ui.room.net.floor')}</span><b>${areaUnit(net.total)}</b></div>
    ${net.withoutBalconies === null ? '' : `<div class="mt-1 flex items-center justify-between gap-3 text-[13px] text-graphite [&_b]:shrink-0 [&_b]:font-mono [&_b]:font-medium [&_b]:tabular-nums" data-testid="net-without-balconies"><span>${T('ui.room.net.without.balconies')}</span><b>${areaUnit(net.withoutBalconies)}</b></div>`}
    <div class="[font-size:11px] [margin-top:4px] muted text-xs leading-relaxed text-mute" >${T('ui.room.net.note')}</div></section>
  <section><h3>${T('ui.room.flooring.estimate')} <small>${T('ui.room.waste')}</small></h3>
    <table>${matRows}</table>
    <div class="${totalClass}"><span>${T('ui.room.flooring.total')}</span><b>${money(cost)}</b></div></section>
  <section><h3>${T('ui.room.plan.stats')}</h3>
    <div class="${statsClass}"><div><small>${T('ui.furniture')}</small><span class="${statValueClass}">${state.furniture.length}</span></div>
      <div><small>${T('ui.room.walls.removed')}</small><span class="${statValueClass}">${fmt(demLen, 1)}</span> m</div></div>
    <div class="${actionsClass}"><button class="${btnClass}" id="clearMeasure">${T('ui.room.clear.measures')} (${state.measures.length + areaMeasurements.length})</button>
      <button class="${btnClass} danger" id="clearFurn">${T('ui.clear.layout')}</button></div></section>
  ${state.measures.length ? `<section><h3>${T('ui.room.custom.dimensions')}</h3><div class="${formClass}">${state.measures.map((m, i) => `<label>${tr('ui.editor.dimension')}<input data-measure="${i}" type="number" value="${m.label ?? Math.round(Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y))}" min="1" step="10"></label>`).join('')}</div><div class="[margin-top:7px] muted text-xs leading-relaxed text-mute" >${T('ui.room.measure.note')}</div></section>` : ''}
  ${areaMeasurements.length ? `<section><h3>${T('ui.measure.area')}</h3><ul class="grid gap-1">${areaMeasurements.map((poly, i) => `<li class="flex items-center justify-between gap-2 rounded-lg bg-sheet py-0.5 pr-1 pl-2.5 text-sm"><span>${areaUnit(area(poly))}</span><button type="button" class="${btnIconClass}" data-remove-area="${i}" aria-label="${esc(tr('ui.measure.area.remove'))}">${iconMarkup('trash')}</button></li>`).join('')}</ul></section>` : ''}
  ${
    COARSE
      ? tr(`<section><h3>Touch Controls</h3><div class="kbd grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-mute">
    <kbd>1-finger drag</kbd><span>Pan on empty space</span><kbd>2 fingers</kbd><span>Pinch to zoom, drag to pan</span>
    <kbd>Library</kbd><span>Tap to place at center, or hold and drag right to a spot</span>
    <kbd>Tap item</kbd><span>Drag to move; top dot rotates, bottom-right square resizes</span>
    <kbd>Toolbar</kbd><span>Bottom bar can rotate / duplicate / delete</span>
    <kbd>Measure</kbd><span>Hold and drag a line, or tap two points</span>
    <kbd>3D walk</kbd><span>Joystick moves, drag to look, tap doors to open</span>
  </div></section>`)
      : ''
  }
  <section><h3>${T('ui.keyboard.title')}</h3><div class="kbd grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-mute">
    <kbd>${T('ui.keyboard.drag.key')}</kbd><span>${T('ui.keyboard.drag.description')}</span>
    <kbd>${T('ui.keyboard.v.key')}</kbd><span>${T('ui.keyboard.v.description')}</span>
    <kbd>${T('ui.keyboard.m.key')}</kbd><span>${T('ui.keyboard.m.description')}</span>
    <kbd>Shift+M</kbd><span>${T('ui.measure.area')}</span>
    <kbd>${T('ui.keyboard.x.key')}</kbd><span>${T('ui.keyboard.x.description')}</span>
    <kbd>${T('ui.keyboard.r.key')}</kbd><span>${T('ui.keyboard.r.description')}</span>
    <kbd>${T('ui.keyboard.arrows.key')}</kbd><span>${T('ui.keyboard.arrows.description')}</span>
    <kbd>${T('ui.keyboard.copy.key')}</kbd><span>${T('ui.keyboard.copy.description')}</span>
    <kbd>${T('ui.keyboard.delete.key')}</kbd><span>${T('ui.keyboard.delete.description')}</span>
    <kbd>${T('ui.keyboard.undo.key')}</kbd><span>${T('ui.keyboard.undo.description')}</span>
    <kbd>${T('ui.keyboard.toggle.key')}</kbd><span>${T('ui.keyboard.toggle.description')}</span>
    <kbd>${T('ui.keyboard.fit.key')}</kbd><span>${T('ui.keyboard.fit.description')}</span>
    <kbd>${T('ui.keyboard.deselect.key')}</kbd><span>${T('ui.keyboard.deselect.description')}</span>
  </div></section>`;
}
function bindOverview(): void {
  document.querySelectorAll<HTMLElement>('#panel tr[data-room]').forEach(
    (tr) =>
      (tr.onclick = () => {
        select({ kind: 'room', id: tr.dataset.room! });
        if (has3D()) sceneController!.flyToRoom(tr.dataset.room!);
      }),
  );
  $('#clearMeasure').onclick = () => {
    if (!state.measures.length && !state.areaMeasurements?.length) return;
    mutate(() => {
      state.measures = [];
      delete state.areaMeasurements;
    }, 'clear-measurements');
  };
  document.querySelectorAll<HTMLButtonElement>('#panel [data-remove-area]').forEach((button) => {
    button.onclick = () =>
      mutate(() => {
        state.areaMeasurements!.splice(Number(button.dataset.removeArea), 1);
        if (!state.areaMeasurements!.length) delete state.areaMeasurements;
      }, 'remove-area-measurement');
  });
  $('#clearFurn').onclick = clearLayout;
  document.querySelectorAll<HTMLInputElement>('#panel [data-measure]').forEach(
    (input) =>
      (input.onchange = (e) => {
        const i = +(e.target as HTMLInputElement).dataset.measure!,
          value = Math.max(1, Math.round(+(e.target as HTMLInputElement).value || 0));
        mutate(() => (state.measures[i].label = value));
      }),
  );
}

function renderFab(): void {
  const fab = $('#fab'),
    f = ui.sel?.kind === 'furn' && getF(ui.sel.id),
    r = ui.sel?.kind === 'room' && ROOMS.find((r) => r.id === (ui.sel as { id: string }).id);
  if ((!f && !r) || ui.tool === 'floorOutline' || ui.tool === 'measureArea') {
    fab.classList.remove('show');
    return;
  }
  const action = (name: string, icon: string, label: string, extra: string = ''): string =>
    `<button type="button" class="${btnIconClass} ${extra}" data-a="${name}" data-icon="${icon}" aria-label="${esc(label)}">${iconMarkup(icon)}</button>`;
  const divider = (extra: string = ''): string =>
    `<span class="sep mx-0.5 my-1.5 w-px self-stretch bg-line ${extra}"></span>`;
  const name = `<span class="name min-w-0 max-w-40 truncate px-2 text-[13px] font-medium text-ink @max-md/stage:hidden">${esc(nm(f ? f.name : state.rooms[(r as Room).id].name!))}</span>`;
  const properties = action(
    'prop',
    'sliders',
    T('ui.properties'),
    'hidden! max-[1100px]:inline-flex!',
  );
  fab.innerHTML = f
    ? `${name}${divider('@max-md/stage:hidden')}${action('rotL', 'rotate-left', `${T('ui.prop.rotate')} −90°`)}${action('rotR', 'rotate-right', `${T('ui.prop.rotate')} +90°`)}${action('dup', 'copy', T('ui.keyboard.copy.description'))}${action('del', 'trash', T('ui.keyboard.delete.description'), 'danger')}${divider()}${properties}${action('done', 'check', T('ui.guide.done'))}`
    : `${name}${divider('@max-md/stage:hidden')}${action('outline', 'floor-outline', T('ui.floor.outline'))}${properties}${action('done', 'check', T('ui.guide.done'))}`;
  fab.classList.add('show');
  fab.querySelectorAll<HTMLElement>('[data-a]').forEach(
    (b) =>
      (b.onclick = () =>
        (
          {
            rotL: () => rotateSel(-90),
            rotR: () => rotateSel(90),
            dup: duplicateSel,
            del: deleteSel,
            prop: () => drawer('panel', true),
            outline: openFloorOutline,
            done: () => {
              select(null);
              closeDrawers();
            },
          } as Record<string, () => void>
        )[b.dataset.a!]()),
  );
}

function clearLayout(): void {
  const n = state.furniture.length;
  if (!n) return toast(tr('ui.editor.there.is.no.furniture.to.clear'));
  if (
    !confirm(
      tr(
        'ui.editor.remove.all.value1.furniture.appliance.items.walls.flooring.and.measurements.are.kept.you.can.undo.this',
        { value1: n },
      ),
    )
  )
    return;
  ui.sel = null;
  mutate(() => (state.furniture = []));
  toast(tr('ui.editor.layout.cleared.undo.to.restore'));
}

function drawer(which: 'lib' | 'panel' | null, open?: boolean): void {
  setPanelOpen(which === 'lib' ? 'left' : which === 'panel' ? 'right' : null, open);
  syncPaneBtns();
}
function syncPaneBtns(): void {
  const libraryOpen = !isPanelCollapsed('left'),
    propertiesOpen = !isPanelCollapsed('right');
  for (const [selector, visible, show, hide] of [
    ['#tgLib', libraryOpen, 'ui.ribbon.title.library.show', 'ui.ribbon.title.library.hide'],
    [
      '#tgPanel',
      propertiesOpen,
      'ui.ribbon.title.properties.show',
      'ui.ribbon.title.properties.hide',
    ],
  ] as [string, boolean, string, string][]) {
    const button = $<HTMLButtonElement>(selector);
    button.classList.toggle('on', visible);
    button.title = T(visible ? hide : show);
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-expanded', String(visible));
  }
  $('#stage').classList.toggle('drawer-panel', narrow() && propertiesOpen);
}
window.addEventListener('floorplan:panels-change', syncPaneBtns);
function closeDrawers(): void {
  if (!readOnly && narrow()) drawer(null);
}

function roomPanel(r: Room): string {
  const st = state.rooms[r.id],
    a = area(r.poly),
    [x0, y0, x1, y1] = bbox(r.poly),
    inside = state.furniture.filter((f) => f.cx > x0 && f.cx < x1 && f.cy > y0 && f.cy < y1);
  const mats = Object.entries(MATS)
    .filter(([, m]) => !m.product)
    .map(
      ([k, m]) =>
        `<button class="mat ${k === st.mat ? 'on' : ''} flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-paper p-2 text-left text-xs hover:bg-sheet [&.on]:border-accent-600 [&.on]:ring-1 [&.on]:ring-accent-100 [&_i]:size-7 [&_i]:shrink-0 [&_i]:rounded-md [&_i]:border [&_i]:border-black/10 [&_small]:block [&_small]:text-mute" data-mat="${k}"><i style="background:${m.sw}"></i><span>${Object.hasOwn(m, 'pattern') ? T(`ui.materials.floor.${k}`) : nm(m.name)}</span></button>`,
    )
    .join('');
  const detected = inferRoomUse(r, state.furniture, { name: st.name }).use;
  const scope = renovationScope(state).rooms.find((room) => room.id === r.id);
  const uses = roomUses
    .map(
      (use) =>
        `<option value="${use}" ${st.use === use ? 'selected' : ''}>${T(`ui.room.use.${use}`)}</option>`,
    )
    .join('');
  return `<section><h3><span class="sr-only">${tr('ui.rooms.2')}</span>${idChip(r.id)}</h3>
    <div class="${formClass}"><label class="full col-span-full">${tr('ui.prop.name')}<input id="rName" value="${esc(nm(st.name!))}"></label>
    <label class="full col-span-full">${tr('ui.room.use')}<select id="rUse" data-enhance><option value="">${tr('ui.room.use.auto', { value1: detected ? T(`ui.room.use.${detected}`) : tr('ui.room.use.unknown') })}</option>${uses}</select></label></div>
    <div class="${statsClass}" style="margin-top:10px">
      <div><small>${tr('ui.editor.floor.area')}</small><span class="${statValueClass} text-[15px]!">${areaUnit(a)}</span></div>
      <div><small>${tr('ui.editor.perimeter')}</small><span class="${statValueClass}">${fmt(perim(r.poly), 1)}</span> m</div>
      <div><small>${tr('ui.prop.width')}</small><span class="${statValueClass}">${x1 - x0}</span> mm</div>
      <div><small>${tr('ui.prop.depth')}</small><span class="${statValueClass}">${y1 - y0}</span> mm</div></div>
    <div class="${actionsClass}"><button type="button" class="${btnClass}" id="editFloorOutline">${iconMarkup('floor-outline')} ${T('ui.floor.outline')}</button></div>
    ${roomWalls(r)}
    <div class="muted text-xs leading-relaxed text-mute" data-testid="room-scope">${scope ? tr('ui.property.wall.paint', { paint: fmt(scope.wallPaintM2, 1), tile: fmt(scope.wallTileM2, 1), skirting: fmt(scope.skirtingM, 1), height: fmt(scope.ceilingHeightMm / 1000, 2) }) : tr('ui.property.wall.area', { height: fmt(projectCeilingHeight(state.architecture, state.demolished) / 1000, 2), area: fmt((perim(r.poly) * projectCeilingHeight(state.architecture, state.demolished)) / 1000, 1) })}</div></section>
  ${flooringSection(r, st, a)}
  <section><h3>${tr('ui.editor.flooring')}</h3><div class="mats grid grid-cols-2 gap-2">${mats}</div>
    <div class="${totalClass}"><span>${tr('ui.editor.estimated.cost')}</span><b>${money(createProjectQuote({ ...state, architecture: { ...state.architecture, rooms: [r] } }).rows.find((row) => row.materialId)?.total ?? null)}</b></div></section>
  <section><h3>${tr('ui.editor.furniture.in.room')} <small>${tr('ui.editor.value1.items', { value1: inside.length })}</small></h3>
    <table>${inside.map((f) => `<tr class="click cursor-pointer hover:bg-sheet" data-fid="${esc(f.id)}"><td>${esc(nm(f.name))}</td><td class="r muted text-right text-xs leading-relaxed text-mute">${f.w}×${f.d}</td></tr>`).join('') || `<tr><td class="muted text-xs leading-relaxed text-mute">${tr('ui.editor.none')}</td></tr>`}</table>
    <div class="${actionsClass}">${r.zone ? `<button class="${btnClass} danger" id="removeZone">${tr('ui.editor.delete.this.space.and.its.preset.furniture')}</button>` : ''}<button class="${btnClass}" id="back">${tr('ui.editor.back.to.overview')}</button></div></section>`;
}
let roomWallsOpen = false;
function roomWalls(r: Room): string {
  const [facts] = roomFacts(state, { levelId: activeLevelId(state), roomId: r.id });
  if (!facts?.sides.length) return '';
  const names = (ids: string[]): string =>
    ids.map((id) => nm(state.rooms[id]?.name || id)).join(', ');
  const count = (side: RoomFact['sides'][number], kind: string): string => {
    const n = side.openings.filter((opening) => opening.kind === kind).length;
    return n
      ? `<span class="inline-flex items-center gap-0.5" title="${esc(T(`ui.room.walls.${kind}s`, { count: n }))}">${iconMarkup(kind, 12)}${n}</span>`
      : '';
  };
  const rows = facts.sides
    .map((side, index) => {
      const beyond =
        side.kind === 'shared'
          ? T('ui.room.walls.shared', { rooms: names(side.neighbours!) })
          : T(`ui.room.walls.${side.kind}`);
      return `<tr class="click cursor-pointer hover:bg-sheet focus-visible:outline-2 focus-visible:outline-accent-600" tabindex="0" data-side="${index}" data-side-ref="${esc(side.ref)}" title="${esc(T('ui.id.copy.label', { id: side.ref }))}"><td><span class="inline-block min-w-7 pe-1.5 font-mono text-ink">${esc(T(`ui.compass.${side.facing.toLowerCase()}`))}</span><span class="text-mute">${esc(beyond)}</span> <span class="inline-flex gap-1.5 align-middle text-mute">${count(side, 'window')}${count(side, 'door')}</span></td><td class="r">${fmt(side.lengthMm / 1000, 2)} m</td><td class="r">${areaUnit(side.netM2, 1)}</td></tr>`;
    })
    .join('');
  return `<details class="group my-2 rounded-lg border border-line" data-room-walls ${roomWallsOpen ? 'open' : ''}><summary class="flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 text-[12.5px] text-graphite hover:bg-sheet [&::-webkit-details-marker]:hidden"><span class="flex-1">${esc(T('ui.room.walls'))} <span class="text-mute">· ${facts.sides.length}</span></span><span class="font-mono text-[11.5px] text-ink tabular-nums">${areaUnit(facts.wallNetM2, 1)}</span><span class="transition-transform group-open:rotate-90">${iconMarkup('chevron-right', 14)}</span></summary><div class="border-t border-line px-2.5 pt-1 pb-2"><table>${rows}</table><p class="mt-1.5 text-[11px] leading-snug text-faint">${esc(T('ui.room.walls.help', { gross: fmt(facts.wallGrossM2, 1), openings: fmt(facts.openingsM2, 1) }))}</p></div></details>`;
}
function bindRoomWalls(id: string): void {
  const details = $<HTMLDetailsElement>('#panel [data-room-walls]');
  if (!details) return;
  details.ontoggle = () => (roomWallsOpen = details.open);
  const [facts] = roomFacts(state, { levelId: activeLevelId(state), roomId: id });
  const hover = (side: RoomFact['sides'][number] | null): void => {
    ui.sideHover = side ? { from: side.from, to: side.to } : null;
    renderSel();
  };
  details.querySelectorAll<HTMLElement>('tr[data-side]').forEach((row) => {
    const side = facts?.sides[+row.dataset.side!];
    row.onmouseenter = row.onfocus = () => hover(side);
    row.onmouseleave = row.onblur = () => hover(null);
    row.onclick = () => copyId(row.dataset.sideRef!);
    row.onkeydown = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      copyId(row.dataset.sideRef!);
    };
  });
}
function bindRoomPanel(): void {
  const id = (ui.sel as { id: string }).id;
  bindRoomWalls(id);
  $('#editFloorOutline').onclick = openFloorOutline;
  $('#rName').onchange = (e) =>
    mutate(
      () =>
        (state.rooms[id].name =
          (e.target as HTMLInputElement).value.trim() || state.rooms[id].name),
    );
  $('#rUse').onchange = (e) =>
    mutate(() => {
      if (roomUses.includes((e.target as HTMLSelectElement).value as RoomUse))
        state.rooms[id].use = (e.target as HTMLSelectElement).value as RoomUse;
      else delete state.rooms[id].use;
    });
  document
    .querySelectorAll<HTMLElement>('#panel [data-mat]')
    .forEach((b) => (b.onclick = () => mutate(() => (state.rooms[id].mat = b.dataset.mat))));
  bindFlooring(id);
  document
    .querySelectorAll<HTMLElement>('#panel tr[data-fid]')
    .forEach((tr) => (tr.onclick = () => select({ kind: 'furn', id: tr.dataset.fid! })));
  $('#back').onclick = () => select(null);
  if ($('#removeZone')) $('#removeZone').onclick = deleteSel;
}
let flooringQuery = '',
  flooringCategory = '';
function flooringList(): string {
  const found = searchFlooring({
    query: flooringQuery,
    category: flooringCategory || undefined,
    limit: 12,
  });
  if (!found.length)
    return `<p class="px-1 py-2 text-xs text-mute">${esc(T('ui.flooring.none'))}</p>`;
  return found
    .map(
      (product) =>
        `<button type="button" class="${btnRowClass} h-auto! py-1.5!" data-flooring="${esc(product.id)}"><i class="size-7 shrink-0 rounded-md border border-black/10" style="background:${product.tone}"></i><span class="min-w-0 flex-1 text-left"><span class="block truncate text-[12.5px] text-ink">${esc(product.brand)} · ${esc(product.decor)}</span><span class="block truncate font-mono text-[10.5px] text-mute">${esc(product.series)} · ${product.plank.length}×${product.plank.width}×${product.plank.thickness}</span></span></button>`,
    )
    .join('');
}
function flooringSection(room: Room, settings: RoomSettings, area: number): string {
  const product = flooringProduct(settings.mat!),
    layout = normalLayout(settings.layout);
  const chosen = product
    ? `<div class="mb-2 grid gap-1 rounded-lg border border-line bg-sheet p-3 text-xs leading-relaxed text-mute" data-flooring-current="${esc(product.id)}">
      <div class="flex items-center gap-2"><i class="size-7 shrink-0 rounded-md border border-black/10" style="background:${product.tone}"></i><b class="min-w-0 flex-1 font-medium text-ink">${esc(product.brand)} · ${esc(product.series)}<span class="block font-normal text-graphite">${esc(product.decor)}${product.code !== product.decor ? ` · <span class="font-mono">${esc(product.code)}</span>` : ''}</span></b></div>
      <p class="font-mono tabular-nums">${product.plank.length} × ${product.plank.width} × ${product.plank.thickness} mm${product.wear ? ` · ${esc(product.wear)}` : ''}</p>
      <p>${esc(T('ui.flooring.pack', { area: fmt(product.packM2, 3), pieces: product.piecesPerPack }))}</p>
      <p class="text-graphite" data-flooring-packs>${esc(T('ui.flooring.packs', { packs: Math.ceil((area * (1 + flooringWaste(layout))) / product.packM2), waste: Math.round(flooringWaste(layout) * 100) }))}</p>
      <div class="${formClass} mt-1"><label>${esc(T('ui.flooring.pattern'))}<select id="flooringPattern">${layoutPatterns.map((pattern) => `<option value="${pattern}" ${pattern === layout.pattern ? 'selected' : ''}>${esc(T(`ui.flooring.pattern.${pattern}`))}</option>`).join('')}</select></label><label>${esc(T('ui.flooring.angle'))}<input id="flooringAngle" type="number" min="0" max="179" step="15" value="${layout.angle}"></label></div>
      <a class="text-accent-700 underline" href="${esc(product.url)}" target="_blank" rel="noopener noreferrer">${esc(T('ui.flooring.source'))} · ${esc(new URL(product.url).hostname.replace(/^www\./, ''))}</a>
      <p class="text-[11px] text-faint">${esc(T('ui.flooring.tone'))}</p></div>`
    : '';
  return `<section data-flooring-section><h3>${esc(T('ui.flooring.products'))}</h3>${chosen}
    <div class="mb-1.5 flex gap-1.5"><input id="flooringSearch" type="search" class="${inputClass} min-w-0 flex-1" placeholder="${esc(T('ui.flooring.search'))}" value="${esc(flooringQuery)}"><select id="flooringCategory" class="${inputClass} w-auto!"><option value="">${esc(T('ui.flooring.all'))}</option>${['laminate', 'vinyl'].map((category) => `<option value="${category}" ${category === flooringCategory ? 'selected' : ''}>${esc(T(`ui.flooring.category.${category}`))}</option>`).join('')}</select></div>
    <div class="grid max-h-64 gap-0.5 overflow-y-auto" data-flooring-list>${flooringList()}</div></section>`;
}
function bindFlooring(id: string): void {
  const room = ROOMS.find((value) => value.id === id);
  const choose = (button: HTMLElement) =>
    (button.onclick = () =>
      mutate(() => {
        const settings = state.rooms[id];
        settings.mat = button.dataset.flooring;
        if (!settings.layout) {
          const [x0, y0, x1, y1] = bbox(room!.poly);
          settings.layout = { pattern: 'straight', angle: y1 - y0 > x1 - x0 ? 90 : 0 };
        }
      }));
  const list = $('#panel [data-flooring-list]');
  const refresh = () => {
    list.innerHTML = flooringList();
    list.querySelectorAll<HTMLElement>('[data-flooring]').forEach(choose);
  };
  list?.querySelectorAll<HTMLElement>('[data-flooring]').forEach(choose);
  const search = $<HTMLInputElement>('#flooringSearch');
  if (search)
    search.oninput = (event) => {
      flooringQuery = (event.target as HTMLInputElement).value;
      refresh();
    };
  const category = $<HTMLSelectElement>('#flooringCategory');
  if (category)
    category.onchange = (event) => {
      flooringCategory = (event.target as HTMLSelectElement).value;
      refresh();
    };
  const layout = () => normalLayout(state.rooms[id].layout);
  const pattern = $<HTMLSelectElement>('#flooringPattern');
  if (pattern)
    pattern.onchange = (event) =>
      mutate(
        () =>
          (state.rooms[id].layout = {
            ...layout(),
            pattern: (event.target as HTMLSelectElement).value,
          }),
      );
  const angle = $<HTMLInputElement>('#flooringAngle');
  if (angle)
    angle.onchange = (event) => {
      const value = Math.round(Number((event.target as HTMLInputElement).value));
      if (Number.isFinite(value))
        mutate(() => (state.rooms[id].layout = normalLayout({ ...layout(), angle: value })));
    };
}

type ProductVariant = CatalogItem & { product: NonNullable<CatalogItem['product']> };

const checkField = (attributes: string, checked: boolean, label: string): string =>
  `<label class="col-span-full cursor-pointer flex-row! items-center! gap-2! rounded-lg border border-line p-2 text-graphite!"><span class="${checkWrapperClass}"><input type="checkbox" class="${checkInputClass}" ${attributes} ${checked ? 'checked' : ''}><span class="${checkMarkClass}" aria-hidden="true">${iconMarkup('check', 12)}</span></span>${label}</label>`;

const doorGlassLabels = {
  glassWidth: 'ui.property.glass.width',
  glassHeight: 'ui.property.glass.height',
  glassSill: 'ui.property.glass.sill',
} as const;
function doorGlassInputs(d: LegacyDoor): string {
  const shown = doorGlassSize(d.len, doorTop(d, Infinity), d);
  return doorGlassKeys
    .map((key) => {
      const [min, max] = doorGlassLimits[key];
      return `<label>${tr(doorGlassLabels[key])} (mm)<input type="number" data-door-glass-field="${key}" value="${shown[key]}" min="${min}" max="${max}" step="10"></label>`;
    })
    .join('');
}
function doorPanel(index: number): string {
  const d = DOORS[index];
  if (!d) return '';
  const [x0, y0, x1, y1] = d.rect;
  return `<section><h3>${tr('ui.editor.existing.door')}</h3><div class="${formClass}">
    <label class="full col-span-full">${tr('ui.prop.name')}<input id="dName" value="${esc(d.name)}"></label>
    <label>${tr('ui.editor.center.x')} (mm)<input id="dX" type="number" step="10" value="${(x0 + x1) / 2}"></label>
    <label>${tr('ui.editor.center.y')} (mm)<input id="dY" type="number" step="10" value="${(y0 + y1) / 2}"></label>
    <label>${tr('ui.editor.door.width')} (mm)<input id="dLen" type="number" min="500" max="2500" step="10" value="${d.len}"></label>
    <label>${tr('ui.editor.door.height')} (mm)<input id="dHeight" type="number" min="1000" max="10000" step="10" value="${d.height || defaultDoorHeight}"></label>
    ${checkField('id="dClosed"', doorSwing(d).startsClosed, tr('ui.property.starts.closed'))}
    ${checkField('id="dGlazed"', d.glazed === true, tr('ui.property.glazed'))}
    ${d.glazed ? doorGlassInputs(d) : ''}
  </div><div class="[margin-top:8px] muted text-xs leading-relaxed text-mute" >${tr('ui.editor.edit.position.name.and.width.2d.and.3d.update.together')}</div>
  <div class="${actionsClass}"><button class="${btnClass} danger" id="dDel">${tr('ui.editor.delete.door')}</button><button class="${btnClass}" id="back">${tr('ui.back')}</button></div></section>`;
}
function bindDoorPanel(index: number): void {
  const update = () =>
    mutate(() => {
      const d = DOORS[index];
      if (!d) return;
      const cx = Number($<HTMLInputElement>('#dX').value),
        cy = Number($<HTMLInputElement>('#dY').value);
      const L = Math.max(500, Math.min(2500, Number($<HTMLInputElement>('#dLen').value) || d.len));
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
      const oldLen = d.len,
        oldCx = (d.rect[0] + d.rect[2]) / 2,
        oldCy = (d.rect[1] + d.rect[3]) / 2;
      const dx = cx - oldCx,
        dy = cy - oldCy;
      const oldRect = d.rect;
      const horizontal = oldRect[2] - oldRect[0] >= oldRect[3] - oldRect[1];
      const thick = horizontal ? oldRect[3] - oldRect[1] : oldRect[2] - oldRect[0];
      d.rect = horizontal
        ? [cx - L / 2, cy - thick / 2, cx + L / 2, cy + thick / 2]
        : [cx - thick / 2, cy - L / 2, cx + thick / 2, cy + L / 2];
      const hingeRelativeX = d.h[0] - oldCx,
        hingeRelativeY = d.h[1] - oldCy;
      d.h = [
        cx + (horizontal ? (Math.sign(hingeRelativeX || -1) * L) / 2 : hingeRelativeX),
        cy + (horizontal ? hingeRelativeY : (Math.sign(hingeRelativeY || -1) * L) / 2),
      ];
      d.name = $<HTMLInputElement>('#dName').value.trim() || d.name;
      d.len = L;
      const height = Number($<HTMLInputElement>('#dHeight').value) || defaultDoorHeight;
      if (height === defaultDoorHeight) delete d.height;
      else d.height = Math.max(1000, Math.min(10000, height));
      const startsClosed = $<HTMLInputElement>('#dClosed').checked;
      delete d.startsClosed;
      if (startsClosed !== doorSwing(d).startsClosed) d.startsClosed = startsClosed;
      if ($<HTMLInputElement>('#dGlazed').checked) d.glazed = true;
      else delete d.glazed;
      state.archVersion = (state.archVersion || 0) + 1;
    });
  ['dName', 'dX', 'dY', 'dLen', 'dHeight', 'dClosed', 'dGlazed'].forEach(
    (id) => ($('#' + id).onchange = update),
  );
  document.querySelectorAll<HTMLInputElement>('[data-door-glass-field]').forEach((input) => {
    const key = input.dataset.doorGlassField as (typeof doorGlassKeys)[number],
      [min, max] = doorGlassLimits[key];
    input.onchange = () =>
      mutate(() => {
        const d = DOORS[index],
          value = input.value ? Math.round(Number(input.value)) : doorGlassDefaults[key];
        if (!d) return;
        if (value === doorGlassDefaults[key]) delete d[key];
        else d[key] = Math.max(min, Math.min(max, value));
        state.archVersion = (state.archVersion || 0) + 1;
      });
  });
  $('#dDel').onclick = () => {
    if (!confirm(tr('ui.editor.delete.door.10saegs'))) return;
    mutate(() => {
      DOORS.splice(index, 1);
      state.archVersion = (state.archVersion || 0) + 1;
    });
    select(null);
  };
  $('#back').onclick = () => select(null);
}

function windowPanel(index: number): string {
  const r = WINS[index];
  if (!r) return '';
  const horizontal = r[2] - r[0] >= r[3] - r[1];
  return `<section><h3>${tr('ui.editor.existing.window')}</h3><div class="${formClass}">
    <label>${tr('ui.editor.center.x')} (mm)<input id="winX" type="number" step="10" value="${(r[0] + r[2]) / 2}"></label>
    <label>${tr('ui.editor.center.y')} (mm)<input id="winY" type="number" step="10" value="${(r[1] + r[3]) / 2}"></label>
    <label>${tr('ui.editor.window.width')} (mm)<input id="winL" type="number" min="200" step="10" value="${horizontal ? r[2] - r[0] : r[3] - r[1]}"></label>
    <label>${tr('ui.wall.thickness')} (mm)<input id="winT" type="number" min="50" step="10" value="${horizontal ? r[3] - r[1] : r[2] - r[0]}"></label>
  </div><div class="${actionsClass}"><button class="${btnClass} danger" id="winDel">${tr('ui.editor.delete.window')}</button><button class="${btnClass}" id="back">${tr('ui.back')}</button></div></section>`;
}
function bindWindowPanel(index: number): void {
  const update = () =>
    mutate(() => {
      const r = WINS[index];
      if (!r) return;
      const horizontal = r[2] - r[0] >= r[3] - r[1];
      const x = Number($<HTMLInputElement>('#winX').value),
        y = Number($<HTMLInputElement>('#winY').value);
      const L = Math.max(200, Number($<HTMLInputElement>('#winL').value) || 200),
        T = Math.max(50, Number($<HTMLInputElement>('#winT').value) || 50);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      WINS[index] = horizontal
        ? [x - L / 2, y - T / 2, x + L / 2, y + T / 2]
        : [x - T / 2, y - L / 2, x + T / 2, y + L / 2];
      state.archVersion = (state.archVersion || 0) + 1;
    });
  ['winX', 'winY', 'winL', 'winT'].forEach((id) => ($('#' + id).onchange = update));
  $('#winDel').onclick = () => {
    if (!confirm(tr('ui.editor.delete.window.14oqo6y'))) return;
    mutate(() => {
      WINS.splice(index, 1);
      state.archVersion = (state.archVersion || 0) + 1;
    });
    select(null);
  };
  $('#back').onclick = () => select(null);
}

function moveConnectedAngledEndpoints(
  oldPoint: Point,
  newPoint: Point,
  excludedIndex: number = -1,
): void {
  const tol = 0.01;
  ANGLED_WALLS.forEach((w, i) => {
    if (i === excludedIndex) return;
    for (const key of ['start', 'end'] as const) {
      if (Math.hypot(w[key].x - oldPoint.x, w[key].y - oldPoint.y) < tol) w[key] = { ...newPoint };
    }
  });
}
function angledWallPanel(index: number): string {
  const w = ANGLED_WALLS[index];
  if (!w) return '';
  return `<section><h3><span class="sr-only">${T('ui.wall.angled.properties')}</span>${idChip(w.id)}</h3><div class="${formClass}">
    <label>${T('ui.wall.start.x')}<input id="ax0" type="number" value="${Math.round(w.start.x)}"></label>
    <label>${T('ui.wall.start.y')}<input id="ay0" type="number" value="${Math.round(w.start.y)}"></label>
    <label>${T('ui.wall.end.x')}<input id="ax1" type="number" value="${Math.round(w.end.x)}"></label>
    <label>${T('ui.wall.end.y')}<input id="ay1" type="number" value="${Math.round(w.end.y)}"></label>
    <label>${T('ui.wall.thickness')} (mm)<input id="at" type="number" value="${w.thickness}" min="50"></label>
    <label>${T('ui.wall.height')} (mm)<input id="ah" type="number" value="${w.height}" min="100"></label>
    <label>${T('ui.wall.length')} (mm)<input value="${Math.round(segmentLength(w.start, w.end))}" disabled></label>
  </div><div class="${actionsClass}"><button class="${btnClass} danger" id="aDel">${T('ui.wall.delete')}</button><button class="${btnClass}" id="back">${T('ui.back')}</button></div></section>`;
}
function bindAngledWallPanel(index: number): void {
  const edit = () => {
    const w = ANGLED_WALLS[index];
    const a = { x: +$<HTMLInputElement>('#ax0').value, y: +$<HTMLInputElement>('#ay0').value },
      b = { x: +$<HTMLInputElement>('#ax1').value, y: +$<HTMLInputElement>('#ay1').value };
    if (![a.x, a.y, b.x, b.y].every(Number.isFinite) || segmentLength(a, b) < 100)
      return toast(tr('ui.editor.wall.length.cannot.be.less.than.100.mm'));
    mutate(() => {
      const services = captureWallServices(state);
      moveConnectedAngledEndpoints(w.start, a, index);
      moveConnectedAngledEndpoints(w.end, b, index);
      w.start = a;
      w.end = b;
      w.thickness = Math.max(50, +$<HTMLInputElement>('#at').value || 180);
      w.height = Math.max(100, +$<HTMLInputElement>('#ah').value || 2800);
      carryWallServices(services, liveWalls());
      state.archVersion = (state.archVersion || 0) + 1;
    });
  };
  ['ax0', 'ay0', 'ax1', 'ay1', 'at', 'ah'].forEach((id) => ($('#' + id).onchange = edit));
  $('#aDel').onclick = () => {
    if (confirm(T('ui.wall.confirm.remove'))) {
      mutate(() => ANGLED_WALLS.splice(index, 1));
      select(null);
    }
  };
  $('#back').onclick = () => select(null);
}
function wallPanel(index: number): string {
  const w = WALLS[index];
  if (!w) return '';
  const [x0, y0, x1, y1, k] = w,
    thickness = Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return `<section><h3><span class="sr-only">${T('ui.wall.properties')}</span>${idChip(wallSegmentOf(w)?.id)}</h3><div class="${formClass}">
    <label>${T('ui.wall.start.x')}<input id="wx0" type="number" value="${x0}" step="10"></label><label>${T('ui.wall.start.y')}<input id="wy0" type="number" value="${y0}" step="10"></label>
    <label>${T('ui.wall.end.x')}<input id="wx1" type="number" value="${x1}" step="10"></label><label>${T('ui.wall.end.y')}<input id="wy1" type="number" value="${y1}" step="10"></label>
    <label>${T('ui.wall.thickness')} (mm)<input id="wThick" type="number" value="${thickness}" min="50" step="10"></label><label class="full col-span-full">${T('ui.wall.type')}<select id="wType" data-enhance><option value="n">${T('ui.wall.type.partition')}</option><option value="b">${T('ui.wall.type.bearing')}</option><option value="e">${T('ui.wall.type.exterior')}</option><option value="low">${T('ui.wall.type.low')}</option><option value="railing">${T('ui.wall.type.railing')}</option></select></label>
  </div><div class="${actionsClass}"><button class="${btnClass} danger" id="wDel">${T('ui.wall.remove')}</button><button class="${btnClass}" id="back">${T('ui.back')}</button></div></section>`;
}
function bindWallPanel(index: number): void {
  $<HTMLSelectElement>('#wType').value = WALLS[index][4]!;
  const edit = () =>
    mutate(() => {
      const w = WALLS[index],
        before = structuredClone(w),
        services = captureWallServices(state);
      ['wx0', 'wy0', 'wx1', 'wy1'].forEach((id, i) => {
        const v = +$<HTMLInputElement>('#' + id).value;
        if (Number.isFinite(v)) w[i] = v;
      });
      const thick = Math.max(50, +$<HTMLInputElement>('#wThick').value || 0),
        horiz = Math.abs(w[2] - w[0]) >= Math.abs(w[3] - w[1]);
      if (horiz) w[3] = w[1] + Math.sign(w[3] - w[1] || 1) * thick;
      else w[2] = w[0] + Math.sign(w[2] - w[0] || 1) * thick;
      w[4] = $<HTMLSelectElement>('#wType').value as LegacyWallKind;
      updateRoomsForMovedWall(before, w);
      keepWallIdentity(before, index);
      carryWallServices(services, liveWalls());
      state.archVersion = (state.archVersion || 0) + 1;
    });
  ['#wx0', '#wy0', '#wx1', '#wy1', '#wThick', '#wType'].forEach((id) => ($(id).onchange = edit));
  $('#wDel').onclick = () => {
    if (confirm(T('ui.wall.confirm.remove'))) {
      mutate(() => {
        mergeRoomsAcrossWall(WALLS[index]);
        WALLS.splice(index, 1);
        state.archVersion = (state.archVersion || 0) + 1;
      });
      select(null);
    }
  };
  $('#back').onclick = () => select(null);
}

function furnPanel(f: Furniture): string {
  const variant = catalog.find(
    (item) =>
      item.id === f.catalogItemId && item.type === f.type && item.version === f.catalogVersion,
  );
  return `<section><h3><span class="sr-only">${T('ui.furniture.properties')}</span>${idChip(f.id)}</h3>
    <div class="${formClass}">
      <label class="full col-span-full">${T('ui.prop.name')}<input id="fName" value="${esc(nm(f.name))}"></label>
      <label>${T('ui.prop.width')} (mm)<input type="number" id="fW" value="${f.w}" min="50" step="10"></label>
      <label>${T('ui.prop.depth')} (mm)<input type="number" id="fD" value="${f.d}" min="50" step="10"></label>
      <label>${T('ui.prop.center')} X (mm)<input type="number" id="fX" value="${Math.round(f.cx)}" step="10"></label>
      <label>${T('ui.prop.center')} Y (mm)<input type="number" id="fY" value="${Math.round(f.cy)}" step="10"></label>
      <label>${T('ui.prop.rotation')} (°)<input type="number" id="fR" value="${f.rot}" step="15"></label>
      <label>${T('ui.furniture.color')}<input type="color" id="fC" value="${f.color}"></label>
      ${extraFurnFields(f)}
    </div>
    <div class="[margin-top:8px] muted text-xs leading-relaxed text-mute" >${T('ui.prop.footprint')} ${areaUnit((f.w * f.d) / 1e6)}</div>
    ${openingClearanceDetails(f)}
    ${serviceStackFields(f)}
    ${variant?.product ? productNote(f, variant as ProductVariant) : variant ? `<p class="mt-2 text-xs leading-relaxed text-mute">${T('ui.catalog.generic.dimensions')}</p>` : ''}
    ${variant?.sourceUrl ? `<a class="text-xs text-accent-700 underline" href="${esc(variant.sourceUrl)}" target="_blank" rel="noopener noreferrer">${T('ui.catalog.source')} · Poly Haven · CC0</a>` : ''}
    <div class="${actionsClass}">
      <button class="${btnClass}" id="aRot">${T('ui.prop.rotate.90')}</button><button class="${btnClass}" id="aDup">${T('ui.keyboard.copy.description')}</button>${f.type.startsWith('window') || f.type.startsWith('door') ? `<button class="${btnClass} primary" id="embedWin">${T('ui.prop.embed.wall')}</button>` : ''}
      <button class="${btnClass}" id="aTop">${T('ui.prop.bring.to.front')}</button><button class="${btnClass}" id="aBot">${T('ui.prop.send.to.back')}</button>
      <button class="${btnClass} danger" id="aDel">${T('ui.keyboard.delete.description')}</button><button class="${btnClass}" id="back">${T('ui.back')}</button>
    </div></section>
  <section class="[font-size:12px] muted text-xs leading-relaxed text-mute" >${T('ui.prop.furniture.hint')}</section>`;
}
function openingClearanceDetails(item: Furniture): string {
  if (!hasOpeningClearance(item)) return '';
  const { mode, status, blockers, frontMm, missing } = openingClearance(state, item);
  if (missing === 'hinge') return '';
  const first = blockers[0];
  const detail = first
    ? T(mode === 'swing' ? 'ui.clearance.swing.blocker' : 'ui.clearance.blocker', {
        item: nm(item.name),
        blocker: first.name ? nm(first.name) : `${T('ui.notes.target.wall')} · @${first.id}`,
        required: frontMm as number,
        available: first.distanceMm,
      })
    : T(
        status === 'clear'
          ? mode === 'swing'
            ? 'ui.clearance.swing.clear'
            : 'ui.clearance.clear'
          : { side: 'ui.sash.choose.side', width: 'ui.sash.measure' }[missing as string] ||
              'ui.clearance.measure',
      );
  return `<p data-clearance-status="${status}" class="mt-2 text-xs leading-relaxed ${first ? 'text-accent-700' : 'text-mute'}">${esc(detail)}</p>`;
}
function serviceStackFields(f: Furniture): string {
  const stack = serviceStacks.get(f.id);
  if (!stack) return '';
  return `<div class="mt-3 grid gap-1 rounded-lg border border-line bg-sheet p-2 text-xs" data-service-stack-list>
    <p class="px-1 text-mute">${esc(T('ui.property.mounting.height'))}</p>
    ${stack.map((point: Furniture) => `<button type="button" class="flex items-center justify-between gap-2 rounded-md p-1.5 text-start text-graphite hover:bg-paper aria-pressed:bg-paper aria-pressed:text-accent-700" data-service-stack-pick="${esc(point.id)}" aria-pressed="${point.id === f.id}"><span class="min-w-0 truncate">${esc(nm(point.name) || T(serviceGroup(point).labelKey!))}</span><span class="shrink-0 font-mono">+${centreHeight(point)} mm</span></button>`).join('')}
  </div>`;
}
function productNote(f: Furniture, variant: ProductVariant): string {
  const { product } = variant,
    matches = f.w === variant.w && f.d === variant.d && (!variant.h || f.h === variant.h);
  return `<div class="mt-3 grid gap-1 rounded-lg border border-line bg-sheet p-3 text-xs leading-relaxed text-mute">
      <div class="flex items-baseline justify-between gap-2"><b class="font-medium text-ink">${esc(product.brand)} · ${esc(product.series)}</b><span class="font-mono tabular-nums">${esc(product.articleNumber)}</span></div>
      <p>${esc(product.variant)}</p>
      <p class="${matches ? '' : 'text-red-700'}">${T(matches ? 'ui.catalog.product.matches' : 'ui.catalog.product.custom')}</p>
      <a class="text-accent-700 underline" href="${esc(product.sourceUrl)}" target="_blank" rel="noopener noreferrer">${T('ui.catalog.product.page')} · ${esc(new URL(product.sourceUrl!).hostname.replace(/^www\./, ''))}</a>
      <p class="text-[11px] text-faint">${T('ui.catalog.product.disclaimer', { brand: product.brand! })}</p>
    </div>`;
}
function levelName(level: import('../architecture/core/levels.ts').LevelRow): string {
  return level.name || T('ui.levels.default', { n: level.index + 1 });
}
function stairLevelOptions(): { value: string; label: string }[] {
  const stack = levelStack(state),
    index = stack.findIndex((level) => level.active);
  return stack.slice(index + 1).map((level) => ({ value: level.id, label: levelName(level) }));
}
function extraFurnFields(f: Furniture): string {
  return furniturePropertyFields(f, {
    ceilingHeight: projectCeilingHeight(state.architecture, state.demolished),
    levels: stairLevelOptions(),
  })
    .filter((field) => !field.hidden)
    .map((field) => {
      const label = esc(T(field.label));
      if (field.type === 'boolean')
        return checkField(`data-furniture-property="${field.key}"`, field.value, label);
      if (field.type === 'color')
        return `<label>${label}<input type="color" data-furniture-property="${field.key}" value="${esc(field.value)}"></label>`;
      if (field.type === 'action')
        return `<button type="button" class="${btnOutlineClass} col-span-full" data-furniture-property="${field.key}">${label}</button>`;
      if (field.type === 'readout')
        return `<div class="col-span-full grid gap-1 rounded-lg border border-line bg-sheet p-2 text-xs text-graphite" data-stair-readout="${field.key}" data-tone="${field.tone || ''}"><div class="flex items-baseline justify-between gap-2"><span>${label}</span><b class="font-mono font-medium tabular-nums ${field.tone && field.tone !== 'ok' ? 'text-accent-700' : field.tone === 'ok' ? 'text-sage-700' : 'text-ink'}">${esc(field.value)}</b></div>${field.note ? `<p class="leading-snug text-mute">${esc(T(field.note))}</p><p class="text-[11px] leading-snug text-faint">${esc(T('ui.property.stairs.guidance'))}</p>` : ''}</div>`;
      if (field.type === 'select')
        return `<label>${label}<select data-furniture-property="${field.key}"${field.enhance ? ` data-enhance aria-label="${label}"` : ''}>${field.options.map((option) => `<option value="${esc(option.value)}" ${option.value === field.value ? 'selected' : ''}>${esc(T(option.label))}</option>`).join('')}</select></label>`;
      return `<label>${label}${['sections', 'count', 'gangs', 'steps'].includes(field.key) ? '' : ' (mm)'}<input type="number" data-furniture-property="${field.key}" value="${field.value}" min="${field.min}" max="${field.max}" step="${field.step}"></label>`;
    })
    .join('')
    .concat(serviceWallFields(state, f, T), systemFieldMarkup(state, f, T));
}
function bindFurnPanel(f: Furniture): void {
  document.querySelectorAll<HTMLElement>('[data-service-stack-pick]').forEach((button) => {
    button.onclick = () => selectFurniture(button.dataset.serviceStackPick!);
  });
  const upd = (fn: (g: Furniture) => unknown) =>
    mutate(() => {
      const g = getF(f.id);
      if (g) fn(g);
    });
  const num = (id: string, fn: (g: Furniture, v: number) => unknown) =>
    ($(id).onchange = (e: Event) => {
      const v = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(v)) upd((g) => fn(g, v));
    });
  for (const field of furniturePropertyFields(f, {
    ceilingHeight: projectCeilingHeight(state.architecture, state.demolished),
    levels: stairLevelOptions(),
  })) {
    const input = document.querySelector<HTMLElement>(`[data-furniture-property="${field.key}"]`);
    if (!input) continue;
    if (field.key === 'toLevel') {
      input.onchange = (event: Event) =>
        upd((g) => {
          if ((event.target as HTMLSelectElement).value)
            g.toLevel = (event.target as HTMLSelectElement).value;
          else delete g.toLevel;
        });
      continue;
    }
    if (field.type === 'action') {
      input.onclick = () =>
        upd((g) =>
          applyFurnitureProperties(
            g,
            { [field.key]: true },
            { ceilingHeight: projectCeilingHeight(state.architecture, state.demolished) },
          ),
        );
      continue;
    }
    input.onchange = (event: Event) => {
      let value: string | number | boolean =
        (event.target as HTMLInputElement).type === 'checkbox'
          ? (event.target as HTMLInputElement).checked
          : (event.target as HTMLInputElement).value;
      if (field.type === 'number') {
        value = Number(value);
        if (!Number.isFinite(value)) return;
        value = Math.max(field.min, Math.min(field.max, Math.round(value)));
      }
      upd((g) =>
        applyFurnitureProperties(
          g,
          { [field.key]: value },
          { ceilingHeight: projectCeilingHeight(state.architecture, state.demolished) },
        ),
      );
    };
  }
  document
    .querySelectorAll<HTMLInputElement>('[data-service-wall="left"],[data-service-wall="right"]')
    .forEach(
      (input) =>
        (input.onchange = (event: Event) => {
          let problem: string | null = null;
          upd((g) => {
            problem = moveServiceAlongWall(
              state,
              g,
              input.dataset.serviceWall as 'left' | 'right',
              Math.round(Number((event.target as HTMLInputElement).value)),
              T,
            );
          });
          if (problem) {
            toast(problem);
            renderPanel();
          }
        }),
    );
  bindSystemField(f, {
    project: () => state,
    translate: T,
    mutate,
    getF,
    refresh: renderPanel,
  });
  $('#fName').onchange = (e) =>
    upd((g) => (g.name = (e.target as HTMLInputElement).value.trim() || g.name));
  const resizeBy = (key: 'w' | 'd') => (g: Furniture, v: number) =>
    isStair(g)
      ? applyFurnitureProperties(
          g,
          { [key]: Math.max(50, Math.round(v)) },
          { ceilingHeight: projectCeilingHeight(state.architecture, state.demolished) },
        )
      : (g[key] = Math.max(50, Math.round(v)));
  num('#fW', resizeBy('w'));
  num('#fD', resizeBy('d'));
  num('#fX', (g, v) => (g.cx = v));
  num('#fY', (g, v) => (g.cy = v));
  num('#fR', (g, v) => (g.rot = norm(v)));
  $('#fC').onchange = (e) => upd((g) => (g.color = (e.target as HTMLInputElement).value));
  $('#aRot').onclick = () => rotateSel(90);
  $('#aDup').onclick = duplicateSel;
  $('#aDel').onclick = deleteSel;
  $('#aTop').onclick = () =>
    mutate(() => {
      const i = state.furniture.findIndex((g) => g.id === f.id);
      if (i >= 0 && i < state.furniture.length - 1)
        state.furniture.push(state.furniture.splice(i, 1)[0]);
    });
  $('#aBot').onclick = () =>
    mutate(() => {
      const i = state.furniture.findIndex((g) => g.id === f.id);
      if (i > 0) state.furniture.unshift(state.furniture.splice(i, 1)[0]);
    });
  if (isOpening(f))
    $('#embedWin').onclick = () =>
      mutate(() => {
        const g = getF(f.id)!;
        const position = placeOpening(g, wallCentreLines(WALLS, ANGLED_WALLS, state.demolished));
        if (!position) {
          toast(tr('ui.editor.no.wall.section.found.to.fit.this.opening'));
          return;
        }
        Object.assign(g, { cx: position.cx, cy: position.cy, rot: position.rot });
        if (!['windowbay', 'windowproject'].includes(g.type)) g.d = Math.max(50, position.depth);
      });
  $('#back').onclick = () => select(null);
}

const ROOM_TOL = 2;
const rectRoom = (r: Room): boolean =>
  r?.poly?.length === 4 &&
  (() => {
    const [x0, y0, x1, y1] = bbox(r.poly);
    return Math.abs(area(r.poly) - ((x1 - x0) * (y1 - y0)) / 1e6) < 0.001;
  })();
const near = (a: number, b: number): boolean => Math.abs(a - b) <= ROOM_TOL;
const setRoomRect = (r: Room, x0: number, y0: number, x1: number, y1: number): void => {
  r.poly = R(x0, y0, x1, y1);
  r.at = [(x0 + x1) / 2, (y0 + y1) / 2];
};
function takenIds(): Set<string> {
  return new Set([
    ...(stateReady ? usedIds(state) : []),
    ...ROOMS.map((r) => r.id),
    ...WALL_SEGMENTS.map((w) => w.id),
    ...ANGLED_WALLS.map((w) => w.id),
  ]);
}
function freshId(kind: string, used: Set<string> = takenIds()): string {
  const id = readableId(kind, used);
  used.add(id);
  return id;
}
function nextRoomId(): string {
  return freshId('room');
}
function splitRoomsByWall(w: LegacyWall): void {
  const [wx0, wy0, wx1, wy1] = w,
    vertical = Math.abs(wx1 - wx0) <= Math.abs(wy1 - wy0);
  const a = vertical ? Math.min(wx0, wx1) : Math.min(wy0, wy1),
    b = vertical ? Math.max(wx0, wx1) : Math.max(wy0, wy1);
  const span0 = vertical ? Math.min(wy0, wy1) : Math.min(wx0, wx1),
    span1 = vertical ? Math.max(wy0, wy1) : Math.max(wx0, wx1);
  for (const r of [...ROOMS]) {
    if (!rectRoom(r)) continue;
    const [x0, y0, x1, y1] = bbox(r.poly);
    const crosses = vertical
      ? a > x0 + ROOM_TOL && b < x1 - ROOM_TOL && span0 <= y0 + ROOM_TOL && span1 >= y1 - ROOM_TOL
      : a > y0 + ROOM_TOL && b < y1 - ROOM_TOL && span0 <= x0 + ROOM_TOL && span1 >= x1 - ROOM_TOL;
    if (!crosses) continue;
    const copyId = nextRoomId(),
      copy = structuredClone(r),
      original = state.rooms[r.id] || { name: r.name, mat: r.mat };
    copy.id = copyId;
    copy.name = `${original.name} 2`;
    if (vertical) {
      setRoomRect(r, x0, y0, a, y1);
      setRoomRect(copy, b, y0, x1, y1);
    } else {
      setRoomRect(r, x0, y0, x1, a);
      setRoomRect(copy, x0, b, x1, y1);
    }
    state.rooms[copyId] = { name: copy.name, mat: original.mat };
    ROOMS.push(copy);
  }
}
const liveWallGeometry = { id: 'live' };
function liveWalls(): Wall[] {
  return [...WALLS.map((w) => legacyWallToSegment(w, liveWallGeometry)), ...ANGLED_WALLS];
}
function keepWallIdentity(before: LegacyWall, index: number): void {
  const signature = signatureOfWall(before);
  const segment = WALL_SEGMENTS.find(
    (value) => value.legacyRect && signatureOfWall(value.legacyRect) === signature,
  );
  if (segment && WALLS[index]) segment.legacyRect = [...WALLS[index]];
}
function carryServices(services: Parameters<typeof carryWallServices>[0]): void {
  if (!services.length) return;
  carryWallServices(services, liveWalls());
  renderFurn();
}
function updateRoomsForMovedWall(before: LegacyWall, after: LegacyWall): void {
  const oldV = Math.abs(before[2] - before[0]) <= Math.abs(before[3] - before[1]);
  const newV = Math.abs(after[2] - after[0]) <= Math.abs(after[3] - after[1]);
  if (oldV !== newV) {
    splitRoomsByWall(after);
    return;
  }
  const oldA = oldV ? Math.min(before[0], before[2]) : Math.min(before[1], before[3]);
  const oldB = oldV ? Math.max(before[0], before[2]) : Math.max(before[1], before[3]);
  const newA = newV ? Math.min(after[0], after[2]) : Math.min(after[1], after[3]);
  const newB = newV ? Math.max(after[0], after[2]) : Math.max(after[1], after[3]);
  const span0 = oldV ? Math.min(before[1], before[3]) : Math.min(before[0], before[2]);
  const span1 = oldV ? Math.max(before[1], before[3]) : Math.max(before[0], before[2]);
  ROOMS.forEach((r) => {
    if (!rectRoom(r)) return;
    const [x0, y0, x1, y1] = bbox(r.poly);
    const overlap = oldV
      ? Math.min(y1, span1) - Math.max(y0, span0)
      : Math.min(x1, span1) - Math.max(x0, span0);
    if (overlap <= ROOM_TOL) return;
    if (oldV) {
      if (near(x1, oldA)) setRoomRect(r, x0, y0, newA, y1);
      else if (near(x0, oldB)) setRoomRect(r, newB, y0, x1, y1);
    } else {
      if (near(y1, oldA)) setRoomRect(r, x0, y0, x1, newA);
      else if (near(y0, oldB)) setRoomRect(r, x0, newB, x1, y1);
    }
  });
  splitRoomsByWall(after);
}
function mergeRoomsAcrossWall(w: LegacyWall): void {
  const vertical = Math.abs(w[2] - w[0]) <= Math.abs(w[3] - w[1]);
  const a = vertical ? Math.min(w[0], w[2]) : Math.min(w[1], w[3]),
    b = vertical ? Math.max(w[0], w[2]) : Math.max(w[1], w[3]);
  for (let i = 0; i < ROOMS.length; i++)
    for (let j = i + 1; j < ROOMS.length; j++) {
      const A = ROOMS[i],
        B = ROOMS[j];
      if (!rectRoom(A) || !rectRoom(B)) continue;
      const [ax0, ay0, ax1, ay1] = bbox(A.poly),
        [bx0, by0, bx1, by1] = bbox(B.poly);
      const joins = vertical
        ? ((near(ax1, a) && near(bx0, b)) || (near(bx1, a) && near(ax0, b))) &&
          near(ay0, by0) &&
          near(ay1, by1)
        : ((near(ay1, a) && near(by0, b)) || (near(by1, a) && near(ay0, b))) &&
          near(ax0, bx0) &&
          near(ax1, bx1);
      if (!joins) continue;
      setRoomRect(
        A,
        Math.min(ax0, bx0),
        Math.min(ay0, by0),
        Math.max(ax1, bx1),
        Math.max(ay1, by1),
      );
      delete state.rooms[B.id];
      ROOMS.splice(j, 1);
      return;
    }
}
function select(sel: Selection | null): void {
  if (sel?.kind === 'furn') {
    selectFurniture(sel.id, false);
    return;
  }
  clearSystemDraft();
  ui.sel = selectionManager.select(sel);
  renderSel();
  renderCollisionWarnings();
  renderPanel();
  refreshGroupButtons();
}
function rotateSel(d: number): void {
  if (ui.sel?.kind === 'furn') {
    rotateFurnitureSelection(d);
  }
}
function deleteSel() {
  const selected = ui.sel;
  if (!selected) return;
  if (selected.kind === 'furn' && multiFurniture.size > 1) {
    const ids = new Set(multiFurniture);
    multiFurniture.clear();
    ui.sel = null;
    mutate(() => {
      state.furniture = state.furniture.filter((f) => !ids.has(f.id));
    });
    return;
  }
  if (selected.kind === 'room' && !ROOMS.find((r) => r.id === selected.id)?.zone) return;
  if (!['furn', 'wall', 'angledWall', 'door', 'window', 'room'].includes(selected.kind)) return;
  ui.sel = null;
  mutate(() => {
    if (selected.kind === 'furn')
      state.furniture = state.furniture.filter((f) => f.id !== selected.id);
    if (selected.kind === 'door') DOORS.splice(selected.index, 1);
    if (selected.kind === 'window') WINS.splice(selected.index, 1);
    if (selected.kind === 'angledWall') ANGLED_WALLS.splice(selected.index, 1);
    if (selected.kind === 'wall') {
      mergeRoomsAcrossWall(WALLS[selected.index]);
      WALLS.splice(selected.index, 1);
      state.demolished = state.demolished
        .filter((id) => +id.slice(1) !== selected.index)
        .map((id) => 'w' + (+id.slice(1) > selected.index ? +id.slice(1) - 1 : +id.slice(1)));
    }
    if (selected.kind === 'room') {
      ROOMS.splice(
        ROOMS.findIndex((r) => r.id === selected.id),
        1,
      );
      delete state.rooms[selected.id];
      state.furniture = state.furniture.filter((f) => f.zoneId !== selected.id);
    }
    state.archVersion = (state.archVersion || 0) + 1;
  });
}
function duplicateSel() {
  if (ui.sel?.kind !== 'furn') return;
  if (multiFurniture.size > 1) {
    const current = selectedFurniture();
    const groupRemap = new Map(),
      used = takenIds();
    const copies = current.map((f) => ({
      ...f,
      id: freshId(f.type, used),
      cx: f.cx + 200,
      cy: f.cy + 200,
      groupId: f.groupId
        ? groupRemap.has(f.groupId)
          ? groupRemap.get(f.groupId)
          : (groupRemap.set(f.groupId, uid()), groupRemap.get(f.groupId))
        : null,
    }));
    multiFurniture.clear();
    for (const f of copies) multiFurniture.add(f.id);
    ui.sel = { kind: 'furn', id: copies.at(-1)!.id };
    mutate(() => state.furniture.push(...copies));
    return;
  }
  const f = getF(ui.sel.id);
  if (!f) return;
  const n = { ...f, id: freshId(f.type), cx: f.cx + 200, cy: f.cy + 200, groupId: null };
  ui.sel = { kind: 'furn', id: n.id };
  mutate(() => state.furniture.push(n));
}

function pushOut(f: Furniture): void {
  for (let n = 0; n < 4; n++) {
    let moved = false;
    for (const r of snapRects()) {
      const { hw, hh } = aabb(f),
        ox = Math.min(f.cx + hw, r[2]) - Math.max(f.cx - hw, r[0]),
        oy = Math.min(f.cy + hh, r[3]) - Math.max(f.cy - hh, r[1]);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) f.cx = f.cx < (r[0] + r[2]) / 2 ? r[0] - hw : r[2] + hw;
      else f.cy = f.cy < (r[1] + r[3]) / 2 ? r[1] - hh : r[3] + hh;
      moved = true;
    }
    if (!moved) return;
  }
}
function addItem(it: LibraryItem | ModelLibraryItem, x: number, y: number): void {
  const [type, name, w, d, color, modelAssetId] = it,
    f = F(type, name, Math.round(x / 10) * 10, Math.round(y / 10) * 10, w, d, 0, color),
    used = takenIds();
  f.id = freshId(type, used);
  if (type === 'customglb') f.modelAssetId = modelAssetId as string;
  else if ((modelAssetId as LibraryMetadata | undefined)?.id)
    Object.assign(f, placementProperties(describeCatalogItem(it as LibraryItem, '')));
  mountServicePoint(f, projectCeilingHeight(state.architecture, state.demolished));
  applyInstallationDefaults(f, state.installation);
  mountStair(f, projectCeilingHeight(state.architecture, state.demolished));
  if (isStair(f)) {
    const target = stairTarget(state, activeLevelId(state));
    if (target) f.toLevel = target;
  }
  if (balconyPresets[type]) {
    const preset = balconyPresets[type],
      id = freshId('room', used),
      box = [f.cx - w / 2, f.cy - d / 2, f.cx + w / 2, f.cy + d / 2] as Rect;
    mutate(() => {
      const remaining: Room[] = [];
      for (const r of ROOMS) {
        const parts = subtractZone(r.poly, box);
        parts.forEach((poly, i) => {
          const rid = i ? freshId('room', used) : r.id;
          const bounds = bbox(poly);
          remaining.push({
            ...r,
            id: rid,
            poly,
            at: r.at ? [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2] : undefined,
          });
          state.rooms[rid] = { ...state.rooms[r.id] };
        });
      }
      remaining.push({
        id,
        name: preset.name,
        poly: R(...box),
        mat: preset.mat,
        at: [f.cx, f.cy],
        zone: true,
      });
      ROOMS.splice(0, ROOMS.length, ...remaining);
      state.rooms[id] = { name: preset.name, mat: preset.mat };
      for (const [t, n, dx, dy, fw, fd] of preset.items)
        state.furniture.push({
          ...F(t, n, f.cx + dx, f.cy + dy, fw, fd),
          id: freshId(t, used),
          zoneId: id,
        });
      state.archVersion = (state.archVersion || 0) + 1;
      ui.sel = { kind: 'room', id };
    });
    toast(tr('ui.editor.editable.space.added.without.double.counting.floor.area'));
    return;
  }
  if (type.startsWith('wall')) {
    const kind =
      type === 'walllow'
        ? 'low'
        : type === 'wallexterior'
          ? 'e'
          : type === 'wallbearing' || type === 'wallpillar'
            ? 'b'
            : 'n';
    const wall: LegacyWall = [f.cx - w / 2, f.cy - d / 2, f.cx + w / 2, f.cy + d / 2, kind];
    mutate(() => {
      WALLS.push(wall);
      splitRoomsByWall(wall);
      state.archVersion = (state.archVersion || 0) + 1;
    });
    ui.sel = { kind: 'wall', index: WALLS.length - 1 };
    renderSel();
    renderPanel();
    toast(tr('ui.editor.added.structural.wall.value1', { value1: nm(name) }));
    return;
  }
  if (isOpening(f)) {
    const pos = placeOpening(
      f,
      wallCentreLines(WALLS, ANGLED_WALLS, state.demolished),
      Math.max(260, f.d + 180),
    );
    if (pos) {
      f.cx = pos.cx;
      f.cy = pos.cy;
      f.rot = pos.rot;
      if (!['windowbay', 'windowproject'].includes(f.type)) f.d = Math.max(50, pos.depth);
    }
  } else if (!(isWallMounted(f) && placeServiceNearWall(state, f, 900))) pushOut(f);
  ui.sel = { kind: 'furn', id: f.id };
  mutate(() => (type === 'rug' ? state.furniture.unshift(f) : state.furniture.push(f)));
  toast(tr('ui.editor.added.value1.value2.value3', { value1: nm(name), value2: w, value3: d }));
}
function toggleWall(id: string): void {
  const w = WALLS[+id.slice(1)];
  if (w[4] === 'b') return toast(tr('ui.editor.load.bearing.walls.black.cannot.be.removed'));
  if (w[4] === 'e')
    return toast(
      tr('ui.editor.exterior.walls.are.part.of.the.building.envelope.and.should.not.be.removed'),
    );
  const on = state.demolished.includes(id);
  mutate(() => {
    state.demolished = on ? state.demolished.filter((x) => x !== id) : [...state.demolished, id];
    if (on) splitRoomsByWall(w);
    else mergeRoomsAcrossWall(w);
  });
  toast(
    on
      ? tr('ui.editor.wall.restored')
      : tr('ui.editor.marked.value1.mm.of.wall.for.removal', {
          value1: Math.max(w[2] - w[0], w[3] - w[1]),
        }),
  );
}

function wallHasOpening(w: LegacyWall): boolean {
  const openings = [
    ...WINS,
    ...DOORS.map((d) => d.rect),
    ...SLIDES.map((d) => d.rect),
    ...state.furniture
      .filter((f) => /^(door|window)/.test(f.type))
      .map((f): Rect => {
        const box = aabb(f);
        return [f.cx - box.hw, f.cy - box.hh, f.cx + box.hw, f.cy + box.hh];
      }),
  ];
  return openings.some((r) => r[0] < w[2] && r[2] > w[0] && r[1] < w[3] && r[3] > w[1]);
}
function snapWallAxis(point: Point, horizontal: boolean, shift: boolean = false): number {
  const xy = horizontal ? 'x' : 'y',
    v = Math.round(point[xy] / 10) * 10;
  if (shift) return v;
  let best = v,
    dist = 120;
  WALLS.forEach((w) => {
    const h = w[2] - w[0] >= w[3] - w[1];
    const values = h === horizontal ? (h ? [w[0], w[2]] : [w[1], w[3]]) : [];
    values.forEach((n) => {
      if (Math.abs(n - v) < dist) {
        best = n;
        dist = Math.abs(n - v);
      }
    });
  });
  return best;
}
function rectangleWall(
  a: Point,
  b: Point,
  thickness: number = 180,
  kind: LegacyWallKind = 'n',
  shift: boolean = false,
): LegacyWall | null {
  let horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  let start = horizontal ? Math.round(a.x / 10) * 10 : Math.round(a.y / 10) * 10;
  let finish = snapWallAxis(b, horizontal, shift);
  if (Math.abs(finish - start) < 100) return null;
  const center = Math.round((horizontal ? a.y : a.x) / 10) * 10;
  const half = thickness / 2;
  return horizontal
    ? [Math.min(start, finish), center - half, Math.max(start, finish), center + half, kind]
    : [center - half, Math.min(start, finish), center + half, Math.max(start, finish), kind];
}

function addWallWithJunctions(wall: Wall): number {
  const result = insertWallAtJunctions(ANGLED_WALLS, wall, WALLS, {
    minLength: 100,
    canSplitLegacy: (index) =>
      !wallHasOpening(WALLS[index]) && !state.demolished.includes('w' + index),
  });
  const removed = new Set(state.demolished || []);
  state.demolished = [...removed].flatMap((id) => {
    const match = /^w(\d+)$/.exec(id);
    if (!match) return [id];
    return (result.legacyMap[+match[1]] || []).map((i) => 'w' + i);
  });
  WALLS.splice(0, WALLS.length, ...result.legacyWalls);
  ANGLED_WALLS.splice(0, ANGLED_WALLS.length, ...result.angledWalls);
  state.archVersion = (state.archVersion || 0) + 1;
  return result.newIndices[0] ?? ANGLED_WALLS.length - 1;
}
function snapDrawWallPoint(p: Point): Point {
  const tolerance = Math.max(25, 12 / view.s);
  const q = snapEndpoint(snapPoint(p, false), WALLS, ANGLED_WALLS, tolerance);
  return snapToJunction(q, WALLS, ANGLED_WALLS, tolerance);
}
function splitSelectedWall() {
  if (ui.sel?.kind !== 'wall') return toast(tr('ui.editor.please.select.a.wall.to.split.first'));
  const index = ui.sel.index,
    w = WALLS[index];
  if (!w) return;
  if (wallHasOpening(w))
    return toast(tr('ui.editor.this.wall.contains.openings.move.openings.before.splitting'));
  const horizontal = w[2] - w[0] >= w[3] - w[1];
  const axis = horizontal ? 0 : 1,
    mid = Math.round(((w[axis] as number) + (w[axis + 2] as number)) / 20) * 10;
  if (mid - (w[axis] as number) < 100 || (w[axis + 2] as number) - mid < 100)
    return toast(tr('ui.editor.wall.too.short.to.split'));
  mutate(() => {
    const first: LegacyWall = [...w],
      second: LegacyWall = [...w];
    first[axis + 2] = mid;
    second[axis] = mid;
    WALLS.splice(index, 1, first, second);

    state.demolished = (state.demolished || []).flatMap((id) => {
      const i = Number(id.slice(1));
      return i === index ? ['w' + index, 'w' + (index + 1)] : ['w' + (i > index ? i + 1 : i)];
    });
    state.archVersion = (state.archVersion || 0) + 1;
  });
  select({ kind: 'wall', index });
}
function beginFloorOutline(room: Room | undefined): void {
  if (!room) return;
  floorOutline = { id: room.id, base: JSON.stringify(room.poly), poly: structuredClone(room.poly) };
  select({ kind: 'room', id: room.id });
  syncModeHint();
  renderPolygonTools();
}

async function openFloorOutline() {
  if (is3D()) await setView('2d');
  if (is3D()) return;
  closeDrawers();
  setTool('floorOutline');
}

function changeFloorCorners(add: boolean): void {
  if (!floorOutline?.handle) return;
  const { poly, handle } = floorOutline;
  const { index, kind } = handle;
  const next = (index + 1) % poly.length;
  const updated = [...poly];
  if (add) {
    if (kind !== 'edge' || poly.length >= polygonPointLimit) return;
    updated.splice(
      index + 1,
      0,
      poly[index].map((value, axis) => (value + poly[next][axis]) / 2) as Pair,
    );
  } else if (kind === 'edge') {
    if (poly.length < 5) return;
    updated.splice(Math.max(index, next), 1);
    updated.splice(Math.min(index, next), 1);
  } else {
    if (poly.length < 4) return;
    updated.splice(index, 1);
  }
  if (!validPlanPolygon(updated)) return toast(tr('ui.floor.polygon.invalid'));
  floorOutline.poly = updated;
  floorOutline.handle = add ? { kind: 'corner', index: index + 1 } : null;
  renderPolygonTools();
}

function applyFloorOutline() {
  if (!floorOutline) return;
  const { id, base, poly } = floorOutline;
  const room = ROOMS.find((item) => item.id === id);
  if (!room || JSON.stringify(room.poly) !== base) {
    setTool('select');
    return toast(tr('ui.floor.outline.changed'));
  }
  if (!validPlanPolygon(poly)) return toast(tr('ui.floor.polygon.invalid'));
  setTool('select');
  if (JSON.stringify(poly) === base) return;
  const [x, y] = polylabel(poly, 10);
  mutate(() => {
    room.poly = poly;
    room.at = [x, y];
    state.archVersion = (state.archVersion || 0) + 1;
  }, 'edit-floor-outline');
}

function undoAreaPoint() {
  areaDraft.pop();
  areaCursor = null;
  renderPolygonTools();
}

function finishAreaMeasurement() {
  if (areaDraft.length < 3) return;
  if (!validPlanPolygon(areaDraft)) return toast(tr('ui.floor.polygon.invalid'));
  if ((state.areaMeasurements?.length as number) >= areaMeasurementLimit)
    return toast(tr('ui.measure.area.limit'));
  const poly = areaDraft;
  areaDraft = [];
  areaCursor = null;
  ui.layers.customDimensions = true;
  syncLayerButtons();
  mutate(() => (state.areaMeasurements ||= []).push(poly), 'measure-area');
}

function areaPoint(p: Point, shift: boolean): Pair {
  const first = areaDraft[0];
  if (
    areaDraft.length >= 3 &&
    Math.hypot(p.x - first[0], p.y - first[1]) <= (COARSE ? 15 : 9) / view.s
  )
    return first;
  const { x, y } = snapPoint(p, false);
  const last = areaDraft.at(-1);
  if (!last || !shift) return [x, y];
  return Math.abs(x - last[0]) >= Math.abs(y - last[1]) ? [x, last[1]] : [last[0], y];
}

function addAreaPoint(point: Pair): void {
  if (areaDraft.length >= 3 && point === areaDraft[0]) return finishAreaMeasurement();
  if (areaDraft.length >= polygonPointLimit) return;
  const last = areaDraft.at(-1);
  if (last && last[0] === point[0] && last[1] === point[1]) return;
  areaDraft.push(point);
  areaCursor = null;
  renderPolygonTools();
}

function setTool(t: string): void {
  if (ui.tool === t && (floorOutline || areaDraft.length)) return;
  if (drag?.kind === 'floorHandle' || drag?.kind === 'polygonPan') endDrag(true);
  floorOutline = null;
  areaDraft = [];
  areaCursor = null;
  ui.wallStart = null;
  ui.wallCursor = null;
  ui.tool = t;
  ui.mA = null;
  ui.mCur = null;
  for (const name of [...svg.classList]) if (name.startsWith('tool-')) svg.classList.remove(name);
  svg.classList.add('tool-' + t);
  document.querySelectorAll<HTMLElement>('#tools [data-tool]').forEach((b) => {
    const active = b.dataset.tool === t;
    b.classList.toggle('on', active);
    b.setAttribute('aria-pressed', String(active));
  });
  if (t === 'floorOutline' && ui.sel?.kind === 'room')
    beginFloorOutline(ROOMS.find((room) => room.id === (ui.sel as IdSelection).id));
  syncModeHint();
  renderWallDraft();
  renderMeasure();
  renderPolygonTools();
  renderSel();
  renderFab();
}
type CaptureBox = { x0: number; y0: number; x1: number; y1: number };
type CaptureLabelText = {
  el: SVGTextElement;
  x: number;
  y: number;
  size: number;
  stroke: number;
  name: boolean;
};
type CaptureLabelGroup = {
  owner: Room | null;
  texts: CaptureLabelText[];
  anchor: Point;
  factor: number;
  floor?: number;
  area?: CaptureLabelText;
  areaDropped: boolean;
};
type FurnitureGuide = ReturnType<typeof calculateFurnitureSnap>['guides'][number];
type PlanIssue = ReturnType<typeof collectPlanIssues>[number];
type PinchState = { d: number; c: Pair; s: number; px: number; py: number };
type DragBase = { sx: number; sy: number; moved: boolean };
export type EditorDrag = DragBase &
  (
    | { kind: 'pan'; x0: number; y0: number; room?: string | null }
    | { kind: 'floorHandle'; poly: Polygon; origin: Point }
    | { kind: 'polygonPan'; point: Pair | null; room: string | undefined; x0: number; y0: number }
    | {
        kind: 'angledMove';
        index: number;
        wall: Wall;
        services: ReturnType<typeof captureWallServices>;
        origin: Point;
        before: string;
      }
    | {
        kind: 'wallMove';
        index: number;
        wall: LegacyWall;
        services: ReturnType<typeof captureWallServices>;
        origin: Point;
        before: string;
      }
    | { kind: 'measure' }
    | {
        kind: 'angledEnd';
        index: number;
        end: number;
        wall: Wall;
        services: ReturnType<typeof captureWallServices>;
        before: string;
      }
    | {
        kind: 'wallLength';
        index: number;
        end: number;
        wall: Rect;
        services: ReturnType<typeof captureWallServices>;
        minEnd: number;
        maxStart: number;
        before: string;
      }
    | {
        kind: 'move';
        id: string;
        ox: number;
        oy: number;
        before: string;
        group: { id: string; cx: number; cy: number }[] | null;
        origin: { cx: number; cy: number };
      }
    | { kind: 'rot' | 'size'; id: string; before: string }
  );

function syncModeHint() {
  const hints: Record<string, string> = {
    select: '',
    wallDraw: tr(
      'ui.editor.click.two.points.to.draw.a.wall.shift.locks.ortho.auto.snaps.to.ends.esc.cancels',
    ),
    wallMove: tr('ui.editor.drag.wall.to.move.walls.with.openings.cannot.be.moved'),
    measure: COARSE
      ? tr('ui.editor.hold.and.drag.a.line.or.tap.two.points.snaps.to.walls.tap.select.to.exit')
      : tr(
          'ui.editor.click.two.points.or.drag.to.measure.snaps.to.walls.shift.locks.horizontal.vertical.esc.cancels',
        ),
    measureArea: tr('ui.measure.area.hint'),
    floorOutline: tr(floorOutline ? 'ui.floor.outline.hint' : 'ui.floor.outline.choose'),
    demolish: tr(
      'ui.editor.click.a.grey.non.bearing.wall.to.remove.it.click.again.to.restore.black.bearing.walls.cannot.be.removed',
    ),
  };
  const h = $('#modehint');
  h.textContent = hints[ui.tool];
  h.classList.toggle('show', !!hints[ui.tool]);
}

function applyView() {
  const W = svg.clientWidth,
    H = svg.clientHeight;
  svg.setAttribute('viewBox', `${view.x0} ${view.y0} ${W / view.s} ${H / view.s}`);
  const ratio = 1 / (view.s * PX_MM);
  $('#ratio').textContent = '1:' + Math.round(ratio);
  const nice = [100, 200, 500, 1000, 2000, 5000].find((v) => v * view.s >= 60) || 5000;
  $('#sbBar').style.width = nice * view.s + 'px';
  $('#sbText').textContent = nice >= 1000 ? `${nice / 1000} m` : `${nice} mm`;
  syncZoomGates();
  renderSel();
  renderMeasure();
  renderPolygonTools();
  renderNotes();
  renderSystemTags();
}
const CAPTURE_DIMENSION_MARGIN = 1600;
const CAPTURE_DIMENSION_PX_AT_800 = 10;
const CAPTURE_LABEL_FLOOR_PX_AT_800 = 10;
let dimensionScale = 1;
let captureDimensionFrame: number[] | null = null;
const CAPTURE_LABEL_PX_AT_800 = 14;
const CAPTURE_LABEL_MAX_FACTOR = 2.5;
let lastCaptureLabelReport: PlanLabelReport | null = null;
function frameCapture2D(roomId: string | null = null): boolean {
  const room = roomId ? ROOMS.find((item) => item.id === roomId) : null;
  if (roomId && !room?.poly?.length) return false;
  const home = room
    ? null
    : planBounds({
        rooms: ROOMS,
        walls: WALLS.filter((_, i) => !state.demolished.includes('w' + i)),
        angledWalls: ANGLED_WALLS,
      });
  const bounds = room ? planBounds({ rooms: [room] }) : home;
  if (!bounds) return false;
  const framed = room
    ? bounds
    : {
        minX: bounds.minX - CAPTURE_DIMENSION_MARGIN,
        minY: bounds.minY - CAPTURE_DIMENSION_MARGIN,
        maxX: bounds.maxX + CAPTURE_DIMENSION_MARGIN,
        maxY: bounds.maxY + CAPTURE_DIMENSION_MARGIN,
      };
  ui.layers.dims = !room;
  $('#gDims').setAttribute('display', room ? 'none' : 'inline');
  Object.assign(
    view,
    planViewFor(framed, { width: svg.clientWidth, height: svg.clientHeight, fill: 0.9 }),
  );
  applyView();
  captureDimensionFrame = null;
  if (!room && !ROOMS.some((r) => r.poly?.length)) {
    captureDimensionFrame = [home!.minX, home!.minY, home!.maxX, home!.maxY];
  }
  if (!room) {
    dimensionScale = 1;
    renderDims();
    const planScale = svg.clientWidth / svg.viewBox.baseVal.width;
    const smallest = Math.min(
      ...[...$('#gDims').querySelectorAll('text')].map(
        (t) => Number(t.getAttribute('font-size')) * planScale,
      ),
    );
    if (Number.isFinite(smallest) && smallest > 0)
      dimensionScale = Math.min(
        2.5,
        Math.max(1, (CAPTURE_DIMENSION_PX_AT_800 * svg.clientWidth) / 800 / smallest),
      );
    renderDims();
    for (let pass = 0; pass < 30 && dimensionScale > 1 && captureDimensionOverlaps() > 0; pass++) {
      dimensionScale = Math.max(1, dimensionScale * 0.92);
      renderDims();
    }
  }
  lastCaptureLabelReport = enlargeCaptureLabels(svg.clientWidth);
  return true;
}
function captureLabelBox(text: SVGGraphicsElement): CaptureBox {
  const box = text.getBBox();
  return { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height };
}
function captureDimensionOverlaps(): number {
  const boxes = [...$('#gDims').querySelectorAll('text')]
    .filter((node) => !node.closest('[data-zoom-hidden]'))
    .map((node) => node.getBoundingClientRect());
  let count = 0;
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j];
      if (
        a.left < b.right - 0.5 &&
        b.left < a.right - 0.5 &&
        a.top < b.bottom - 0.5 &&
        b.top < a.bottom - 0.5
      )
        count++;
    }
  return count;
}
function captureBoxesOverlap(a: CaptureBox, b: CaptureBox): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}
function captureBoxInside(box: CaptureBox, poly: Polygon): boolean {
  return [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x1, box.y1],
    [box.x0, box.y1],
  ].every(([x, y]) => pointInPolygon(x, y, poly));
}
function enlargeCaptureLabels(width: number): PlanLabelReport {
  const planScale = width / svg.viewBox.baseVal.width;
  const target = (CAPTURE_LABEL_PX_AT_800 * width) / 800;
  const rooms = ROOMS.filter((r) => r.at && r.poly?.length > 2);
  const ownerOf = (x: number, y: number): Room | null => {
    let best: Room | null = null;
    for (const room of rooms)
      if (pointInPolygon(x, y, room.poly) && (!best || area(room.poly) < area(best.poly)))
        best = room;
    return best;
  };
  const groups = new Map<string, CaptureLabelGroup>();
  for (const text of $('#gLabels').querySelectorAll<SVGTextElement>('text')) {
    const x = Number(text.getAttribute('x')),
      y = Number(text.getAttribute('y'));
    const owner = ownerOf(x, y);
    const key = owner ? owner.id : `loose-${x}-${y}`;
    if (!groups.has(key))
      groups.set(key, { owner, texts: [], anchor: { x, y }, factor: 1, areaDropped: false });
    const group = groups.get(key)!;
    group.texts.push({
      el: text,
      x,
      y,
      size: Number(text.getAttribute('font-size')),
      stroke: Number(text.getAttribute('stroke-width') || 0),
      name: text.getAttribute('font-weight') === '600',
    });
  }
  const apply = (group: CaptureLabelGroup): void => {
    const cx = group.anchor.x,
      cy = group.anchor.y,
      f = group.factor;
    for (const item of group.texts) {
      item.el.setAttribute('font-size', String(item.size * f));
      if (item.el.hasAttribute('stroke-width'))
        item.el.setAttribute('stroke-width', String(item.stroke * f));
      item.el.setAttribute('x', String(Math.round(cx + (item.x - cx) * f)));
      item.el.setAttribute('y', String(Math.round(cy + (item.y - cy) * f)));
    }
  };
  for (const group of groups.values()) {
    const need = Math.max(...group.texts.map((item) => target / (item.size * planScale)));
    group.factor = Math.min(CAPTURE_LABEL_MAX_FACTOR, Math.max(1, need));
    group.floor = Math.max(
      1,
      (CAPTURE_LABEL_FLOOR_PX_AT_800 * width) /
        800 /
        (planScale * Math.min(...group.texts.map((item) => item.size))),
    );
    group.area = group.texts.find((item) => !item.name);
    apply(group);
  }
  const offending = (): Set<CaptureLabelGroup> => {
    const boxes = [...groups.values()].flatMap((group) =>
      group.texts
        .filter((item) => item.el.getAttribute('display') !== 'none')
        .map((item) => ({ group, box: captureLabelBox(item.el) })),
    );
    const bad = new Set<CaptureLabelGroup>();
    for (const { group, box } of boxes)
      if (group.owner && !captureBoxInside(box, group.owner.poly)) bad.add(group);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        if (boxes[i].group !== boxes[j].group && captureBoxesOverlap(boxes[i].box, boxes[j].box)) {
          bad.add(boxes[i].group);
          bad.add(boxes[j].group);
        }
    return bad;
  };
  let shrunk = 0;
  let areaDropped = 0;
  for (let pass = 0; pass < 60; pass++) {
    const bad = offending();
    if (!bad.size) break;
    for (const group of bad) {
      if (group.factor > group.floor! + 0.0001) {
        group.factor = Math.max(group.floor!, group.factor * 0.9);
        apply(group);
        shrunk++;
      } else if (group.area && !group.areaDropped) {
        group.areaDropped = true;
        group.area.el.setAttribute('display', 'none');
        areaDropped++;
      } else if (group.factor > 1.0001) {
        group.factor = Math.max(1, group.factor * 0.9);
        apply(group);
        shrunk++;
      }
    }
  }
  const unresolved = offending().size;
  return {
    rooms: groups.size,
    shrunk,
    areaDropped,
    unresolved,
    scale: Math.max(...[...groups.values()].map((g) => g.factor), 1),
  };
}
function fitView() {
  const geometry: Pick<Room, 'poly'>[] = readOnly
    ? [
        ...ROOMS,
        ...WALLS.map(([x, y, right, bottom]): Pick<Room, 'poly'> => ({
          poly: [
            [x, y],
            [right, bottom],
          ],
        })),
        ...ANGLED_WALLS.map(({ start, end }): Pick<Room, 'poly'> => ({
          poly: [
            [start.x, start.y],
            [end.x, end.y],
          ],
        })),
        ...state.furniture.map((item): Pick<Room, 'poly'> => ({
          poly: polygonForFurniture(item).map(({ x, y }): Pair => [x, y]),
        })),
      ]
    : ROOMS;
  const [x, y, x1, y1] = houseBounds(geometry);
  BOUNDS = { x: x - 1850, y: y - 1750, w: x1 - x + 3700, h: y1 - y + 3500 };
  const rail = $('#tools')?.getBoundingClientRect(),
    frame = svg.getBoundingClientRect();
  const left =
    rail?.width && !is3D() ? Math.max(0, Math.min(rail.right - frame.left, frame.width / 3)) : 0;
  const W = svg.clientWidth - left,
    H = svg.clientHeight;
  view.s = Math.min(W / BOUNDS.w, H / BOUNDS.h);
  view.x0 = BOUNDS.x - (W / view.s - BOUNDS.w) / 2 - left / view.s;
  view.y0 = BOUNDS.y - (H / view.s - BOUNDS.h) / 2;
  lastW = svg.clientWidth;
  lastH = svg.clientHeight;
  applyView();
}
function zoomAt(ns: number, mx: number, my: number): void {
  ns = Math.max(0.012, Math.min(2, ns));
  const px = view.x0 + mx / view.s,
    py = view.y0 + my / view.s;
  view.s = ns;
  view.x0 = px - mx / ns;
  view.y0 = py - my / ns;
  applyView();
}
const zoomCenter = (k: number) => zoomAt(view.s * k, svg.clientWidth / 2, svg.clientHeight / 2);
const setRatio = (r: number) => zoomAt(1 / (r * PX_MM), svg.clientWidth / 2, svg.clientHeight / 2);

function toMM(e: Pick<MouseEvent, 'clientX' | 'clientY'>): DOMPoint {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM()!.inverse());
}

const grid = () => 10;
let furnitureGuides: FurnitureGuide[] = [];
function clearFurnitureGuides() {
  furnitureGuides = [];
  document.querySelector('#gSnapGuides')?.replaceChildren();
}
function renderFurnitureGuides() {
  const g = document.querySelector('#gSnapGuides');
  if (!g) return;
  g.innerHTML = furnitureGuides
    .map((guide) => {
      if (guide.axis === 'wall') {
        const { a, b, position } = guide;
        return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#1d93bb" stroke-width="${2 / view.s}" stroke-dasharray="${6 / view.s} ${4 / view.s}"/><circle cx="${position.x}" cy="${position.y}" r="${4 / view.s}" fill="#1d93bb"/><text x="${position.x + 8 / view.s}" y="${position.y - 8 / view.s}" font-size="${12 / view.s}" fill="#087293" stroke="#fff" stroke-width="${3 / view.s}" paint-order="stroke">${tr('ui.snap.to.walls')}</text>`;
      }
      const vertical = guide.axis === 'x',
        x1 = vertical ? guide.position : guide.from,
        y1 = vertical ? guide.from : guide.position,
        x2 = vertical ? guide.position : guide.to,
        y2 = vertical ? guide.to : guide.position;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1d93bb" stroke-width="${1.5 / view.s}" stroke-dasharray="${5 / view.s} ${4 / view.s}"/><text x="${x2 + 5 / view.s}" y="${y2 - 5 / view.s}" font-size="${11 / view.s}" fill="#087293" stroke="#fff" stroke-width="${3 / view.s}" paint-order="stroke">${tr('ui.editor.align')}</text>`;
    })
    .join('');
}
function collisionWalls() {
  return [...WALLS.filter((_, i) => !state.demolished.includes('w' + i)), ...ANGLED_WALLS];
}
function renderCollisionWarnings() {
  const g = document.querySelector('#gCollision');
  if (!g) return;
  if (!ui.layers.collisionWarnings || !ui.layers.furn) {
    g.innerHTML = '';
    return;
  }
  const f = ui.sel?.kind === 'furn' ? getF(ui.sel.id) : null;
  if (!f || excludedFurniture(f)) {
    g.innerHTML = '';
    return;
  }
  const hits = checkFurnitureCollision(f, state.furniture, collisionWalls());
  const poly = polygonForFurniture(f)
    .map((p) => `${p.x},${p.y}`)
    .join(' ');
  const errors = hits.filter((h) => h.severity === 'collision'),
    clear = hits.filter((h) => h.severity === 'clearance');
  if (!hits.length) {
    g.innerHTML = '';
    return;
  }
  const severity = errors.length ? 'collision' : 'clearance',
    color = errors.length ? '#dc4e4a' : '#e4a12b';
  const label = errors.length
    ? tr('ui.editor.value1.collision.warning.value2', {
        value1: errors.length,
        value2: errors.length > 1 ? 's' : '',
      })
    : tr('ui.editor.value1.clearance.warning.value2', {
        value1: clear.length,
        value2: clear.length > 1 ? 's' : '',
      });
  const escLabel = esc(label);
  const r = Math.max(12, 11 / view.s),
    px = f.cx,
    py = f.cy - Math.max(f.w, f.d) / 2 - 22 / view.s;
  g.innerHTML =
    `<polygon points="${poly}" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-width="${2 / view.s}" stroke-dasharray="${6 / view.s} ${4 / view.s}"/>` +
    hits
      .filter((h) => h.type === 'furniture')
      .map(
        (h) =>
          `<polygon points="${h.polygon.map((p) => `${p.x},${p.y}`).join(' ')}" fill="${h.severity === 'collision' ? '#dc4e4a' : '#e4a12b'}" fill-opacity=".06" stroke="${h.severity === 'collision' ? '#dc4e4a' : '#e4a12b'}" stroke-width="${1 / view.s}" stroke-dasharray="${5 / view.s} ${4 / view.s}"/>`,
      )
      .join('') +
    `<circle cx="${px}" cy="${py}" r="${r}" fill="${color}"/><text x="${px}" y="${py + 4 / view.s}" font-size="${13 / view.s}" fill="white" font-weight="700" text-anchor="middle">!</text><text x="${px + 17 / view.s}" y="${py + 4 / view.s}" font-size="${12 / view.s}" fill="${color}" stroke="white" stroke-width="${3 / view.s}" paint-order="stroke">${escLabel}</text>`;
}
function renderPhases() {
  const changes = ui.layers.phases && state.baseline ? phaseChanges(state) : null;
  setSvgLayerMarkup(
    '#gPhase',
    changes
      ? phaseMarkup(changes, 'removals', {
          remove: '#cf3d38',
          removeFill: 'rgba(207,61,56,.12)',
          dash: '7 5',
          stroke: 2,
        }) +
          phaseMarkup(changes, 'construction', {
            build: '#476657',
            fill: 'rgba(71,102,87,.28)',
            stairFill: 'rgba(71,102,87,.14)',
            stroke: 2,
          })
      : '',
  );
}
function renderPlanDiagnostics() {
  const g = document.querySelector('#gDiagnostics');
  const list = document.querySelector<HTMLElement>('#diagnosticsList');
  if (!g || !list) return;
  if (!ui.layers.diagnostics || !ui.layers.furn) {
    g.replaceChildren();
    list.innerHTML = '';
    list.hidden = true;
    return;
  }
  const issues = collectPlanIssues(state.furniture, collisionWalls());
  const summary = chooseIssueSummary(issues);
  const k = 1 / view.s;
  g.innerHTML = issues
    .map((issue, i) => {
      const color =
        issue.severity === 'collision'
          ? '#cf3d38'
          : issue.severity === 'clearance'
            ? '#dd8b23'
            : '#3477b6';
      return `<g transform="translate(${issue.x} ${issue.y})" pointer-events="none"><circle r="${11 * k}" fill="${color}" stroke="white" stroke-width="${2 * k}"/><text y="${4 * k}" text-anchor="middle" font-size="${11 * k}" fill="white" font-weight="bold">${i + 1}</text></g>`;
    })
    .join('');
  list.hidden = false;
  const diagTitle = (issue: PlanIssue) =>
    issue.severity === 'collision'
      ? tr('ui.editor.object.overlap')
      : issue.severity === 'clearance'
        ? tr('ui.editor.insufficient.clearance')
        : tr('ui.editor.possible.narrow.passage');
  list.innerHTML =
    `<div class="diag-head flex items-center justify-between [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-xl"><b>${tr('ui.space.check')}</b><button type="button" id="diagClose" aria-label="${tr('ui.editor.close.diagnostics')}">×</button></div><div class="diag-summary my-2 rounded-lg bg-sheet p-2 text-xs">${tr('ui.editor.collisions.value1.clearances.value2.walkways.value3', { value1: summary.collisions, value2: summary.clearances, value3: summary.walkways })}</div>` +
    (issues.length
      ? issues
          .slice(0, 40)
          .map(
            (issue, i) =>
              `<button type="button" class="diag-issue flex w-full flex-col gap-1 border-0 border-b border-line bg-paper p-2 text-left text-xs hover:bg-sheet [&_small]:text-mute" data-diag-fid="${esc(issue.furnitureId)}"><b>${i + 1}. ${esc(diagTitle(issue))}</b><small>${esc(issue.detail)}</small></button>`,
          )
          .join('')
      : `<p class="diag-empty text-xs text-mute">${tr('ui.editor.no.furniture.collisions.or.clearance.issues.detected')}</p>`) +
    (issues.length > 40
      ? `<p class="diag-empty text-xs text-mute">${tr('ui.editor.value1.more.items.please.resolve.displayed.issues.first', { value1: issues.length - 40 })}</p>`
      : '');
  list.querySelector<HTMLButtonElement>('#diagClose')!.onclick = () => {
    ui.layers.diagnostics = false;
    syncLayerButtons();
    renderPlanDiagnostics();
  };
  list.querySelectorAll<HTMLElement>('[data-diag-fid]').forEach(
    (el) =>
      (el.onclick = () => {
        const id = el.dataset.diagFid,
          f = state.furniture.find((x) => String(x.id) === id);
        if (!f) return;
        select({ kind: 'furn', id: f.id });
        view.x0 = f.cx - svg.clientWidth / (2 * view.s);
        view.y0 = f.cy - svg.clientHeight / (2 * view.s);
        applyView();
        renderAll();
      }),
  );
}
function syncLayerButtons() {
  document
    .querySelectorAll<HTMLElement>('#layers [data-layer]')
    .forEach((b) => b.classList.toggle('on', !!ui.layers[b.dataset.layer as keyof EditorLayers]));
  $('#stage')?.classList.toggle('print-view', !!ui.layers.printView);
  try {
    if (!readOnly) localStorage.setItem(PHASE2_LAYERS_KEY, JSON.stringify(ui.layers));
  } catch {}
}
function snapMove(f: Furniture, cx: number, cy: number): Pair {
  const nx = Math.round(cx / grid()) * grid(),
    ny = Math.round(cy / grid()) * grid();
  if (isWallMounted(f)) {
    const snapped =
      ui.layers.wallSnap && snapServicePoint(state, f, cx, cy, Math.max(250, 24 / view.s));
    clearFurnitureGuides();
    if (snapped) {
      f.rot = snapped.rot;
      f.wallId = snapped.wallId;
      return [snapped.cx, snapped.cy];
    }
    delete f.wallId;
    return [nx, ny];
  }
  if (isOpening(f)) {
    clearFurnitureGuides();
    if (ui.layers.wallSnap) {
      const pos = placeOpening(
        { ...f, cx, cy },
        wallCentreLines(WALLS, ANGLED_WALLS, state.demolished),
        Math.max(300, 20 / view.s),
      );
      if (pos) {
        f.rot = pos.rot;
        if (!['windowbay', 'windowproject'].includes(f.type)) f.d = Math.max(50, pos.depth);
        return [pos.cx, pos.cy];
      }
    }
    return [nx, ny];
  }
  if (!ui.layers.smartSnap && !ui.layers.wallSnap) {
    clearFurnitureGuides();
    return [nx, ny];
  }
  const result = calculateFurnitureSnap(
    f,
    { x: cx, y: cy },
    state.furniture,
    WALLS.length || ANGLED_WALLS.length
      ? wallSegmentsFromPlan(WALLS, ANGLED_WALLS, state.demolished)
      : [],
    Math.max(10, 10 / view.s),
    { wallSnap: ui.layers.wallSnap, furnitureSnap: ui.layers.smartSnap },
  );
  furnitureGuides = result.guides;
  renderFurnitureGuides();
  return [result.x, result.y];
}

function snapPoint(p: Point, shift: boolean): Point {
  let x = Math.round(p.x / 10) * 10,
    y = Math.round(p.y / 10) * 10;
  const tol = 8 / view.s;
  let bx = tol,
    by = tol;
  for (const r of snapRects()) {
    for (const ex of [r[0], r[2]])
      if (Math.abs(ex - p.x) < bx) {
        bx = Math.abs(ex - p.x);
        x = ex;
      }
    for (const ey of [r[1], r[3]])
      if (Math.abs(ey - p.y) < by) {
        by = Math.abs(ey - p.y);
        y = ey;
      }
  }
  if (shift && ui.mA) {
    if (Math.abs(x - ui.mA.x) > Math.abs(y - ui.mA.y)) y = ui.mA.y;
    else x = ui.mA.x;
  }
  return { x, y };
}

let drag: EditorDrag | null = null,
  pinch: PinchState | null = null;
const touches = new Map<number, Point>();
const svgXY = (x: number, y: number): Pair => {
  const r = svg.getBoundingClientRect();
  return [x - r.left, y - r.top];
};
function pinchInfo() {
  const [a, b] = [...touches.values()];
  return {
    d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    c: svgXY((a.x + b.x) / 2, (a.y + b.y) / 2),
  };
}

function endDrag(cancel: boolean): void {
  const d = drag;
  drag = null;
  svg.classList.remove('panning');
  clearFurnitureGuides();
  if (!d) return;
  if (d.kind === 'floorHandle') {
    if (cancel && floorOutline) {
      floorOutline.poly = d.poly;
      renderPolygonTools();
    }
    return;
  }
  if (d.kind === 'polygonPan') {
    if (cancel || d.moved) return;
    if (ui.tool === 'measureArea') addAreaPoint(d.point!);
    if (ui.tool === 'floorOutline' && !floorOutline && d.room)
      beginFloorOutline(ROOMS.find((room) => room.id === d.room));
    return;
  }
  if (d.kind === 'angledMove' || d.kind === 'angledEnd') {
    if (cancel) {
      cancelCommand(d.before, d.kind);
      return;
    }
    if (d.moved) {
      state.archVersion = (state.archVersion || 0) + 1;
      commit(d.before, d.kind);
    }
    return;
  }
  if (d.kind === 'wallMove') {
    if (cancel) {
      cancelCommand(d.before, d.kind);
      return;
    }
    if (d.moved) {
      updateRoomsForMovedWall(d.wall, WALLS[d.index]);
      keepWallIdentity(d.wall, d.index);
      state.archVersion = (state.archVersion || 0) + 1;
      commit(d.before, d.kind);
    }
    return;
  }
  if (d.kind === 'wallLength') {
    if (cancel) {
      cancelCommand(d.before, d.kind);
      return;
    }
    if (d.moved) {
      updateRoomsForMovedWall(d.wall, WALLS[d.index]);
      keepWallIdentity(d.wall, d.index);
      state.archVersion = (state.archVersion || 0) + 1;
      commit(d.before, d.kind);
    }
    return;
  }
  if (d.kind === 'measure') {
    if (cancel) {
      ui.mA = ui.mCur = null;
      renderMeasure();
      return;
    }
    if (d.moved && ui.mA && ui.mCur && Math.hypot(ui.mCur.x - ui.mA.x, ui.mCur.y - ui.mA.y) > 20) {
      const a = ui.mA,
        b = ui.mCur;
      ui.mA = ui.mCur = null;
      mutate(() => state.measures.push({ a, b }));
    }
    renderMeasure();
    return;
  }
  if (d.kind === 'pan') {
    if (!readOnly && !cancel && !d.moved && ui.tool === 'select')
      select(d.room ? { kind: 'room', id: d.room } : null);
    return;
  }
  if (cancel && d.before) {
    cancelCommand(d.before, d.kind);
    return;
  }
  if (d.moved) {
    commit(d.before, d.kind);
  }
}

const onEditorPointerDown = (e: PointerEvent): void => {
  if (e.button === 1 || e.button === 2) return;
  closeDrawers();
  const legacyFileMenu = $<HTMLDetailsElement>('details.menu');
  if (legacyFileMenu?.open) legacyFileMenu.open = false;
  if (e.pointerType !== 'mouse') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    if (touches.size >= 2) {
      endDrag(['measure', 'pan', 'polygonPan', 'floorHandle'].includes(drag?.kind as string));
      const { d, c } = pinchInfo();
      pinch = { d, c, s: view.s, px: view.x0 + c[0] / view.s, py: view.y0 + c[1] / view.s };
      return;
    }
  }
  if (pinch) return;
  if (readOnly) {
    drag = {
      kind: 'pan',
      sx: e.clientX,
      sy: e.clientY,
      x0: view.x0,
      y0: view.y0,
      moved: false,
    };
    svg.setPointerCapture(e.pointerId);
    return;
  }
  const p = toMM(e),
    t = e.target as HTMLElement;
  if (ui.tool === 'floorOutline' || ui.tool === 'measureArea') {
    const handle = floorOutline && t.closest<HTMLElement>('[data-outline-handle]');
    if (handle) {
      floorOutline!.handle = {
        kind: handle.dataset.outlineHandle as 'edge' | 'corner',
        index: Number(handle.dataset.index),
      };
      drag = {
        kind: 'floorHandle',
        poly: floorOutline!.poly,
        origin: p,
        sx: e.clientX,
        sy: e.clientY,
        moved: false,
      };
      renderPolygonTools();
    } else {
      drag = {
        kind: 'polygonPan',
        point: ui.tool === 'measureArea' ? areaPoint(p, e.shiftKey) : null,
        room: t.closest<HTMLElement>('[data-room]')?.dataset.room,
        sx: e.clientX,
        sy: e.clientY,
        x0: view.x0,
        y0: view.y0,
        moved: false,
      };
    }
    svg.setPointerCapture(e.pointerId);
    return;
  }
  if (ui.tool === 'select' && t.closest<HTMLElement>('[data-angled]')) {
    select({
      kind: 'angledWall',
      index: +t.closest<HTMLElement>('[data-angled]')!.dataset.angled!,
    });
    return;
  }
  if (ui.tool === 'wallDraw') {
    let q = snapDrawWallPoint(p);
    if (!ui.wallStart) {
      ui.wallStart = q;
      ui.wallCursor = q;
      renderWallDraft();
    } else {
      const a = ui.wallStart;
      if (e.shiftKey)
        q = Math.abs(q.x - a.x) >= Math.abs(q.y - a.y) ? { x: q.x, y: a.y } : { x: a.x, y: q.y };
      ui.wallStart = null;
      ui.wallCursor = null;
      if (segmentLength(a, q) >= 100) {
        const w: Wall = {
          id: freshId('wall'),
          start: { ...a },
          end: { ...q },
          thickness: 180,
          height: 2800,
          type: 'partition',
          loadBearing: false,
          materialId: null,
        };
        let selectedIndex = -1;
        mutate(() => {
          selectedIndex = addWallWithJunctions(w);
        });
        select({ kind: 'angledWall', index: selectedIndex });
      } else renderWallDraft();
    }
    return;
  }
  if (ui.tool === 'wallMove' && t.closest<HTMLElement>('[data-angled]')) {
    const index = +t.closest<HTMLElement>('[data-angled]')!.dataset.angled!;
    select({ kind: 'angledWall', index });
    drag = {
      kind: 'angledMove',
      index,
      wall: structuredClone(ANGLED_WALLS[index]),
      services: captureWallServices(state),
      origin: p,
      sx: e.clientX,
      sy: e.clientY,
      before: snap(),
      moved: false,
    };
    svg.setPointerCapture(e.pointerId);
    return;
  }
  if (ui.tool === 'wallMove' && t.closest<HTMLElement>('[data-wall]')) {
    const index = Number(t.closest<HTMLElement>('[data-wall]')!.dataset.wall!.slice(1));
    if (wallHasOpening(WALLS[index])) {
      toast(tr('ui.editor.this.wall.contains.openings.move.openings.before.moving.wall'));
      return;
    }
    select({ kind: 'wall', index });
    drag = {
      kind: 'wallMove',
      index,
      wall: [...WALLS[index]] as LegacyWall,
      services: captureWallServices(state),
      origin: p,
      sx: e.clientX,
      sy: e.clientY,
      before: snap(),
      moved: false,
    };
    svg.setPointerCapture(e.pointerId);
    return;
  }
  if (ui.tool === 'measure') {
    const q = snapPoint(p, e.shiftKey);
    if (!ui.mA) {
      ui.mA = q;
      ui.mCur = q;
      drag = { kind: 'measure', sx: e.clientX, sy: e.clientY, moved: false };
      svg.setPointerCapture(e.pointerId);
    } else {
      const a = ui.mA;
      ui.mA = null;
      ui.mCur = null;
      if (Math.hypot(q.x - a.x, q.y - a.y) > 20) mutate(() => state.measures.push({ a, b: q }));
    }
    renderMeasure();
    return;
  }
  const h = t.closest<HTMLElement>('[data-handle]');
  if (t.closest<HTMLElement>('[data-angled-end]') && ui.sel?.kind === 'angledWall') {
    const index = ui.sel.index;
    drag = {
      kind: 'angledEnd',
      index,
      end: +t.closest<HTMLElement>('[data-angled-end]')!.dataset.angledEnd!,
      wall: structuredClone(ANGLED_WALLS[index]),
      services: captureWallServices(state),
      sx: e.clientX,
      sy: e.clientY,
      before: snap(),
      moved: false,
    };
    svg.setPointerCapture(e.pointerId);
    return;
  }
  if (t.closest<HTMLElement>('[data-wall-end]') && ui.sel?.kind === 'wall') {
    const index = ui.sel.index;
    const wall = WALLS[index] as Rect,
      axis = wall[2] - wall[0] >= wall[3] - wall[1] ? 0 : 1;
    const openings = [
      ...WINS,
      ...DOORS.map((d) => d.rect),
      ...SLIDES.map((d) => d.rect),
      ...state.furniture
        .filter((f) => /^(door|window)/.test(f.type))
        .map((f) => {
          const b = aabb(f);
          return [f.cx - b.hw, f.cy - b.hh, f.cx + b.hw, f.cy + b.hh];
        }),
    ].filter(
      (r) => r[0] < wall[2] + 1 && r[2] > wall[0] - 1 && r[1] < wall[3] + 1 && r[3] > wall[1] - 1,
    );
    drag = {
      kind: 'wallLength',
      index,
      end: +t.closest<HTMLElement>('[data-wall-end]')!.dataset.wallEnd!,
      wall: [...wall],
      services: captureWallServices(state),
      minEnd: Math.max(wall[axis], ...openings.map((r) => r[axis + 2])),
      maxStart: Math.min(wall[axis + 2], ...openings.map((r) => r[axis])),
      sx: e.clientX,
      sy: e.clientY,
      before: snap(),
      moved: false,
    };
  } else if (h && ui.sel?.kind === 'furn') {
    drag = {
      kind: h.dataset.handle as 'rot' | 'size',
      id: ui.sel.id,
      sx: e.clientX,
      sy: e.clientY,
      before: snap(),
      moved: false,
    };
  } else if (ui.tool === 'demolish' && t.closest<HTMLElement>('[data-wall]')) {
    toggleWall(t.closest<HTMLElement>('[data-wall]')!.dataset.wall!);
    return;
  } else if (ui.tool === 'select' && t.closest<HTMLElement>('[data-fid]')) {
    const f = getF(t.closest<HTMLElement>('[data-fid]')!.dataset.fid!)!;
    if (t.closest<HTMLElement>('[data-service-stack]')) {
      selectFurniture(f.id);
      setPanelOpen('right', true);
      return;
    }
    if (e.shiftKey) {
      selectFurniture(f.id, true);
      return;
    }
    if (!multiFurniture.has(f.id)) selectFurniture(f.id, false);
    drag = {
      kind: 'move',
      id: f.id,
      sx: e.clientX,
      sy: e.clientY,
      ox: p.x - f.cx,
      oy: p.y - f.cy,
      before: snap(),
      moved: false,
      group:
        multiFurniture.size > 1
          ? selectedFurniture().map((item) => ({ id: item.id, cx: item.cx, cy: item.cy }))
          : null,
      origin: { cx: f.cx, cy: f.cy },
    };
  } else if (ui.tool === 'select' && t.closest<HTMLElement>('[data-window]')) {
    select({ kind: 'window', index: +t.closest<HTMLElement>('[data-window]')!.dataset.window! });
    return;
  } else if (ui.tool === 'select' && t.closest<HTMLElement>('[data-door]')) {
    select({ kind: 'door', index: +t.closest<HTMLElement>('[data-door]')!.dataset.door! });
    return;
  } else if (ui.tool === 'select' && t.closest<HTMLElement>('[data-wall]')) {
    select({ kind: 'wall', index: +t.closest<HTMLElement>('[data-wall]')!.dataset.wall!.slice(1) });
    return;
  } else if (ui.tool === 'select' && t.closest<HTMLElement>('[data-door]')) {
    select({ kind: 'door', index: +t.closest<HTMLElement>('[data-door]')!.dataset.door! });
    return;
  } else {
    const room = t.closest<HTMLElement>('[data-room]');
    drag = {
      kind: 'pan',
      sx: e.clientX,
      sy: e.clientY,
      x0: view.x0,
      y0: view.y0,
      room: room && room.dataset.room,
      moved: false,
    };
  }
  svg.setPointerCapture(e.pointerId);
};
const onEditorPointerMove = (e: PointerEvent): void => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) {
    if (touches.size < 2) return;
    const { d, c } = pinchInfo(),
      ns = Math.max(0.012, Math.min(2, (pinch.s * d) / pinch.d));
    view.s = ns;
    view.x0 = pinch.px - c[0] / ns;
    view.y0 = pinch.py - c[1] / ns;
    applyView();
    return;
  }
  const p = toMM(e);
  $('#cx').textContent = Math.round(p.x) + ' mm';
  $('#cy').textContent = Math.round(p.y) + ' mm';
  if (!drag) {
    const room =
        (e.target as HTMLElement).closest &&
        (e.target as HTMLElement).closest<HTMLElement>('[data-room]'),
      item = (e.target as HTMLElement).closest?.<HTMLElement>('[data-fid]'),
      f = item && getF(item.dataset.fid!);
    $('#hover').innerHTML = f
      ? `<b>${esc(nm(f.name))}</b> <span class="font-mono">@${esc(f.id)}</span>`
      : room
        ? `<b>${esc(nm(state.rooms[room.dataset.room!].name))}</b> ${areaUnit(area(ROOMS.find((r) => r.id === room.dataset.room!)!.poly))} <span class="font-mono">@${esc(room.dataset.room!)}</span>`
        : '';
    if (ui.tool === 'wallDraw' && ui.wallStart) {
      let q = snapDrawWallPoint(p);
      if (e.shiftKey) {
        const a = ui.wallStart;
        q = Math.abs(q.x - a.x) >= Math.abs(q.y - a.y) ? { x: q.x, y: a.y } : { x: a.x, y: q.y };
      }
      ui.wallCursor = q;
      renderWallDraft();
    }
    if (ui.tool === 'measure' && ui.mA) {
      ui.mCur = snapPoint(p, e.shiftKey);
      renderMeasure();
    }
    if (ui.tool === 'measureArea' && areaDraft.length && e.pointerType !== 'touch') {
      areaCursor = areaPoint(p, e.shiftKey);
      setSvgLayerMarkup('#gAreaDraft', areaDraftMarkup(areaDraft, areaCursor, 1 / view.s));
    }
    return;
  }
  const far = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) >= TAP;
  if (drag.kind === 'measure') {
    if (far) drag.moved = true;
    ui.mCur = snapPoint(p, e.shiftKey);
    renderMeasure();
    return;
  }
  if (drag.kind === 'floorHandle') {
    if (!floorOutline || (!drag.moved && !far)) return;
    drag.moved = true;
    floorOutline.poly = movePolygonHandle(
      drag.poly,
      floorOutline.handle!,
      p.x - drag.origin.x,
      p.y - drag.origin.y,
    );
    renderPolygonTools();
    return;
  }
  if (drag.kind === 'pan' || drag.kind === 'polygonPan') {
    if (!drag.moved && !far) return;
    drag.moved = true;
    svg.classList.add('panning');
    view.x0 = drag.x0 - (e.clientX - drag.sx) / view.s;
    view.y0 = drag.y0 - (e.clientY - drag.sy) / view.s;
    applyView();
    return;
  }
  if (drag.kind === 'angledMove' || drag.kind === 'angledEnd') {
    if (!drag.moved && !far) return;
    drag.moved = true;
    const w = ANGLED_WALLS[drag.index];
    if (drag.kind === 'angledMove') {
      const dx = Math.round((p.x - drag.origin.x) / 10) * 10,
        dy = Math.round((p.y - drag.origin.y) / 10) * 10;
      w.start = { x: drag.wall.start.x + dx, y: drag.wall.start.y + dy };
      w.end = { x: drag.wall.end.x + dx, y: drag.wall.end.y + dy };
    } else {
      const candidate = snapEndpoint(
        { x: Math.round(p.x / 10) * 10, y: Math.round(p.y / 10) * 10 },
        WALLS,
        ANGLED_WALLS,
        Math.max(25, 12 / view.s),
        drag.index,
      );
      const key = drag.end ? 'end' : 'start';
      if (segmentLength(candidate, w[drag.end ? 'start' : 'end']) >= 100) {
        moveConnectedAngledEndpoints(w[key], candidate, drag.index);
        w[key] = candidate;
      }
    }
    carryServices(drag.services);
    renderWalls();
    renderSel();
    return;
  }
  if (drag.kind === 'wallMove') {
    if (!drag.moved && !far) return;
    drag.moved = true;
    const dx = Math.round((p.x - drag.origin.x) / 10) * 10,
      dy = Math.round((p.y - drag.origin.y) / 10) * 10;
    const w = WALLS[drag.index],
      o = drag.wall;
    for (let i = 0; i < 4; i++) w[i] = (o[i] as number) + (i % 2 ? dy : dx);
    carryServices(drag.services);
    renderWalls();
    renderDims();
    renderSel();
    return;
  }
  if (drag.kind === 'wallLength') {
    if (!drag.moved && !far) return;
    drag.moved = true;
    const w = WALLS[drag.index],
      horizontal = drag.wall[2] - drag.wall[0] >= drag.wall[3] - drag.wall[1],
      axis = horizontal ? 0 : 1,
      end = axis + drag.end * 2;
    const value = e.shiftKey ? (horizontal ? p.x : p.y) : snapWallAxis(p, horizontal, false);
    const minimum = Math.max(
      100,
      drag.wall[horizontal ? 3 : 2] - drag.wall[horizontal ? 1 : 0] + 10,
    );
    w[end] = drag.end
      ? Math.max(w[axis] + minimum, drag.minEnd, value)
      : Math.min((w[axis + 2] as number) - minimum, drag.maxStart, value);
    carryServices(drag.services);
    renderWalls();
    renderOpenings();
    renderDims();
    renderSel();
    return;
  }
  const f = getF(drag.id);
  if (!f) return;
  if (!drag.moved && !far) return;
  drag.moved = true;
  if (drag.kind === 'move') {
    const [nextX, nextY] = drag.group
      ? [Math.round((p.x - drag.ox) / 10) * 10, Math.round((p.y - drag.oy) / 10) * 10]
      : snapMove(f, p.x - drag.ox, p.y - drag.oy);
    if (drag.group) {
      const dx = nextX - drag.origin.cx,
        dy = nextY - drag.origin.cy;
      for (const item of drag.group) {
        const target = getF(item.id);
        if (target) {
          target.cx = item.cx + dx;
          target.cy = item.cy + dy;
        }
      }
      clearFurnitureGuides();
    } else {
      f.cx = nextX;
      f.cy = nextY;
    }
  } else if (drag.kind === 'rot') {
    let a = (Math.atan2(p.y - f.cy, p.x - f.cx) * 180) / Math.PI + 90;
    f.rot = norm(e.shiftKey ? a : Math.round(a / 15) * 15);
  } else if (drag.kind === 'size') {
    const a = ((f.rot || 0) * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    const dx = p.x - f.cx,
      dy = p.y - f.cy,
      lx = dx * c + dy * s,
      ly = -dx * s + dy * c;
    const ax = -f.w / 2,
      ay = -f.d / 2;
    let nw = Math.max(100, Math.round((lx - ax) / 10) * 10),
      nd = Math.max(100, Math.round((ly - ay) / 10) * 10);
    if (isStair(f)) {
      const fitted = resizeStair(f, nw, nd, {
        ceilingHeight: projectCeilingHeight(state.architecture, state.demolished),
      });
      Object.assign(f, fitted.patch, { h: fitted.patch.rise });
      nw = fitted.w;
      nd = fitted.d;
    }
    const mx = ax + nw / 2,
      my = ay + nd / 2;
    f.cx += mx * c - my * s;
    f.cy += mx * s + my * c;
    f.w = nw;
    f.d = nd;
  }
  renderFurn();
  renderSel();
  renderCollisionWarnings();
};

function onPointerEnd(e: PointerEvent): void {
  touches.delete(e.pointerId);
  if (pinch) {
    if (touches.size < 2) pinch = null;
    return;
  }
  endDrag(e.type === 'pointercancel');
}

['gesturestart', 'gesturechange', 'gestureend'].forEach((t) =>
  document.addEventListener(t, (e) => e.preventDefault()),
);

const onEditorWheel = (e: WheelEvent): void => {
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  zoomAt(
    view.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)),
    e.clientX - r.left,
    e.clientY - r.top,
  );
};
const pointerController = createPointerController(svg, {
  onDown: onEditorPointerDown,
  onMove: (e: PointerEvent) => {
    onEditorPointerMove(e);
    if (viewMode === 'split') sceneController?.syncSoon?.();
  },
  onUp: onPointerEnd,
  onCancel: onPointerEnd,
  onWheel: onEditorWheel,
  onDoubleClick: (e: MouseEvent) => {
    if (ui.tool === 'select' && (e.target as HTMLElement).closest<HTMLElement>('[data-fid]'))
      rotateSel(90);
  },
});
pointerController.attach();
svg.addEventListener('contextmenu', (e: MouseEvent) => {
  if (ui.tool === 'measure') {
    e.preventDefault();
    ui.mA = null;
    renderMeasure();
  }
});

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (readOnly) return;
  if (
    (e.target as HTMLElement).matches('input,select,textarea,[role="combobox"]') ||
    (e.target as HTMLElement).closest<HTMLElement>('[role="tablist"], [role="listbox"]')
  )
    return;
  if (
    e.key.startsWith('Arrow') &&
    (e.target as HTMLElement).closest(
      '[data-layer="panel"], [data-layer="popover"], [role="toolbar"], [role="dialog"]',
    )
  )
    return;
  if (sceneController?.walking()) return;
  const mod = e.metaKey || e.ctrlKey,
    k = e.key.toLowerCase();
  if (mod && k === 'z') {
    e.preventDefault();
    e.shiftKey ? redo() : undo();
    return;
  }
  if (mod && k === 'y') {
    e.preventDefault();
    redo();
    return;
  }
  if (mod && k === 'd') {
    e.preventDefault();
    duplicateSel();
    return;
  }
  if (mod) return;
  if (ui.tool === 'measureArea' || ui.tool === 'floorOutline') {
    if (k === 'escape') {
      setTool('select');
      return;
    }
    if (k === 'backspace' || k === 'delete') {
      e.preventDefault();
      if (ui.tool === 'measureArea') undoAreaPoint();
      else changeFloorCorners(false);
      return;
    }
    if (k === 'enter' && !(e.target as HTMLElement).closest<HTMLElement>('button')) {
      e.preventDefault();
      if (ui.tool === 'measureArea') finishAreaMeasurement();
      else applyFloorOutline();
      return;
    }
    if (k === 'r' || k.startsWith('arrow')) return;
  }
  if (k === '[' || k === ']') {
    drawer(k === '[' ? 'lib' : 'panel');
    return;
  }
  if (k === 'f' && e.shiftKey) {
    toggleFullscreen();
    return;
  }
  if (k === 'pageup' || k === 'pagedown') {
    e.preventDefault();
    stepLevel(k === 'pageup' ? 1 : -1);
    return;
  }
  if (k === 't')
    setView(e.shiftKey ? (viewMode === 'split' ? '2d' : 'split') : viewMode === '2d' ? '3d' : '2d');
  else if (focus3D() && ['v', 'm', 'x', 'f', '+', '=', '-'].includes(k)) return;
  else if (k === 'v') setTool('select');
  else if (k === 'm') setTool(e.shiftKey ? 'measureArea' : 'measure');
  else if (k === 'x') setTool('demolish');
  else if (k === 'f') fitView();
  else if (k === 'r') rotateSel(e.shiftKey ? -90 : 90);
  else if (k === 'delete' || k === 'backspace') {
    e.preventDefault();
    deleteSel();
  } else if (k === 'escape') {
    if (ui.wallStart) {
      ui.wallStart = null;
      ui.wallCursor = null;
      renderWallDraft();
    } else if (ui.mA) {
      ui.mA = null;
      renderMeasure();
    } else {
      if (ui.tool !== 'select') setTool('select');
      select(null);
    }
  } else if (k.startsWith('arrow') && ui.sel?.kind === 'furn') {
    e.preventDefault();
    const st = e.shiftKey ? 100 : 10;
    mutate(() => {
      for (const f of selectedFurniture()) {
        if (k === 'arrowleft') f.cx -= st;
        if (k === 'arrowright') f.cx += st;
        if (k === 'arrowup') f.cy -= st;
        if (k === 'arrowdown') f.cy += st;
      }
    });
  } else if (k === '+' || k === '=') zoomCenter(1.25);
  else if (k === '-') zoomCenter(0.8);
});

const libraryPageSize = 48;
type LibraryFilters = Pick<
  NonNullable<Parameters<typeof searchLibrary>[1]>,
  'maxWidth' | 'maxDepth' | 'brand' | 'identity' | 'representation' | 'room'
>;
type LibraryGroup = {
  element: HTMLDetailsElement;
  grid: HTMLElement;
  items: LibraryEntry[];
  indices: number[];
  rendered: number;
  sentinel: HTMLElement | null;
};
type LibraryEntry = ReturnType<typeof indexLibraryItem> & { ci: number; ii: number };
type LibrarySection = {
  labelKey?: string;
  cat?: string;
  icon?: string;
  brand?: string;
  items: LibraryEntry[];
};
type LibDrag = {
  el: HTMLElement;
  id: number;
  sx: number;
  sy: number;
  it: LibraryItem;
  ghost: HTMLElement | null;
};
let libraryGroups = new Map<number, LibraryGroup>(),
  libraryObserver: IntersectionObserver | null = null,
  libraryQuery = '',
  libraryFilters: LibraryFilters = {},
  libraryEntries = new Map<string, LibraryEntry>();
const libraryPreviousGroups = new Map<number, boolean>();

const favoriteStorageKey = 'floorplan:library-favorites:v1',
  recentStorageKey = 'floorplan:library-recent:v1';
function readLibraryIds(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) as string);
    return Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === 'string'))] : [];
  } catch {
    return [];
  }
}
let libraryFavorites = readLibraryIds(favoriteStorageKey),
  libraryRecent = readLibraryIds(recentStorageKey).slice(0, 12);
const iconCache = new Map<string, string>();
function iconMarkup(name: string, size: number = 16): string {
  const key = `${name}:${size}`;
  if (!iconCache.has(key)) {
    const host = document.createElement('span');
    render(h(AppIcon, { name, size }), host);
    iconCache.set(key, host.innerHTML);
    render(null, host);
  }
  return iconCache.get(key)!;
}
const libraryStarIcon = (() => {
  const host = document.createElement('span');
  render(h(AppIcon, { name: 'star', size: 12 }), host);
  const markup = host.innerHTML;
  render(null, host);
  return markup;
})();
function saveLibraryIds(key: string, ids: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {}
}
function libraryFiltering(): boolean {
  return !!(
    libraryQuery ||
    libraryFilters.maxWidth ||
    libraryFilters.maxDepth ||
    libraryFilters.brand ||
    libraryFilters.identity ||
    libraryFilters.representation ||
    libraryFilters.room
  );
}
function libraryAutoExpanding(): boolean {
  return !!libraryQuery && !Object.values(libraryFilters).some(Boolean);
}
function recordLibraryRecent(item: LibraryItem): void {
  const id = item[5]?.id;
  if (!id) return;
  libraryRecent = [id, ...libraryRecent.filter((value) => value !== id)].slice(0, 12);
  saveLibraryIds(recentStorageKey, libraryRecent);
  syncPersonalLibraryGroups();
}
function syncPersonalLibraryGroups(previouslyOpen?: number[], initial: boolean = false): void {
  const focused = document.activeElement,
    focusedGroup = focused?.closest<HTMLElement>('#lib .lib-accordion'),
    focusedKey = focused?.closest<HTMLElement>('.item')?.dataset.key;
  for (const [ci, ids, labelKey, icon] of [
    [-2, libraryRecent, 'ui.catalog.recent', 'clock'],
    [-1, libraryFavorites, 'ui.catalog.favorites', 'star'],
  ] satisfies [number, string[], string, string][]) {
    const items = ids.map((id) => libraryEntries.get(id)).filter(Boolean) as LibraryEntry[];
    let group = libraryGroups.get(ci);
    if (!items.length) {
      group?.element.remove();
      libraryGroups.delete(ci);
      if (group && focusedGroup === group.element) {
        const target = isPanelCollapsed('left')
          ? $('aside.lib [role="toolbar"] > button')
          : $('#lib .lib-accordion:not([hidden]) > summary');
        target?.focus();
      }
      continue;
    }
    if (!group) {
      const template = document.createElement('template');
      template.innerHTML = libraryGroupMarkup(
        { labelKey, items, icon },
        ci,
        previouslyOpen ? previouslyOpen.includes(ci) : false,
      );
      const element = template.content.firstElementChild as HTMLDetailsElement,
        firstCategory = [...$('#lib').querySelectorAll<HTMLDetailsElement>('.lib-accordion')].find(
          (element) => ci === -1 || Number(element.dataset.group) >= 0,
        );
      if (firstCategory) firstCategory.before(element);
      else $('#lib').append(element);
      group = createLibraryGroup(element, items);
      libraryGroups.set(ci, group);
    }
    if (
      group.items.length === items.length &&
      group.rendered > 0 &&
      items.every((item, index) => item === group.items[index])
    )
      continue;
    group.items = items;
    renderLibraryGroup(ci, group);
    if (focusedGroup === group.element && !focused!.isConnected) {
      const replacement =
        [...group.grid.querySelectorAll<HTMLElement>('.item')].find(
          (item) => item.dataset.key === focusedKey,
        ) || group.grid.querySelector('.item');
      (focused!.matches('.favorite-btn')
        ? replacement?.querySelector<HTMLElement>('.favorite-btn')
        : replacement || group.element.querySelector<HTMLElement>('summary')
      )?.focus();
    }
  }
  syncLibraryExclusivity();
  librarySearchResult();
}
function updateLibraryFavoriteButtons() {
  for (const button of $('#lib').querySelectorAll<HTMLButtonElement>('.favorite-btn')) {
    const active = libraryFavorites.includes(
        itemOf(button.closest<HTMLElement>('.item')!)[5]?.id as string,
      ),
      label = T(active ? 'ui.catalog.favorite.remove' : 'ui.catalog.favorite.add');
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', label);
    button.title = label;
  }
}

function libraryCard(it: LibraryItem, ci: number, ii: number): string {
  const [t, n, w, d, col] = it,
    favorite = libraryFavorites.includes(it[5]?.id as string),
    favoriteLabel = T(favorite ? 'ui.catalog.favorite.remove' : 'ui.catalog.favorite.add'),
    pad = Math.max(w, d) * 0.1;
  const item = { ...it[5]?.defaults, catalogItemId: it[5]?.id };
  const sizePreset = isSizePreset(item.catalogItemId);
  const product = it[5]?.product;
  const dimensions = sizePreset ? `${w} × ${d} × ${item.h} mm` : `${w} × ${d}`;
  const dimensionLabel =
    sizePreset || product
      ? `<span class="block whitespace-nowrap">${w} × ${d}</span><span class="flex items-center justify-center gap-0.5 whitespace-nowrap" title="${T('ui.property.height')}">${iconMarkup('arrow-up', 10)}${item.h} mm</span>`
      : dimensions;
  const name = sizePreset ? T(it[5]!.labelKey!) : nm(n);
  const illustration = furnitureIllustrationUrl(t, col, item, true);
  const preview = illustration
    ? `<img src="${illustration}" alt="" loading="lazy" decoding="async" draggable="false" class="block size-full object-contain"/>`
    : `<svg viewBox="${-w / 2 - pad} ${-d / 2 - pad} ${w + 2 * pad} ${d + 2 * pad}">${furnSVG(t, w, d, col, item as Furniture)}</svg>`;
  return `<div class="item group/item relative flex touch-pan-y cursor-grab flex-col items-center gap-0.5 rounded-lg border border-line bg-paper px-2 pt-2 pb-2.5 transition-[border-color,box-shadow] hover:border-rule hover:shadow-float focus-visible:border-accent-600 [&.dragging]:opacity-50" role="button" tabindex="0" data-key="${ci}:${ii}" data-search="${esc(name + ' ' + t + ' ' + (it[5]?.tags || []).join(' '))}" aria-label="${esc(sizePreset ? `${name}, ${dimensions}` : name)}" title="${T('ui.catalog.add.hint')}">
      <div class="item-preview relative flex ${illustration ? 'h-[72px]' : 'h-[58px]'} w-full items-center justify-center p-0.5 [&>svg]:block [&>svg]:size-full [&>svg]:max-h-[52px] [&>svg]:overflow-hidden">
        ${preview}
        ${it[5]?.id ? `<button type="button" class="favorite-btn peer/favorite absolute top-0 left-0 z-10 inline-flex items-center justify-center rounded-md border border-line bg-paper/95 p-1 text-graphite opacity-0 transition-opacity group-hover/item:opacity-100 group-focus-within/item:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 aria-pressed:opacity-100 aria-pressed:text-accent-700 aria-pressed:[&_.app-icon]:fill-current" title="${favoriteLabel}" aria-label="${favoriteLabel}" aria-pressed="${favorite}">${libraryStarIcon}</button>` : ''}
        ${brandLogos[it[5]?.product?.brand as string] ? `<span data-brand-badge class="pointer-events-none absolute top-0.5 left-0.5 inline-flex h-4 w-11 items-center transition-opacity group-hover/item:opacity-0 group-focus-within/item:opacity-0 peer-aria-pressed/favorite:opacity-0 pointer-coarse:hidden" aria-hidden="true">${brandLogoMarkup(it[5]!.product!.brand as string, 'block h-full w-full', 'xMinYMid')}</span>` : ''}
        <button type="button" class="preview3d-btn absolute top-0 right-0 z-10 inline-flex items-center gap-1 rounded-md border border-line bg-paper/95 px-1.5 py-1 text-xs text-graphite opacity-0 transition-opacity group-hover/item:opacity-100 group-focus-within/item:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" title="${T('ui.catalog.preview.tooltip')}" aria-label="${T('ui.catalog.preview.tooltip')} ${esc(window.floorplanTranslate?.(catalogLabelKey(it, ci, ii)) ?? nm(n))}">
          <svg class="preview3d-icon shrink-0 text-current" viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
          <span>3D</span>
        </button>
      </div>
      <b class="item-name mt-1 line-clamp-2 text-center text-[12px] leading-snug font-medium text-ink">${esc(it[5]?.product ? n : (window.floorplanTranslate?.(catalogLabelKey(it, ci, ii)) ?? nm(n)))}</b>
      ${product?.variant && !n.toLowerCase().includes(product.variant.toLowerCase()) ? `<span class="w-full truncate text-center text-[10px] text-mute" title="${esc(product.variant)}">${esc(product.variant)}</span>` : ''}
      ${product ? `<span class="font-mono text-[10px] text-mute tabular-nums">${esc(product.articleNumber)}</span>` : ''}
      ${it[5]?.modelKey ? `<span class="text-[10px] text-accent-700">${T('ui.catalog.mesh')}</span>` : ''}
      <small class="item-dim text-center font-mono text-[10.5px] text-faint tabular-nums">${dimensionLabel}</small>
    </div>`;
}

function appendLibraryPage(ci: number): void {
  const group = libraryGroups.get(ci);
  if (!group || group.rendered >= group.indices.length) return;
  if (group.sentinel) {
    libraryObserver!.unobserve(group.sentinel);
    group.sentinel.remove();
    group.sentinel = null;
  }
  const end = Math.min(group.rendered + libraryPageSize, group.indices.length);
  const cards = document.createElement('template');
  cards.innerHTML = group.indices
    .slice(group.rendered, end)
    .map((index) => {
      const { ci: categoryIndex, ii } = group.items[index];
      return libraryCard(LIB[categoryIndex].items[ii], categoryIndex, ii);
    })
    .join('');
  fitLibraryPreviews(cards.content);
  group.grid.append(cards.content);
  group.rendered = end;
  if (end < group.indices.length) {
    group.sentinel = document.createElement('div');
    group.sentinel.className = 'lib-sentinel col-span-full h-px';
    group.sentinel.dataset.group = String(ci);
    group.sentinel.setAttribute('aria-hidden', 'true');
    group.grid.append(group.sentinel);
    libraryObserver!.observe(group.sentinel);
  }
}

function librarySearchResult(): void {
  const count = [...libraryGroups]
    .filter(([ci]) => ci >= 0)
    .reduce((sum, [, group]) => sum + group.indices.length, 0);
  window.dispatchEvent(
    new CustomEvent('floorplan:library-search-result', {
      detail: { query: libraryQuery, active: libraryFiltering(), count },
    }),
  );
}
function renderLibraryGroup(ci: number, group: LibraryGroup): void {
  if (group.sentinel) libraryObserver!.unobserve(group.sentinel);
  group.grid.replaceChildren();
  group.sentinel = null;
  group.rendered = 0;
  const matches = new Set(searchLibrary(group.items, { ...libraryFilters, query: libraryQuery }));
  group.indices = group.items.flatMap((item, index) => (matches.has(item) ? [index] : []));
  group.element.querySelector<HTMLElement>('.lib-accordion-count')!.textContent = String(
    group.indices.length,
  );
  group.element.hidden = group.indices.length === 0;
  if (libraryAutoExpanding()) group.element.open = group.indices.length > 0;
  else if (group.element.hidden) group.element.open = false;
  else if (!libraryFiltering() && libraryPreviousGroups.has(ci))
    group.element.open = libraryPreviousGroups.get(ci)!;
  if (group.element.open || group.element.hasAttribute('data-panel-active')) appendLibraryPage(ci);
}
function syncLibraryExclusivity(): void {
  const groups = [...$('#lib').querySelectorAll<HTMLDetailsElement>('.lib-accordion')];
  if (libraryAutoExpanding()) {
    for (const group of groups) group.removeAttribute('name');
    return;
  }
  for (const group of groups.filter((group) => group.open).slice(1)) group.open = false;
  for (const group of groups) group.setAttribute('name', 'library');
}
function renderLibraryGroups(): void {
  if (libraryAutoExpanding())
    for (const group of $('#lib').querySelectorAll<HTMLDetailsElement>('.lib-accordion'))
      group.removeAttribute('name');
  for (const [ci, group] of libraryGroups) renderLibraryGroup(ci, group);
  if (!libraryFiltering()) libraryPreviousGroups.clear();
  syncLibraryExclusivity();
  librarySearchResult();
}
window.addEventListener('floorplan:library-search', (event) => {
  const detail = (event as CustomEvent).detail || {},
    query = String(detail.query || '')
      .trim()
      .toLowerCase(),
    filters = {
      maxWidth: Number(detail.maxWidth) > 0 ? Number(detail.maxWidth) : undefined,
      maxDepth: Number(detail.maxDepth) > 0 ? Number(detail.maxDepth) : undefined,
      brand: detail.brand || undefined,
      identity: detail.identity || undefined,
      representation: detail.representation || undefined,
      room: detail.room || undefined,
    };
  const changedFilters = JSON.stringify(filters) !== JSON.stringify(libraryFilters),
    hasFilters = Object.values(filters).some(Boolean);
  if (query === libraryQuery && !changedFilters) {
    librarySearchResult();
    return;
  }
  if (!libraryFiltering() && (query || hasFilters))
    for (const [ci, group] of libraryGroups) libraryPreviousGroups.set(ci, group.element.open);
  if (hasFilters && changedFilters)
    for (const group of libraryGroups.values()) group.element.open = false;
  libraryQuery = query;
  libraryFilters = filters;
  renderLibraryGroups();
});
$('#lib').addEventListener(
  'toggle',
  (event) => {
    if ((event.target as HTMLElement).matches('.lib-accordion[open]'))
      appendLibraryPageIfEmpty(event.target as HTMLElement);
  },
  true,
);
$('#lib').addEventListener('floorplan:panel-section-activated', (event) => {
  appendLibraryPageIfEmpty(event.target as HTMLElement);
});
function appendLibraryPageIfEmpty(element: HTMLElement): void {
  const ci = Number(element.dataset.group);
  if (libraryGroups.get(ci)?.rendered === 0) appendLibraryPage(ci);
}
$('#lib').addEventListener('keydown', (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('.item');
  if (!el || event.target !== el || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  placeLibraryItem(itemOf(el));
});
$('#lib').addEventListener('pointerdown', (event) => {
  if ((event.target as HTMLElement).closest<HTMLElement>('.preview3d-btn,.favorite-btn')) {
    event.stopPropagation();
    return;
  }
  const el = (event.target as HTMLElement).closest<HTMLElement>('.item');
  if (!el || event.button) return;
  libDrag = {
    el,
    id: event.pointerId,
    sx: event.clientX,
    sy: event.clientY,
    it: itemOf(el),
    ghost: null,
  };
});
$('#lib').addEventListener('click', (event) => {
  const favorite = (event.target as HTMLElement).closest<HTMLElement>('.favorite-btn');
  if (favorite) {
    event.preventDefault();
    event.stopPropagation();
    const id = itemOf(favorite.closest<HTMLElement>('.item')!)[5]?.id as string;
    libraryFavorites = libraryFavorites.includes(id)
      ? libraryFavorites.filter((value) => value !== id)
      : [...libraryFavorites, id];
    saveLibraryIds(favoriteStorageKey, libraryFavorites);
    syncPersonalLibraryGroups();
    updateLibraryFavoriteButtons();
    return;
  }
  if ((event.target as HTMLElement).closest<HTMLElement>('.f5-manager-btn'))
    openModelManager({ onChange: buildLib });
  const button = (event.target as HTMLElement).closest<HTMLElement>('.preview3d-btn');
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  showFurniturePreview(itemOf(button.closest<HTMLElement>('.item')!));
});

function libraryGroupMarkup(c: LibrarySection, ci: number, open: boolean): string {
  return `<details class="lib-accordion group/section border-b border-line" data-group="${ci}" data-section-index="${ci}" ${c.icon ? `data-icon="${c.icon}"` : ''} ${c.brand ? `data-brand="${esc(c.brand)}"` : ''} ${open ? 'open' : ''}><summary class="lib-accordion-header flex h-10 list-none cursor-pointer items-center gap-2.5 bg-paper px-4 text-[13px] font-medium text-ink transition-colors hover:bg-sheet [&::-webkit-details-marker]:hidden"><span class="lib-accordion-arrow inline-block size-1.5 -rotate-45 border-r border-b border-faint transition-transform group-open/section:rotate-45 motion-reduce:transition-none" aria-hidden="true"></span>${brandLogos[c.brand as string] ? `${brandLogoMarkup(c.brand as string, 'h-4 w-14 shrink-0')}<span class="flex-1"></span>` : ''}<span class="lib-accordion-title min-w-0 truncate ${brandLogos[c.brand as string] ? 'sr-only' : 'flex-1'}">${esc(c.labelKey ? T(c.labelKey) : nm(c.cat))}</span><span class="lib-accordion-count font-mono text-[11px] text-faint tabular-nums">${c.items.length}</span></summary><div class="lib-grid grid grid-cols-2 gap-1.5 px-3 pt-0.5 pb-3 max-[1100px]:grid-cols-3"></div></details>`;
}
function createLibraryGroup(element: HTMLDetailsElement, items: LibraryEntry[]): LibraryGroup {
  return {
    element,
    grid: element.querySelector<HTMLElement>('.lib-grid')!,
    items,
    indices: [],
    rendered: 0,
    sentinel: null,
  };
}

function buildLib(): void {
  const previouslyOpen = libraryAutoExpanding()
    ? [...libraryPreviousGroups].filter(([, open]) => open).map(([ci]) => ci)
    : [...$('#lib').querySelectorAll<HTMLElement>('.lib-accordion[open]')].map((el) =>
        Number(el.dataset.group),
      );
  libraryObserver?.disconnect();
  libraryObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const ci = Number((entry.target as HTMLElement).dataset.group);
        const group = libraryGroups.get(ci);
        if (group?.sentinel === entry.target && group.element.open && !group.element.hidden)
          appendLibraryPage(ci);
      }
    },
    { root: null, rootMargin: '400px' },
  );
  const hasPreviousGroups = $('#lib').querySelector('.lib-accordion') !== null;
  const isHandDrawn = editorPreferences.renderStyle === 'handDrawn';
  const heroBadge = `
    <div class="lib-hero-header hidden">
      <div class="lib-hero-top">
        <span class="lib-hero-badge">${isHandDrawn ? T('ui.catalog.hero.style.3') : T('ui.catalog.hero.style.2')}</span>
        <span class="lib-hero-tag">${isHandDrawn ? T('ui.catalog.hero.title.handdrawn') : T('ui.catalog.hero.title')}</span>
      </div>
      <div class="lib-hero-desc">${isHandDrawn ? T('ui.catalog.hero.desc.handdrawn') : T('ui.catalog.hero.desc')}</div>
    </div>
  `;
  const glbBtn = `
    <button type="button" class="f5-manager-btn mx-3 mb-3 inline-flex h-8 w-[calc(100%-24px)] min-w-0 items-center justify-center gap-2 rounded-lg border border-dashed border-rule bg-paper px-3 text-[12px] font-medium text-graphite transition-colors hover:border-accent-600 hover:bg-accent-50 hover:text-accent-700" aria-label="${T('ui.import.manage.glb.models')}">
      <svg class="f5-manager-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
        <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
        <line x1="12" y1="22.08" x2="12" y2="12"></line>
      </svg>
      <span class="min-w-0 truncate">${T('ui.import.manage.glb.models')}</span>
    </button>
  `;
  libraryEntries = new Map();
  const rank = (entry: LibraryEntry): number =>
    isSizePreset(entry.id)
      ? 3
      : entry.identity === 'manufacturer'
        ? 2
        : entry.representation === 'mesh'
          ? 1
          : 0;
  const sectionGroups: LibrarySection[] = catalogSections.map((section) => ({
    labelKey: `ui.catalog.section.${section.id}`,
    icon: section.icon,
    items: [],
  }));
  LIB.forEach((c, ci) =>
    c.items.forEach((it, ii) => {
      const entry = indexLibraryItem(
        { ...describeCatalogItem(it, c.cat), ci, ii } as Parameters<typeof indexLibraryItem>[0],
        [
          nm(it[1]),
          window.floorplanTranslate?.(catalogLabelKey(it, ci, ii)) as string,
          T(`ui.catalog.section.${catalogSectionOf(it[0], c.cat)}`),
        ],
      ) as LibraryEntry;
      if (it[5]?.id) libraryEntries.set(it[5].id, entry);
      const group = sectionGroups[catalogSectionIds.indexOf(entry.section)];
      group.items.push(entry);
    }),
  );
  for (const group of sectionGroups)
    group.items = group.items
      .map((entry, order) => ({ entry, order }))
      .sort((a, b) => rank(a.entry) - rank(b.entry) || a.order - b.order)
      .map(({ entry }) => entry);
  $('#lib').innerHTML =
    heroBadge +
    glbBtn +
    sectionGroups
      .map((group, si) =>
        group.items.length
          ? libraryGroupMarkup(group, si, hasPreviousGroups && previouslyOpen.includes(si))
          : '',
      )
      .join('') +
    `<div class="hint px-4 py-3 text-xs leading-relaxed text-mute">${T(COARSE ? 'ui.catalog.instructions.touch' : 'ui.catalog.instructions.desktop')}</div>`;
  libraryGroups = new Map(
    [...$('#lib').querySelectorAll<HTMLDetailsElement>('.lib-accordion')].map(
      (element): [number, LibraryGroup] => {
        const si = Number(element.dataset.group);
        return [si, createLibraryGroup(element, sectionGroups[si].items)];
      },
    ),
  );
  syncPersonalLibraryGroups(hasPreviousGroups ? previouslyOpen : undefined, !hasPreviousGroups);
  renderLibraryGroups();
  window.dispatchEvent(new CustomEvent('floorplan:catalog-change'));
}
window.addEventListener('floorplan:render-style-changed', () => {
  buildDefs();
  buildLib();
  svgRenderer.render();
});
const itemOf = (el: HTMLElement): LibraryItem => {
  const [ci, ii] = el.dataset.key!.split(':').map(Number);
  return LIB[ci].items[ii];
};

let libDrag: LibDrag | null = null;

function dropPoint(x: number, y: number): { x: number; y: number; s: number } | null {
  const r = $('#stage').getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  if (
    document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>('aside.open,[data-panel-flyout],#fab,#walkOverlay,#joy,#walkExit')
  )
    return null;
  if (in3DPane(x, y)) return sceneController?.groundAt(x, y) || null;
  const p = toMM({ clientX: x, clientY: y });
  return { x: p.x, y: p.y, s: view.s };
}
addEventListener('pointermove', (e) => {
  if (!libDrag || e.pointerId !== libDrag.id) return;
  const { it } = libDrag;
  if (!libDrag.ghost) {
    if (Math.hypot(e.clientX - libDrag.sx, e.clientY - libDrag.sy) < TAP) return;
    const g = (libDrag.ghost = document.createElement('div'));
    g.id = 'ghost';
    g.className =
      'pointer-events-none fixed top-0 left-0 z-[60] -translate-x-1/2 -translate-y-1/2 opacity-90 drop-shadow-lg [&_svg]:block [&_svg]:size-full [&_svg]:overflow-visible';
    g.innerHTML = `<svg viewBox="${-it[2] / 2} ${-it[3] / 2} ${it[2]} ${it[3]}">${furnSVG(it[0], it[2], it[3], it[4])}</svg>`;
    document.body.appendChild(g);
    libDrag.el.classList.add('dragging');
  }

  const g = libDrag.ghost!,
    s = Math.max(
      dropPoint(e.clientX, e.clientY)?.s || (in3DPane(e.clientX, e.clientY) ? 0.05 : view.s),
      0.02,
    );
  Object.assign(g.style, {
    width: Math.max(28, it[2] * s) + 'px',
    height: Math.max(20, it[3] * s) + 'px',
    left: e.clientX + 'px',
    top: e.clientY + 'px',
  });
  const lib = $('aside.lib');
  if (narrow() && lib.classList.contains('open') && e.clientX > lib.getBoundingClientRect().right)
    drawer(null);
});
function endLibDrag(e: PointerEvent, ok: boolean): void {
  if (!libDrag || e.pointerId !== libDrag.id) return;
  const d = libDrag;
  libDrag = null;
  d.el.classList.remove('dragging');
  if (d.ghost) {
    d.ghost.remove();
    if (!ok) return;
    const p = dropPoint(e.clientX, e.clientY);
    if (p) {
      addItem(d.it, p.x, p.y);
      recordLibraryRecent(d.it);
    } else if (
      in3DPane(e.clientX, e.clientY) &&
      e.clientX > $('#stage').getBoundingClientRect().left
    )
      toast(tr('ui.editor.drop.it.on.the.floor'));
    return;
  }
  if (!ok) return;
  placeLibraryItem(d.it);
}
function placeLibraryItem(item: LibraryItem): void {
  let p: Point | null = null;
  if (ui.sel?.kind === 'room') {
    const b = bbox(ROOMS.find((r) => r.id === (ui.sel as IdSelection).id)!.poly);
    p = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 };
  } else if (focus3D()) {
    const r = $('#view3d').getBoundingClientRect();
    p = sceneController!.groundAt(r.left + r.width / 2, r.top + r.height / 2);
  }
  if (!p)
    p = { x: view.x0 + svg.clientWidth / 2 / view.s, y: view.y0 + svg.clientHeight / 2 / view.s };
  addItem(item, p.x, p.y);
  recordLibraryRecent(item);
  closeDrawers();
}
addEventListener('pointerup', (e) => endLibDrag(e, true));
addEventListener('pointercancel', (e) => endLibDrag(e, false));

async function download(name: string, blob: Blob | null): Promise<void> {
  if (!(await authorizeExport(name))) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob!);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function exportPlanPNG(construction: boolean = false): Promise<void> {
  if (focus3D() && !construction) return sceneController!.shot();
  const clone = svg.cloneNode(true) as SVGSVGElement,
    W = 3200,
    H = Math.round((W * BOUNDS.h) / BOUNDS.w);
  clone.setAttribute('viewBox', `${BOUNDS.x} ${BOUNDS.y} ${BOUNDS.w} ${BOUNDS.h}`);
  clone.setAttribute('width', String(W));
  clone.setAttribute('height', String(H));
  clone.querySelector('#planReference')?.remove();
  clone
    .querySelectorAll('#gSel, #gNotes, #gFloorOutline, #gAreaDraft')
    .forEach((node) => node.replaceChildren());
  clone
    .querySelectorAll('[data-zoom-hidden]')
    .forEach((node) => node.removeAttribute('data-zoom-hidden'));
  if (construction) {
    clone.querySelector('#gFurn')!.innerHTML = '';
    clone.querySelector('#gDims')!.setAttribute('display', 'inline');
    clone.querySelector('#gLabels')!.setAttribute('display', 'inline');
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    title.setAttribute('x', String(BOUNDS.x + 320));
    title.setAttribute('y', String(BOUNDS.y + 430));
    title.setAttribute('font-size', '250');
    title.setAttribute('font-weight', '700');
    title.setAttribute('fill', '#2b2824');
    title.textContent = tr('ui.editor.construction.dimension.plan.mm.areas.incl.ping');
    clone.appendChild(title);
  }
  clone.querySelector('#gGrid')!.innerHTML =
    `<rect x="-20000" y="-20000" width="55000" height="55000" fill="${ui.layers.grid ? 'url(#grid)' : '#f7f4ee'}"/>`;
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  Object.entries({ x: -20000, y: -20000, width: 55000, height: 55000, fill: '#f7f4ee' }).forEach(
    ([k, v]) => bg.setAttribute(k, v as string),
  );
  clone.insertBefore(bg, clone.querySelector('#gGrid'));
  await embedPlanIllustrations(clone);
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.getContext('2d')!.drawImage(img, 0, 0, W, H);
    cv.toBlob((b) =>
      download(
        construction ? 'construction-dimension-plan' + '.png' : 'floor-plan-design' + '.png',
        b,
      ),
    );
  };
  img.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new XMLSerializer().serializeToString(clone));
}
function exportPNG(): void {
  exportPlanPNG(false);
}
function printSource({ levelId }: { levelId?: string | null } = {}) {
  const current = activeLevelId(state);
  if (!levelId || levelId === current) return readPrintSource();
  const selection = ui.sel;
  ui.sel = null;
  setActiveLevel(levelId, { silent: true });
  try {
    return readPrintSource();
  } finally {
    setActiveLevel(current, { silent: true });
    ui.sel = selection;
    renderAll();
  }
}
function readPrintSource() {
  const markup = (selector: string): string => $(selector)?.innerHTML || '';
  const stack = levelStack(state),
    level = stack.find((value) => value.active);
  const [x0, y0, x1, y1] = houseBounds(ROOMS);
  const margin = 1700;
  const counted = ROOMS.filter((r) => r.counted !== false);
  return {
    bounds: {
      x: x0 - margin,
      y: y0 - margin,
      width: x1 - x0 + margin * 2,
      height: y1 - y0 + margin * 2,
    },
    layers: {
      rooms: markup('#gRooms'),
      walls: markup('#gWalls'),
      openings: markup('#gOpen'),
      furniture:
        editorPreferences.renderStyle === 'furnished'
          ? technicalFurnitureLayer($('#gFurn'))
          : markup('#gFurn'),
      furnitureOpenings: [
        ...document.querySelectorAll(
          '#gFurn > [data-type^="door"], #gFurn > [data-type^="window"]',
        ),
      ]
        .map((node) => node.outerHTML)
        .join(''),
      labels: markup('#gLabels'),
      dimensions: markup('#gDims'),
      measures: markup('#gMeasure'),
      voids: markup('#gVoids'),
    },
    level: stack.length > 1 ? { id: level!.id, name: levelName(level!) } : null,
    rooms: counted.map((r) => [nm(state.rooms[r.id]?.name || r.name), areaUnit(area(r.poly))]),
    total: areaUnit(counted.reduce((sum, r) => sum + area(r.poly), 0)),
    site: state.site || null,
    title: T(`ui.layout.name.${state.layoutType}`),
    phase: printPhases(),
    services: printServices(),
  };
}
function printServices() {
  const points = state.furniture.filter(
    (f) => isServicePoint(f) || (isConnectable(f) && state.systems?.some((s) => s.id === f.system)),
  );
  if (!points.length) return null;
  const openings = state.furniture.filter((f) => /^(door|window)/.test(f.type));
  const holder = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const stacks = serviceStackMap(points);
  const systems = new Map((state.systems || []).map((system) => [system.id, system.label]));
  holder.innerHTML = [
    ...openings.map(
      (f) =>
        `<g class="service-opening" transform="translate(${f.cx} ${f.cy}) rotate(${f.rot || 0})">${furnSVG(f.type, f.w, f.d, f.color, f)}</g>`,
    ),
    ...points.map((f) => {
      const stack = stacks.get(f.id);
      if (stack && stack[0] !== f) return '';
      const symbol = servicePrintMarkup(f, furnSVG(f.type, f.w, f.d, f.color, f), !stack);
      if (!stack) return symbol + systemTagMarkup(state, f, { size: 78, gap: 150, color: '#111' });
      return (
        symbol +
        serviceStackPrintLabel(
          f,
          stack.map((point) =>
            [
              T(serviceGroup(point).labelKey!),
              '+' + centreHeight(point),
              systems.get(point.system!),
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        )
      );
    }),
  ].join('');
  return {
    markup: holder.innerHTML,
    schedule: serviceSchedule(points, T, state.systems, (f) => nm(f.name || f.type)),
    total: String(points.length),
  };
}
function printPhases() {
  const changes = state.baseline ? phaseChanges(state) : null;
  if (!changes) return null;
  return {
    demolition: phaseMarkup(changes, 'demolition', { stroke: 0.35, dash: '1.2 0.8' }),
    construction: phaseMarkup(changes, 'construction', { stroke: 0.35, fill: 'url(#fc-new)' }),
  };
}

let toastT: ReturnType<typeof setTimeout> | undefined;
function toast(msg: string): void {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 1800);
}

let viewMode: '2d' | '3d' | 'split' = '2d',
  switching: boolean = false,
  focusPane: '2d' | '3d' = '2d';
const is3D = () => viewMode === '3d';
const has3D = () => viewMode !== '2d';
const focus3D = () => viewMode === '3d' || (viewMode === 'split' && focusPane === '3d');
function in3DPane(x: number, y: number): boolean {
  if (viewMode === '3d') return true;
  if (viewMode !== 'split') return false;
  const r = $('#view3d').getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
const TIPS = () => ({
  '2d': T(COARSE ? 'ui.tips.2d.touch' : 'ui.tips.2d.desktop'),
  '3d': T(COARSE ? 'ui.tips.3d.touch' : 'ui.tips.3d.desktop'),
});

type WebkitFullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void>;
};
type WebkitFullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
};
type StandaloneNavigator = Navigator & { standalone?: boolean };

async function setView(
  m: ViewMode | undefined,
  { levelId }: { levelId?: string } = {},
): Promise<void> {
  if (levelId) setActiveLevel(levelId);
  if (m === 'split' && narrow()) m = viewMode === '2d' ? '3d' : '2d';
  if (!m || m === viewMode || switching) return;
  switching = true;
  document.body.classList.add('busy');
  try {
    await ensureScene();
    const from = viewMode;
    viewMode = m;
    if (viewState) viewState.mode = m;
    if (m === '3d') {
      if (ui.tool !== 'select') setTool('select');
      ui.mA = null;
    }
    document.body.classList.toggle('m3d', m === '3d');
    document.body.classList.toggle('msplit', m === 'split');
    if (m === 'split') {
      focusPane = from === '3d' ? '3d' : '2d';
      if (from === '2d') await sceneController!.enter({ animate: false, split: true });
      else sceneController!.setSplit(true);
      requestAnimationFrame(fitView);
    } else if (from === 'split') {
      if (m === '3d') sceneController!.setSplit(false);
      else {
        await sceneController!.exit({ animate: false });
        requestAnimationFrame(fitView);
      }
    } else if (m === '3d') await sceneController!.enter({ animate: !readOnly });
    else {
      await sceneController!.exit({ animate: !readOnly });
      applyView();
    }
    $('#tip').textContent = TIPS()[m === 'split' ? '2d' : m];
  } finally {
    switching = false;
    document.body.classList.remove('busy');
  }
}
$('#pane2d')?.addEventListener('pointerdown', () => (focusPane = '2d'), true);
$('#pane3d')?.addEventListener('pointerdown', () => (focusPane = '3d'), true);
matchMedia('(max-width:1100px)').addEventListener('change', (event) => {
  if (event.matches && viewMode === 'split') setView(focusPane === '3d' ? '3d' : '2d');
});
document
  .querySelectorAll<HTMLElement>('.menu-pop .btn')
  .forEach((b) =>
    b.addEventListener('click', () => (b.closest<HTMLDetailsElement>('details')!.open = false)),
  );
document
  .querySelectorAll<HTMLElement>('#viewSeg .btn')
  .forEach((b) => (b.onclick = () => setView(b.dataset.view as ViewMode)));

document
  .querySelectorAll<HTMLElement>('#tools [data-tool]')
  .forEach((b) => (b.onclick = () => setTool(b.dataset.tool!)));
$('#floorAddCorner').onclick = () => changeFloorCorners(true);
$('#floorRemoveCorner').onclick = () => changeFloorCorners(false);
$('#floorRemoveEdge').onclick = () => changeFloorCorners(false);
$('#floorApply').onclick = applyFloorOutline;
$('#floorCancel').onclick = () => setTool('select');
$('#areaMeasureBack').onclick = undoAreaPoint;
$('#areaMeasureDone').onclick = finishAreaMeasurement;
$('#areaMeasureCancel').onclick = () => setTool('select');
syncLayerButtons();
document.querySelectorAll<HTMLElement>('#layers .btn').forEach(
  (b) =>
    (b.onclick = () => {
      if (b.id === 'constructionMode') return setConstructionMode(!ui.construction);
      const k = b.dataset.layer as keyof EditorLayers;
      if (!k) return;
      ui.layers[k] = !ui.layers[k];
      syncLayerButtons();
      if (k === 'dims') $('#gDims').setAttribute('display', ui.layers.dims ? 'inline' : 'none');
      else if (k === 'wallSnap' || k === 'smartSnap') clearFurnitureGuides();
      if (k === 'collisionWarnings') renderCollisionWarnings();
      else renderAll();
    }),
);
function setConstructionMode(on: boolean): void {
  if (on === ui.construction) return;
  ui.construction = on;
  const b = $('#constructionMode');
  if (on) {
    ui.savedLayers = { ...ui.layers };
    Object.assign(ui.layers, { dims: true, labels: true, furn: false, grid: false });
  } else if (ui.savedLayers) {
    Object.assign(ui.layers, ui.savedLayers);
    ui.savedLayers = null;
  }
  b.classList.toggle('on', on);
  document.body.classList.toggle('construction', on);
  document
    .querySelectorAll<HTMLElement>('#layers [data-layer]')
    .forEach((x) => x.classList.toggle('on', !!ui.layers[x.dataset.layer as keyof EditorLayers]));
  renderAll();
  toast(
    on
      ? tr('ui.editor.construction.mode.on.furniture.hidden.labels.and.dimensions.retained')
      : tr('ui.editor.returned.to.normal.editing.mode'),
  );
}
$('#zoomIn').onclick = () => zoomCenter(1.25);
$('#zoomOut').onclick = () => zoomCenter(0.8);
$('#fit').onclick = fitView;
$('#s60').onclick = () => {
  setRatio(60);
  toast(tr('ui.editor.showing.at.1.60.same.scale.as.the.original.plan'));
};
$('#s100').onclick = () => setRatio(100);
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#clearAll').onclick = clearLayout;

const fsEl = () =>
  document.fullscreenElement || (document as WebkitFullscreenDocument).webkitFullscreenElement;
function toggleFullscreen(): void {
  const de = document.documentElement;
  if (fsEl())
    (
      (document as WebkitFullscreenDocument).exitFullscreen ||
      (document as WebkitFullscreenDocument).webkitExitFullscreen!
    ).call(document);
  else {
    const req = de.requestFullscreen || (de as WebkitFullscreenElement).webkitRequestFullscreen;
    if (!req)
      return toast(
        tr(
          'ui.editor.fullscreen.is.not.supported.here.in.safari.use.add.to.home.screen.to.open.it.fullscreen',
        ),
      );
    Promise.resolve(req.call(de)).catch(() => toast(tr('ui.editor.could.not.enter.fullscreen')));
  }
}
function syncFullscreen(): void {
  const on = !!fsEl(),
    b = $('#fullscreen');
  const label = b.querySelector('.ribbon-button-text');
  if (label) label.textContent = on ? tr('ui.editor.exit.fullscreen') : tr('ui.view.fullscreen');
  b.title = (on ? tr('ui.editor.exit.fullscreen') : tr('ui.view.fullscreen')) + ' (Shift+F)';
}
$('#fullscreen').onclick = toggleFullscreen;
['fullscreenchange', 'webkitfullscreenchange'].forEach((t) =>
  document.addEventListener(t, syncFullscreen),
);

if (
  (navigator as StandaloneNavigator).standalone ||
  matchMedia('(display-mode: standalone)').matches
)
  $('#fullscreen').hidden = true;
$('#tgLib').onclick = () => drawer('lib');
$('#tgPanel').onclick = () => drawer('panel');

document.addEventListener('pointerdown', (e) => {
  const m = $<HTMLDetailsElement>('details.menu');
  if (m?.open && !m.contains(e.target as Node | null)) m.open = false;
});
drawer(null);
$('#exportPng').onclick = exportPNG;
$('#exportJson').onclick = async () => {
  await download(
    'floor-plan-design' + '.json',
    new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
  );
  if (state.attachments?.length) toast(T('ui.notes.json.files.excluded'));
};
window.addEventListener('floorplan:toast', (event) =>
  toast(String((event as CustomEvent<unknown>).detail || '')),
);
$('#importJson').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = (e) => {
  const file = (e.target as HTMLInputElement).files![0];
  if (!file) return;
  file.text().then((txt) => {
    try {
      const s = validateProject(sanitizeProjectStrings(JSON.parse(txt)));
      const b = snap();
      replaceProject(fixState(s));
      ui.sel = null;
      commit(b);
      renderAll();
      toast(tr('ui.editor.plan.imported'));
    } catch (err) {
      toast(tr('ui.editor.invalid.file.format'));
    }
  });
  (e.target as HTMLInputElement).value = '';
};
$('#reset').onclick = () => {
  if (confirm(tr('ui.editor.reset.to.the.default.design.undoable'))) {
    const b = snap(),
      kept = { notes: state.notes, attachments: state.attachments, bids: state.bids };
    replaceProject(defaultState());
    for (const [key, value] of Object.entries(kept))
      if (value) (state as Record<string, unknown>)[key] = JSON.parse(JSON.stringify(value));
    ui.sel = null;
    commit(b);
    renderAll();
  }
};

new ResizeObserver(() => {
  const w = svg.clientWidth,
    h = svg.clientHeight;
  if (!w) return;
  if (!lastW) fitView();
  else {
    view.x0 -= (w - lastW) / 2 / view.s;
    view.y0 -= (h - lastH) / 2 / view.s;
    applyView();
  }
  lastW = w;
  lastH = h;
}).observe(svg);

function syncAreaDisplay(): void {
  setAreaDisplay(resolveAreaDisplay(localeState.locale));
}
window.addEventListener('floorplan:set-site', (event) => {
  const site = (event as CustomEvent<Project['site']>).detail;
  if (JSON.stringify(site) === JSON.stringify(state.site)) return;
  mutate(() => {
    state.site = site;
  }, 'site');
});
window.addEventListener('floorplan:preferences-changed', () => {
  syncAreaDisplay();
  renderAll();
  sceneController?.relang();
});
function setLang(l: string): void {
  LANG = l;
  syncAreaDisplay();
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch (e) {}
  if (viewState) viewState.language = l;
  applyStaticLang();
  syncFullscreen();
  syncModeHint();
  syncPaneBtns();
  if (!readOnly) buildLib();
  renderOpenings();
  renderAll();
  $('#tip').textContent = TIPS()[viewMode === 'split' ? '2d' : viewMode];
  sceneController?.relang();
}
window.addEventListener('floorplan:locale-changed', (e) => {
  const l =
    (e as CustomEvent<string>).detail === 'zh-TW' ? 'zht' : (e as CustomEvent<string>).detail;
  if (l !== LANG) setLang(l);
});
function houseDimensions(): [number, number] | null {
  const form = $<HTMLFormElement>('#houseDialog form');
  if (!form.reportValidity()) return null;
  const width = Number($<HTMLInputElement>('#houseWidth').value) * 1000,
    depth = Number($<HTMLInputElement>('#houseDepth').value) * 1000;
  return Number.isFinite(width) &&
    Number.isFinite(depth) &&
    width >= 1000 &&
    depth >= 1000 &&
    width <= 50000 &&
    depth <= 50000
    ? [width, depth]
    : null;
}
function previewHouseArea(): void {
  const dims = houseDimensions();
  $('#houseArea').textContent = dims
    ? `${tr('ui.editor.floor.area.1reghsp')} ${areaUnit((dims[0] * dims[1]) / 1e6)}`
    : '';
}
$('#houseSettings').onclick = () => {
  const geometry: Pick<Room, 'poly'>[] = readOnly
    ? [
        ...ROOMS,
        ...WALLS.map(([x, y, right, bottom]): Pick<Room, 'poly'> => ({
          poly: [
            [x, y],
            [right, bottom],
          ],
        })),
        ...ANGLED_WALLS.map(({ start, end }): Pick<Room, 'poly'> => ({
          poly: [
            [start.x, start.y],
            [end.x, end.y],
          ],
        })),
        ...state.furniture.map((item): Pick<Room, 'poly'> => ({
          poly: polygonForFurniture(item).map(({ x, y }): Pair => [x, y]),
        })),
      ]
    : ROOMS;
  const [x, y, x1, y1] = houseBounds(geometry);
  $<HTMLInputElement>('#houseWidth').value = ((x1 - x) / 1000).toFixed(2);
  $<HTMLInputElement>('#houseDepth').value = ((y1 - y) / 1000).toFixed(2);
  $<HTMLDialogElement>('#houseDialog').showModal();
  previewHouseArea();
};
$('#houseWidth').onchange = previewHouseArea;
$('#houseDepth').onchange = previewHouseArea;
$('#resizeHouse').onclick = () => {
  const dims = houseDimensions();
  if (!dims) return;
  mutate(() => {
    const a = resizeArchitecture(
      captureArchitecture(state.rooms),
      state.furniture,
      state.measures,
      ...dims,
      state.areaMeasurements,
    );
    restoreArchitecture(a);
    state.archVersion = (state.archVersion || 0) + 1;
    ui.sel = null;
  });
  $<HTMLDialogElement>('#houseDialog').close();
  fitView();
  toast(tr('ui.editor.house.resized.undo.is.available'));
};
$('#newEmptyHouse').onclick = () => {
  const dims = houseDimensions();
  if (!dims) return;
  const before = snap();
  replaceProject(makeState('empty'));
  const g = createEmptyGeometry(...dims);
  restoreArchitecture({
    version: ARCHITECTURE_VERSION,
    walls: g.walls,
    windows: g.wins,
    doors: g.doors,
    slides: g.slides,
    rooms: g.rooms,
  });
  state.rooms = Object.fromEntries(g.rooms.map((r) => [r.id, { name: r.name, mat: r.mat }]));
  ui.sel = null;
  setPlanBounds('empty');
  commit(before);
  $<HTMLDialogElement>('#houseDialog').close();
  renderAll();
  fitView();
  toast(tr('ui.editor.blank.plan.created.add.items.from.the.library'));
};

function switchRoomLayout(next: string): boolean {
  if (!LAYOUT_GUIDES[next]) return false;
  if (next === state.layoutType) return false;
  const before = snap();

  const previous: LiveProject = JSON.parse(before);
  try {
    const nextProject = makeState(next);
    for (const key of ['notes', 'attachments', 'bids'] as const)
      if (previous[key]) (nextProject as Record<string, unknown>)[key] = previous[key];
    replaceProject(nextProject);
    if (!restoreArchitecture(state.architecture))
      throw new Error('Could not restore layout architecture');
    setPlanBounds(next);
    ui.sel = null;
    selectionManager.clear?.();
    multiFurniture.clear();
    clearFurnitureGuides();
    validateSel();

    svgRenderer.invalidate();
    fitView();
    commit(before);
    renderAll();
    if (viewState) viewState.layoutType = next;
    toast(tr('ui.editor.switched.to.the.value1.bedroom.planning.goal', { value1: next }));
    return true;
  } catch (error) {
    console.error('Could not switch layout', error);
    replaceProject(previous);
    restoreArchitecture(state.architecture);
    setPlanBounds(state.layoutType);
    fitView();
    renderAll();
    toast(tr('ui.editor.could.not.switch.layout.previous.design.restored'));
    return false;
  }
}
$<HTMLSelectElement>('#layoutType').addEventListener('change', (e) => {
  try {
    if (!switchRoomLayout((e.target as HTMLSelectElement).value))
      (e.target as HTMLSelectElement).value = state.layoutType;
  } catch (error) {
    console.error('Layout switch failed', error);
    (e.target as HTMLSelectElement).value = state.layoutType;
    toast(tr('ui.editor.layout.switch.failed.check.the.console'));
  }
});

$('#splitWall').onclick = splitSelectedWall;
completeCatalog();
applyStaticLang();
syncFullscreen();
if (viewState) {
  viewState.language = LANG;
  viewState.layoutType = state.layoutType;
}
buildDefs();
if (!readOnly) buildLib();
renderOpenings();
renderDims();
$('#tip').textContent = TIPS()['2d'];
observeSelects($('#panel'));
fitView();
renderAll();

function wallHeightOf(w: LegacyWall): number | undefined {
  return wallSegmentOf(w)?.height;
}
export {
  setActiveLevel,
  printSource,
  nm as roomLabel,
  wallHeightOf,
  ANGLED_WALLS,
  R,
  entry,
  WALLS,
  WINS,
  DOORS,
  SLIDES,
  ROOMS,
  tr,
  nm,
  COARSE,
  TAP,
  $,
  state,
  ui,
  view,
  snap,
  commit,
  cancelCommand,
  getF,
  area,
  ln,
  renderAll,
  esc,
  drawer,
  closeDrawers,
  near,
  select,
  snapMove,
  drag,
  download,
};

document.querySelectorAll<HTMLElement>('[data-furn-arrange]').forEach((button) => {
  button.addEventListener('click', () =>
    applyFurnitureArrangement(button.dataset.furnArrange as AlignMode | DistributeMode),
  );
});
document.querySelectorAll<HTMLElement>('[data-furn-group]').forEach((button) =>
  button.addEventListener('click', () => {
    if (button.dataset.furnGroup === 'create') groupFurnitureSelection();
    else ungroupFurnitureSelection();
  }),
);

const furnitureRotationDialog = document.getElementById(
  'rotateFurnitureDialog',
) as HTMLDialogElement;
const furnitureRotationForm = document.getElementById(
  'rotateFurnitureForm',
) as HTMLFormElement | null;
const furnitureRotationInput = document.getElementById('rotateFurnitureAngle') as HTMLInputElement;
const furnitureRotationError = document.getElementById('rotateFurnitureError') as HTMLElement;
document
  .getElementById('cancelFurnitureRotation')
  ?.addEventListener('click', () => furnitureRotationDialog.close());
furnitureRotationForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  const degrees = Number(furnitureRotationInput.value);
  if (furnitureRotationInput.value.trim() === '' || !Number.isFinite(degrees)) {
    furnitureRotationError.hidden = false;
    furnitureRotationInput.focus();
    return;
  }
  furnitureRotationError.hidden = true;
  furnitureRotationDialog.close();
  rotateFurnitureSelection(degrees);
});
document.querySelectorAll<HTMLElement>('[data-furn-rotate]').forEach((button) =>
  button.addEventListener('click', () => {
    if (button.dataset.furnRotate === 'custom') {
      if (!selectedFurniture().length) {
        toast(tr('ui.editor.please.select.furniture.first'));
        return;
      }
      furnitureRotationInput.value = '45';
      furnitureRotationError.hidden = true;
      furnitureRotationDialog.showModal();
      furnitureRotationInput.focus();
      furnitureRotationInput.select();
      return;
    }
    rotateFurnitureSelection(Number(button.dataset.furnRotate));
  }),
);

if (!readOnly)
  refreshModelCatalog(LIB)
    .then(buildLib)
    .catch((e) => console.warn('GLB Could not load model library', e));

window.addEventListener('floorplan:studio-restore', (event) => {
  const next = (event as CustomEvent<{ project?: Partial<Project> }>).detail?.project;
  if (!next || !Array.isArray(next.furniture) || !next.architecture || !next.rooms) return;
  const before = snap();
  try {
    replaceProject(JSON.parse(JSON.stringify(next)));
    if (!restoreArchitecture(state.architecture)) applyLayoutGeometry(state.layoutType);
    ui.sel = null;
    commit(before, 'restore-design-version');
    renderAll();
    const layoutSelect = document.getElementById('layoutType') as HTMLSelectElement | null;
    if (layoutSelect) layoutSelect.value = state.layoutType;
  } catch (err) {
    console.error('Could not restore design version', err);
    replaceProject(JSON.parse(before));
    restoreArchitecture(state.architecture);
    renderAll();
  }
});
window.addEventListener('floorplan:storage-error', (event) => {
  toast(
    (event as CustomEvent<{ message?: string }>).detail?.message ||
      tr('ui.editor.save.failed.please.export.a.backup'),
  );
});

const prepareRender = createRenderCapture({
  getProject: () => state,
  getSelectedRoomId: () => (ui.sel?.kind === 'room' ? ui.sel.id : null),
  isBusy: () => !!drag || !!libDrag || switching || !!sceneController?.editing(),
  materials: MATS,
  catalog,
});
const editorApi = createEditorApi({
  getState: () => state,
  getRevision: () => projectStore.revision,
  getCatalog: () => catalog,
  materials: MATS,
  transact: (next, label) =>
    mutate(() => {
      replaceProject(next);
      restoreArchitecture(state.architecture);
      validateSel();
    }, label) as boolean,
  undo,
  isBusy: (origin) =>
    !!drag ||
    !!libDrag ||
    switching ||
    (origin !== 'user' && isManualInteraction()) ||
    !!sceneController?.editing(),
  flush: flushProjectBackups,
  capture: async () => {
    if (focus3D()) return sceneController!.capture();
    const { capturePlan } = await import('../services/capturePlan.ts');
    return capturePlan(svg);
  },
  prepareRender,
  setView,
  onProposalsChange: (proposals) =>
    window.dispatchEvent(new CustomEvent('floorplan:proposals-change', { detail: proposals })),
  label: sourceEnglish,
  translate: englishText,
});
const {
  review_proposal: reviewProposal,
  withdraw_proposal: withdrawProposal,
  close_proposals: closeProposals,
  ...agentTools
} = editorApi;
function newProjectFromLayout(type?: string): Project {
  const project = JSON.parse(
    JSON.stringify(makeState(LAYOUT_GUIDES[type as string] ? type! : 'empty')),
  );
  if (!restoreArchitecture(state.architecture)) applyLayoutGeometry(state.layoutType);
  setPlanBounds(state.layoutType);
  return project;
}
if (!readOnly)
  registerEditorApi({
    ...agentTools,
    ...createPlanTools({
      isBusy: () =>
        !!drag || !!libDrag || switching || isManualInteraction() || !!sceneController?.editing(),
      getRevision: () => projectStore.revision,
      newProjectFromLayout,
    }),
  });
let focusTimer: ReturnType<typeof setTimeout> | undefined,
  focusRequest = 0;
async function focusPlanPoint({
  levelId = null,
  furnitureIds = [],
  roomId = null,
  at = null,
  inset = {},
  select: choose = true,
  rings = false,
  referencePoint = false,
  duration = 1800,
}: FocusOptions = {}): Promise<void> {
  const request = ++focusRequest;
  if (is3D()) await setView('2d');
  if (request !== focusRequest) return;
  if (levelId && !setActiveLevel(levelId)) return;
  const items = furnitureIds.map((id) => getF(id)).filter(Boolean) as Furniture[];
  const f = items[0];
  const room = roomId ? ROOMS.find((r) => r.id === roomId) : null;
  if (f && choose) select({ kind: 'furn', id: f.id });
  else if (room && choose) select({ kind: 'room', id: room.id });
  let box: number[] | null = null;
  if (f) {
    const boxes = items.map((item) => {
      const radius = Math.hypot(item.w, item.d) / 2;
      return [item.cx - radius, item.cy - radius, item.cx + radius, item.cy + radius];
    });
    box = [
      Math.min(...boxes.map((b) => b[0])),
      Math.min(...boxes.map((b) => b[1])),
      Math.max(...boxes.map((b) => b[2])),
      Math.max(...boxes.map((b) => b[3])),
    ];
  } else if (room?.poly?.length) {
    const xs = room.poly.map((p) => p[0]),
      ys = room.poly.map((p) => p[1]);
    box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  } else if (Array.isArray(at) && at.every(Number.isFinite))
    box = [at[0] - 300, at[1] - 300, at[0] + 300, at[1] + 300];
  if (box) {
    const pad = (value: unknown): number => Math.max(0, Number(value) || 0);
    const W = svg.clientWidth,
      H = svg.clientHeight,
      left = pad(inset.left),
      right = pad(inset.right),
      top = pad(inset.top),
      bottom = pad(inset.bottom);
    const visibleW = Math.max(80, W - left - right),
      visibleH = Math.max(80, H - top - bottom);
    const width = box[2] - box[0],
      height = box[3] - box[1];
    const fits = Math.min((visibleW * 0.8) / width, (visibleH * 0.8) / height);
    if (fits < view.s) view.s = Math.max(0.005, fits);
    const [x, y] =
      Array.isArray(at) && !f && !room ? at : [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    view.x0 = x - (left + visibleW / 2) / view.s;
    view.y0 = y - (top + visibleH / 2) / view.s;
    applyView();
    const ring = $('#gFocus');
    const margin = 10 / view.s;
    const fade = `<animate attributeName="opacity" values="0;1;1;0" keyTimes="${rings ? '0;0.08;0.85;1' : '0;0.15;0.75;1'}" dur="${duration / 1000}s" fill="freeze"/>`;
    ring.innerHTML =
      referencePoint && at
        ? `<g data-wall-photo-position fill="none" stroke="#e8492b" stroke-width="${2 / view.s}"><circle cx="${at[0]}" cy="${at[1]}" r="${10 / view.s}" fill="#fdf1ec"/><circle cx="${at[0]}" cy="${at[1]}" r="${2 / view.s}" fill="#e8492b"/>${fade}</g>`
        : rings && items.length
          ? `<g data-focus-rings>${items
              .map(
                (item) =>
                  `<circle cx="${item.cx}" cy="${item.cy}" r="${Math.max(Math.hypot(item.w, item.d) / 2 + 60, 16 / view.s)}" fill="rgb(232 73 43 / 0.1)" stroke="#e8492b" stroke-width="${2 / view.s}"/>`,
              )
              .join('')}${fade}</g>`
          : `<rect x="${box[0] - margin}" y="${box[1] - margin}" width="${width + margin * 2}" height="${height + margin * 2}" rx="${14 / view.s}" fill="rgb(232 73 43 / 0.07)" stroke="#e8492b" stroke-width="${2 / view.s}">${fade}</rect>`;
    clearTimeout(focusTimer);
    focusTimer = setTimeout(() => (ring.innerHTML = ''), duration + 100);
  }
  renderAll();
}

async function focusNoteTarget(
  target: NoteTarget | undefined,
  inset?: ViewInset,
  wallPhoto?: Parameters<TargetResolver>[1],
): Promise<void> {
  if (!target) return;
  const object = createTargetResolver(state)(target, wallPhoto);
  if (!object.exists) return;
  const levelId = object.levelId;
  if (target.kind === 'furniture')
    return focusPlanPoint({ levelId, furnitureIds: [target.id], inset });
  if (target.kind === 'room') return focusPlanPoint({ levelId, roomId: target.id, inset });
  if (target.kind !== 'wall' || !object.position) return;
  await focusPlanPoint({
    levelId,
    at: [object.position.x, object.position.y],
    inset,
    referencePoint: object.wallPhotoState === 'matched' && wallPhoto!.reference.offsetMm != null,
  });
  const angled = ANGLED_WALLS.findIndex((wall) => wall.id === target.id);
  const index = WALLS.findIndex((wall) => wallSegmentOf(wall)?.id === target.id);
  if (angled >= 0) select({ kind: 'angledWall', index: angled });
  else if (index >= 0) select({ kind: 'wall', index });
}

if (readOnly) {
  registerEditorHost({ setView, setActiveLevel });
} else
  registerEditorHost({
    focusNote: focusNoteTarget,
    getSelection: selectedIds,
    applyBatch: (input, meta = { origin: 'user' }) => editorApi.apply_batch(input, meta),
    getInsights: () => editorApi.get_insights(),
    proposeBatch: (input, meta) => editorApi.propose_batch(input, meta),
    reviewProposal,
    withdrawProposal,
    focus: focusPlanPoint,
    getEstimate: (input) => editorApi.get_estimate(input),
    checkReplacementFit: (input) => editorApi.check_replacement_fit(input),
    getProject: () => JSON.parse(JSON.stringify(state)),
    getRevision: () => projectStore.revision,
    isBusy: () => !!drag || !!libDrag || switching || !!sceneController?.editing(),
    openProject: (value, { keepLevel = false } = {}) => {
      const incoming = sanitizeProjectStrings(JSON.parse(JSON.stringify(value))) as Project,
        current = activeLevelId(state);
      if (
        keepLevel &&
        current !== activeLevelId(incoming) &&
        projectLevels(incoming).some((level) => level.id === current)
      )
        swapActiveLevel(incoming, current);
      const next = fixState(validateProject(incoming));
      closeProposals();
      setTool(
        ['wall', 'measure', 'measureArea', 'floorOutline'].includes(ui.tool) ? 'select' : ui.tool,
      );
      replaceProject(next);
      if (!restoreArchitecture(state.architecture)) applyLayoutGeometry(state.layoutType);
      setPlanBounds(state.layoutType);
      ui.sel = null;
      selectionManager.clear?.();
      multiFurniture.clear();
      clearFurnitureGuides();
      history.clear();
      svgRenderer.invalidate();
      if (!keepLevel) fitView();
      save();
      renderAll();
      window.dispatchEvent(
        new CustomEvent('floorplan:project-change', {
          detail: {
            changed: true,
            type: 'open',
            revision: projectStore.revision,
            layoutType: state.layoutType,
          },
        }),
      );
    },
    newProjectFromLayout,
    replace: (value, label = 'host-project-update') => {
      const next = validateProject(value),
        current = activeLevelId(state);
      if (
        current !== activeLevelId(next) &&
        projectLevels(next).some((level) => level.id === current)
      )
        swapActiveLevel(next, current);
      mutate(() => {
        replaceProject(fixState(next));
        restoreArchitecture(state.architecture);
        validateSel();
      }, label);
    },
    flush: flushProjectBackups,
    setView,
    setActiveLevel,
    getLevels: () => levelStack(state),
    prepareRender,
    frameCapture: async ({ roomId = null } = {}) => {
      if (focus3D()) return (await ensureScene())!.frameCapture({ roomId });
      return frameCapture2D(roomId);
    },
    captureLabels: async () =>
      focus3D() ? (await ensureScene())!.captureLabelReport() : lastCaptureLabelReport,
    capture: async () => {
      if (focus3D()) return sceneController!.capture();
      const { capturePlan } = await import('../services/capturePlan.ts');
      return capturePlan(svg);
    },
  });
