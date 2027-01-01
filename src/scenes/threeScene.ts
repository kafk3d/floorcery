import type { StairFurniture } from '../furniture/models/stairSpec.ts';
import type {
  CameraView,
  CaptureLabelReport,
  MeasuredObject,
  MeasuredView,
  ObservedObject,
  RenderShotOptions,
  RenderShotResult,
} from '../services/sceneController.ts';
import type { LibraryItem, Material } from '../types/catalog.ts';
import type {
  Architecture,
  FloorLayout,
  Furniture,
  FurniturePatch,
  LegacyWall,
  Pair,
  Point,
  Polygon,
  Project,
  Rect,
  Site,
  Wall,
} from '../types/project.ts';
import { showsCounterFixtures, sinkTapPath } from '../models/counterFixtures.ts';
import { builtinExtras, builtinExtrasKey } from '../models/builtinExtras.ts';
import { furnitureKey } from '../models/furnitureKey.ts';
import { daylitRooms } from '../architecture/core/daylitRooms.ts';
import { roomSeamQuads } from '../architecture/core/roomSeams.ts';
import { isBalcony } from '../insights/roomUse.ts';
import { MATS } from '../data/catalog.ts';
import bundledMaterials from '../catalog/bundledMaterials.json' with { type: 'json' };
import { buildExpandedFurniture } from '../furniture/models/expandedFurniture.ts';
import { fitFurnitureModel } from '../furniture/models/fitModel.ts';
import { isSizePreset } from '../data/furnitureSizePresets.ts';
import {
  bundledVariant,
  loadBundledFurniture,
  releaseBundledInstance,
} from '../furniture/models/bundledModels.ts';
import { defaultFinishes } from '../materials/projectFinishes.ts';
import {
  applyFurnitureProperties,
  elevationRange,
  furnitureHeight,
} from '../models/furnitureSpec.ts';
import { projectCeilingHeight } from '../architecture/core/projectHeights.ts';
import { rectWallCorners, openingRects } from '../architecture/core/cornerEngine.ts';
import { wallOutlines, type WallOutline } from '../architecture/core/wallOutline.ts';
import {
  allFurniture,
  levelContent,
  levelProject,
  levelStack,
  levelVoids,
} from '../architecture/core/levels.ts';
import { lightCircuits, switchBeside } from '../furniture/models/lightCircuits.ts';
import { serviceMounting } from '../furniture/models/serviceTypes.ts';
import { wallBlocker, type LampBlocker } from '../architecture/core/lampReach.ts';
import { nextFrame } from './framePace.ts';
import { blockLamps, castLampShadows, prepareLampShadows, warmLampShadows } from './lampShadows.ts';
import { isStair, stairHeightAt, stairSpec } from '../furniture/models/stairSpec.ts';
import { convexIntersection, polygonArea } from '../architecture/core/polygonClip.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  legacyWallToSegment,
  normalizeArchitecture,
  signatureOfWall,
} from '../architecture/adapters/legacyLayoutAdapter.ts';
import {
  isSwingDoor,
  isWalkThrough,
  openingLeaves,
  solidSpans,
} from '../architecture/core/walkOpenings.ts';
import { railingHeight, railingParts } from '../architecture/core/railing.ts';
import { doorTop } from '../architecture/core/doorHeight.ts';
import { doorSwing } from '../architecture/core/doorSwing.ts';
import {
  doorPane,
  hasDoorGlass,
  placedLeafHeight,
  type DoorPane,
} from '../architecture/core/doorGlass.ts';
import { levelState } from '../stores/levelState.ts';
import { normalLayout } from '../catalog/flooring.ts';
import { plankPatternId, plankTile, shadeColor } from '../materials/plankLayout.ts';
import { watch } from 'vue';
import { authorizeExport } from '../services/exportAccess.ts';
import { loadCustomFurniture } from '../furniture/models/modelLoader.ts';
import { wallCentreLines, openingInterval } from '../architecture/core/openingPlacement.ts';
import {
  windowSpec,
  windowInfill,
  interiorSign,
  sillBoardRects,
  isStandardWindow,
  isBayWindow,
} from '../architecture/core/windowSpec.ts';
import { registerScene } from '../services/sceneController.ts';
import { sunAt } from '../services/solarPosition.ts';
import { editorPreferences } from '../services/editorPreferences.ts';
import {
  ANGLED_WALLS,
  R,
  entry,
  WALLS,
  wallHeightOf,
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
  cancelCommand as cancelDrag,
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
  setActiveLevel,
} from '../editor/planEditor.ts';
import { viewState } from '../stores/viewState.ts';
import { polylabel } from '../editor/planAnnotations.ts';
import { planBounds, isoFrame, topFrame, walkStart } from './cameraPoses.ts';
import { areaShort } from '../editor/planMetrics.ts';

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { ambientOcclusion } from './ambientOcclusion.ts';

type SunStudy = { date: string; minutes: number; site: Site };
type StudyRestore = { cut: number };
type SceneLeaf = {
  node: THREE.Object3D;
  axis: 'turn' | 'slide';
  closed: number;
  opened: number;
  from: number;
  to: number;
  open: boolean;
  cur: number;
  pane?: DoorPane;
};
type SceneDoor = { id?: string; top: number; leaves: SceneLeaf[] };
type SceneCollider = [number, number, number, number, number, lightOver?: number];
type LightGap = { low?: number; high: number };
type SceneHit = {
  fid?: string;
  initialWindow?: number;
  initialDoor?: number;
  door?: SceneDoor;
  dist?: number;
  room?: string;
};
type SceneTween = {
  t0: number;
  dur: number;
  fn: (t: number) => void;
  res: (value?: unknown) => void;
};
type ScenePose = { t: THREE.Vector3; p: THREE.Vector3 };
type SceneFly = { t0: number; dur: number; A: ScenePose; B: ScenePose };
type SceneDrag = {
  id: string;
  pid: number;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  before: ReturnType<typeof snap>;
  moved: boolean;
};
type SceneLook = { id: number; x: number; y: number };
type FloorTexture = { sx: number; sy: number; base: string; grout?: string; rough: number };
type FloorMaterial = Material & {
  pattern?: string;
  assetKey?: string;
  sx?: number;
  sy?: number;
  rough?: number;
};
type PlankMaterial = FloorMaterial & { sx: number; sy: number; rough: number };
type MatArg = THREE.Material | string;

const stage = $('#stage') as HTMLElement,
  host = $('#view3d') as HTMLElement;
const OX = 6000,
  OY = 5300,
  H = 2.8,
  FOV = 45;
const wx = (x: number): number => (x - OX) / 1000,
  wz = (y: number): number => (y - OY) / 1000,
  M = (v: number): number => v / 1000;
const SW = (): number => host.clientWidth || stage.clientWidth,
  SH = (): number => host.clientHeight || stage.clientHeight;
const opt = { cut: 2.8, furn: true, labels: true, night: false, hour: 10, mode: 'orbit' };
let study: SunStudy | null = null,
  studyRestore: StudyRestore | null = null,
  sunPathG: THREE.Group | null = null,
  sunPathKey = '';
const studio: {
  tool: 'translate' | 'rotate' | 'scale' | 'off';
  quality: 'low' | 'medium' | 'high';
  lighting: 'day' | 'evening' | 'night';
  wallColor: string;
} = { tool: 'translate', quality: 'medium', lighting: 'day', wallColor: '#f4eee5' };
let transform: TransformControls | null = null,
  transformBase = 0,
  transformBefore: ReturnType<typeof snap> | null = null,
  transformFid: string | null = null;

let inited = false,
  active = false,
  raf = 0,
  anim: SceneTween | null = null,
  fly: SceneFly | null = null;
let renderDirty = true;
let renderer!: THREE.WebGLRenderer,
  labelRenderer!: CSS2DRenderer,
  scene!: THREE.Scene,
  camera!: THREE.PerspectiveCamera,
  orbit!: OrbitControls,
  walkCtl!: PointerLockControls,
  hemi!: THREE.HemisphereLight,
  sun!: THREE.DirectionalLight,
  ground!: THREE.Mesh,
  glassMat!: THREE.MeshPhysicalMaterial,
  wallMat!: THREE.MeshStandardMaterial,
  capMat!: THREE.MeshStandardMaterial,
  frameMat!: THREE.MeshStandardMaterial,
  hdEdgeMat!: THREE.LineBasicMaterial;
let archFloor!: THREE.Group,
  archUp!: THREE.Group,
  levelsG!: THREE.Group,
  furnG!: THREE.Group,
  labelG!: THREE.Group,
  lampG!: THREE.Group,
  colliders: SceneCollider[] = [],
  lampWalls: LampBlocker[] = [],
  lintels: LampBlocker[] = [],
  selKey: string | null = null,
  selHelper: THREE.BoxHelper | null = null;
let sigArch = '',
  sigFurn = '',
  sigLabels = '',
  grow = 1,
  furnGrow = 1;
const doors: SceneDoor[] = [],
  keys: Record<string, boolean> = {};

function init() {
  if (inited) return;
  inited = true;
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(SW(), SH());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.prepend(renderer.domElement);
  labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(SW(), SH());
  Object.assign(labelRenderer.domElement.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
  });
  host.appendChild(labelRenderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(FOV, SW() / SH(), 0.05, 300);
  orbit = new OrbitControls(camera, renderer.domElement);
  orbit.addEventListener('change', () => {
    renderDirty = true;
  });
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 1.5;
  orbit.maxDistance = 45;
  transform = new TransformControls(camera, renderer.domElement);
  transform.setSize(0.85);
  transform.setTranslationSnap(0.05);
  transform.setRotationSnap(Math.PI / 12);
  transform.addEventListener('dragging-changed', (e) => {
    orbit.enabled = !e.value;
    if (e.value) {
      transformBefore = snap();
      transformBase = transform!.object?.position.y || 0;
    } else if (transformBefore) {
      const before = transformBefore;
      transformBefore = null;
      const f = getF(transformFid);
      const obj = transform!.object;
      if (f && obj) {
        if (studio.tool === 'translate') {
          f.cx = Math.round(obj.position.x * 1000 + OX);
          f.cy = Math.round(obj.position.z * 1000 + OY);
          const ceilingHeight = projectCeilingHeight(state.architecture, state.demolished),
            elevation = elevationRange(f, ceilingHeight),
            lift = Math.round((obj.position.y - transformBase) * 1000);
          if (elevation && lift)
            applyFurnitureProperties(f, { elev: elevation.value + lift }, { ceilingHeight });
        }
        if (studio.tool === 'rotate') {
          f.rot = ((Math.round((-obj.rotation.y * 180) / Math.PI) % 360) + 360) % 360;
        }
        if (studio.tool === 'scale') {
          f.w = Math.max(100, Math.round(f.w * obj.scale.x));
          f.d = Math.max(100, Math.round(f.d * obj.scale.z));
          obj.scale.set(1, 1, 1);
        }
        commit(before, 'furniture-3d-gizmo');
        sync(true);
      }
    }
  });
  transform.addEventListener('objectChange', () => {
    const f = getF(transformFid),
      obj = transform!.object;
    if (f && obj && studio.tool === 'translate') {
      const elevation = elevationRange(
        f,
        projectCeilingHeight(state.architecture, state.demolished),
      );
      if (elevation)
        obj.position.y = THREE.MathUtils.clamp(
          obj.position.y,
          transformBase - M(elevation.value),
          transformBase + M(elevation.max - elevation.value),
        );
    }
    renderDirty = true;
    if (selHelper) selHelper.update();
  });
  scene.add(
    typeof transform.getHelper === 'function'
      ? transform.getHelper()
      : (transform as unknown as THREE.Object3D),
  );
  window.addEventListener('floorplan:studio-3d', ((e: CustomEvent) => {
    const next = e.detail || {};
    Object.assign(studio, next);
    if (!inited) return;
    transform!.setMode(studio.tool === 'off' ? 'translate' : studio.tool);
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        studio.quality === 'low' ? 1 : studio.quality === 'medium' ? 1.5 : 2,
      ),
    );
    renderer.shadowMap.enabled = studio.quality !== 'low';
    sun.shadow.mapSize.setScalar(
      studio.quality === 'high' ? 4096 : studio.quality === 'medium' ? 2048 : 1024,
    );
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    sun.shadow.needsUpdate = true;
    opt.night = studio.lighting === 'night';
    opt.hour = studio.lighting === 'evening' ? 17 : 10;
    wallMat.color.set(state.finishes?.wallColor || studio.wallColor);
    applyLight();
    updateSel();
  }) as EventListener);
  walkCtl = new PointerLockControls(camera, document.body);
  walkCtl.addEventListener('lock', () => {
    $('#walkOverlay').style.display = 'none';
    $('#cross').style.display = 'block';
  });
  walkCtl.addEventListener('unlock', () => {
    if (opt.mode === 'walk') {
      $('#walkOverlay').style.display = 'flex';
      $('#cross').style.display = 'none';
    }
  });

  hemi = new THREE.HemisphereLight(0xfff8ee, 0xb9a88f, 1.1);
  sun = new THREE.DirectionalLight(0xfff1dd, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(COARSE ? 1024 : 2048);
  Object.assign(sun.shadow.camera, {
    left: -11,
    right: 11,
    top: 11,
    bottom: -11,
    near: 1,
    far: 60,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  ground = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.015;
  ground.receiveShadow = true;
  scene.add(hemi, sun, sun.target, ground);
  scene.onBeforeRender = castLampShadows;
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    renderDirty = true;
  });

  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  drawOccluded = ambientOcclusion(renderer, scene, camera);
  glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfe6ef,
    roughness: 0.05,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  wallMat = mat('#f4eee5', { roughness: 0.92 });
  capMat = mat('#3f3c38', { roughness: 0.9 });
  frameMat = mat('#5c5750', { roughness: 0.5, metalness: 0.4 });
  hdEdgeMat = new THREE.LineBasicMaterial({ color: 0x3d3024, transparent: true, opacity: 0.72 });

  archFloor = new THREE.Group();
  archUp = new THREE.Group();
  furnG = new THREE.Group();
  labelG = new THREE.Group();
  lampG = new THREE.Group();
  levelsG = new THREE.Group();
  scene.add(archFloor, archUp, levelsG, furnG, labelG, lampG);

  applyRenderStyle3D();

  const cv = renderer.domElement;
  let downAt: [number, number] | null = null,
    look: SceneLook | null = null;
  cv.addEventListener('pointerdown', (e: PointerEvent) => {
    downAt = [e.clientX, e.clientY];
    closeDrawers();
    if (touchWalk && !look) {
      look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      cv.setPointerCapture(e.pointerId);
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!look || e.pointerId !== look.id) return;
    lookBy(e.clientX - look.x, e.clientY - look.y);
    look.x = e.clientX;
    look.y = e.clientY;
  });
  cv.addEventListener('pointercancel', (e) => {
    if (look?.id === e.pointerId) look = null;
  });

  let fdrag: SceneDrag | null = null;
  host.addEventListener(
    'pointerdown',
    (e) => {
      if (
        viewState.readOnly ||
        studio.tool !== 'off' ||
        e.target !== cv ||
        !e.isPrimary ||
        anim ||
        opt.mode !== 'orbit' ||
        ui.sel?.kind !== 'furn'
      )
        return;
      const h = pick(e),
        f = h?.fid === ui.sel.id && getF(h.fid),
        g = f && groundAt(e.clientX, e.clientY);
      if (!g) return;
      fdrag = {
        id: f.id,
        pid: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        ox: g.x - f.cx,
        oy: g.y - f.cy,
        before: snap(),
        moved: false,
      };
      orbit.enabled = false;
      fly = null;
      cv.setPointerCapture(e.pointerId);
    },
    true,
  );
  cv.addEventListener('pointermove', (e) => {
    if (!fdrag || e.pointerId !== fdrag.pid) return;
    if (!fdrag.moved && Math.hypot(e.clientX - fdrag.sx, e.clientY - fdrag.sy) < TAP) return;
    const f = getF(fdrag.id),
      g = groundAt(e.clientX, e.clientY);
    if (!f || !g) return;
    fdrag.moved = true;
    cv.style.cursor = 'grabbing';
    [f.cx, f.cy] = snapMove(f, g.x - fdrag.ox, g.y - fdrag.oy);
    furnG.children
      .find((o) => o.userData.fid === f.id)
      ?.position.set(wx(f.cx), bayCushionHeightOffset(f), wz(f.cy));
  });
  const endF = (e: PointerEvent) => {
    if (!fdrag || e.pointerId !== fdrag.pid) return;
    const d = fdrag;
    fdrag = null;
    orbit.enabled = true;
    cv.style.cursor = '';
    if (e.type === 'pointercancel') {
      cancelDrag(d.before);
    } else if (d.moved) {
      commit(d.before, 'furniture-3d-drag');
    }
  };
  cv.addEventListener('pointerup', endF);
  cv.addEventListener('pointercancel', endF);

  cv.addEventListener('pointerup', (e) => {
    const tap = downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) <= TAP;
    if (look?.id === e.pointerId) {
      look = null;
      if (tap) {
        useAimed(e, 3.5);
      }
      return;
    }
    if (anim || opt.mode !== 'orbit' || !tap) return;
    if (viewState.readOnly) {
      useAimed(e);
      return;
    }
    const h = pick(e);
    if (h?.initialWindow !== undefined) select({ kind: 'window', index: h.initialWindow });
    else if (h?.initialDoor !== undefined) select({ kind: 'door', index: h.initialDoor });
    else if (h?.fid) select({ kind: 'furn', id: h.fid });
    else if (h?.room) select({ kind: 'room', id: h.room });
    else select(null);
  });
  new ResizeObserver(() => {
    renderer.setSize(SW(), SH());
    labelRenderer.setSize(SW(), SH());
    camera.aspect = SW() / SH();
    camera.updateProjectionMatrix();
    renderDirty = true;
  }).observe(host);
  bindUI();
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
const ceilingMats = new Map<THREE.MeshStandardMaterial, boolean>();
function ceilingMaterial(
  color: THREE.ColorRepresentation,
  daylit: boolean,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1, emissive: color });
  ceilingMats.set(m, daylit);
  return m;
}
let envTex: THREE.Texture | null = null,
  daylight = 0.5;
const dimmed = (): boolean => inited && Boolean(study || opt.night);
function dimMaterial(m: THREE.MeshStandardMaterial): void {
  const { env, daylit } = m.userData,
    dim = (share: number): number => (dimmed() ? hemi.intensity * share : 1);
  if (m.envMap && env) m.envMapIntensity = env * dim(m.metalness < 0.5 ? 0.12 : 0.25);
  if (daylit) m.emissiveIntensity = daylit * dim(0.12);
}
function mat(
  color: string,
  o: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });

    if (envTex && (m.metalness > 0 || m.roughness < 0.4)) {
      m.envMap = envTex;
      m.userData.env = m.metalness > 0.5 ? 1 : 0.5;
    }
    dimMaterial(m);
    matCache.set(key, m);
  }
  return matCache.get(key)!;
}
function rng(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rgbK = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number): number => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

const TEX: Record<string, FloorTexture> = {
  wood: { sx: 1.8, sy: 0.36, base: '#eedecb', rough: 0.55 },
  walnut: { sx: 1.8, sy: 0.36, base: '#bda188', rough: 0.5 },
  tile800: { sx: 0.8, sy: 0.8, base: '#f6f3ed', grout: '#e5decb', rough: 0.3 },
  tile600: { sx: 0.6, sy: 0.6, base: '#eef1ef', grout: '#d8dedb', rough: 0.35 },
  antislip: { sx: 0.3, sy: 0.3, base: '#e5ebea', grout: '#cbd3d1', rough: 0.8 },
  marble: { sx: 1.2, sy: 1.2, base: '#faf8f5', grout: '#e8e3d8', rough: 0.18 },
  terrazzo: { sx: 0.5, sy: 0.5, base: '#ece5da', rough: 0.4 },
  carpet: { sx: 0.3, sy: 0.3, base: '#d9d4cc', rough: 1 },
};
const floorMats: Record<string, THREE.MeshStandardMaterial> = {};
const pendingSurfaceAssets = new Set<Promise<unknown>>(),
  pendingFurnitureAssets = new Set<Promise<unknown>>();
async function waitForSceneAssets() {
  while (pendingSurfaceAssets.size || pendingFurnitureAssets.size)
    await Promise.allSettled([...pendingSurfaceAssets, ...pendingFurnitureAssets]);
}
function plankMat(
  kind: string,
  material: PlankMaterial,
  layout: Partial<FloorLayout> | null | undefined,
): THREE.MeshStandardMaterial {
  const { angle } = normalLayout(layout),
    key = `${kind}|${plankPatternId(kind, layout)}`;
  if (floorMats[key]) return floorMats[key];
  const tile = plankTile(
      { length: Math.round(material.sx * 1000), width: Math.round(material.sy * 1000) },
      layout,
    ),
    scale = 1024 / tile.width,
    cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = Math.max(8, Math.round(tile.height * scale));
  const g = cv.getContext('2d') as CanvasRenderingContext2D,
    R = rng(kind.length * 131 + tile.height);
  for (const board of tile.boards) {
    const x = board.x * scale,
      y = board.y * scale,
      w = board.w * scale,
      h = board.h * scale,
      tone = shadeColor(material.sw, board.shade);
    g.fillStyle = tone;
    g.fillRect(x, y, w, h);
    g.strokeStyle = shadeColor(material.sw, board.shade * 0.86);
    g.globalAlpha = 0.3;
    g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      const line = y + 3 + R() * (h - 6);
      g.beginPath();
      g.moveTo(x, line);
      for (let px = x; px <= x + w; px += 32) g.lineTo(px, line + Math.sin(px * 0.03 + k) * 1.6);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = shadeColor(material.sw, 0.6);
    g.fillRect(x, y, w, 1.2);
    g.fillRect(x + w - 1, y, 1.2, h);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1000 / tile.width, 1000 / tile.height);
  t.rotation = (-angle * Math.PI) / 180;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return (floorMats[key] = new THREE.MeshStandardMaterial({ map: t, roughness: material.rough }));
}
type BundledMaterialEntry = { maps: Record<string, { file: string }> };

function floorMat(kind: string, layout?: Partial<FloorLayout> | null): THREE.MeshStandardMaterial {
  if (
    (MATS[kind] as FloorMaterial | undefined)?.pattern === 'plank' &&
    editorPreferences.renderStyle !== 'handDrawn'
  )
    return plankMat(kind, MATS[kind] as PlankMaterial, layout);
  if (floorMats[kind]) return floorMats[kind];
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  const material = MATS[kind] as FloorMaterial | undefined,
    pattern = material?.pattern || kind;
  const s = material?.pattern
      ? {
          sx: material.sx!,
          sy: material.sy!,
          base: material.sw,
          rough: material.rough!,
          grout: pattern === 'grass' ? undefined : '#bcb9af',
        }
      : TEX[kind] || TEX.tile800,
    R = rng(kind.length * 977 + 13),
    cv = document.createElement('canvas');
  const wood = pattern === 'wood' || pattern === 'walnut' || pattern === 'plank';
  if (isHand && wood && material?.assetKey) s.sy = 0.36;
  cv.width = wood ? 1024 : 512;
  cv.height = wood ? 205 : 512;
  const g = cv.getContext('2d') as CanvasRenderingContext2D,
    W = cv.width,
    Hh = cv.height;
  const baseColor = isHand
    ? wood
      ? kind === 'walnut'
        ? '#a5866d'
        : '#e6d5bf'
      : kind === 'carpet'
        ? '#dfd6c8'
        : '#f5eee3'
    : s.base;
  g.fillStyle = baseColor;
  g.fillRect(0, 0, W, Hh);
  if (wood) {
    const rowH = Hh / 2,
      joints = [[(W * 2) / 3], [W / 3]];
    for (let r = 0; r < 2; r++) {
      let x0 = 0;
      [...joints[r], W].forEach((x1) => {
        g.fillStyle = rgbK(baseColor, 0.9 + R() * 0.2);
        g.fillRect(x0, r * rowH, x1 - x0, rowH);
        g.strokeStyle = rgbK(baseColor, 0.8);
        g.globalAlpha = 0.35;
        g.lineWidth = 1.2;
        for (let k = 0; k < 7; k++) {
          const y = r * rowH + 6 + R() * (rowH - 12);
          g.beginPath();
          g.moveTo(x0, y);
          for (let x = x0; x <= x1; x += 40) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 2.5);
          g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = rgbK(baseColor, 0.62);
        g.fillRect(x1 - 1.5, r * rowH, 3, rowH);
        x0 = x1;
      });
      g.fillStyle = rgbK(baseColor, 0.62);
      g.fillRect(0, r * rowH, W, 2.5);
    }
  } else if (pattern === 'marble') {
    g.strokeStyle = isHand ? 'rgba(175,155,135,.4)' : 'rgba(160,150,135,.35)';
    for (let k = 0; k < 6; k++) {
      g.lineWidth = 1 + R() * 3;
      g.beginPath();
      g.moveTo(R() * W, 0);
      g.bezierCurveTo(R() * W, R() * Hh, R() * W, R() * Hh, R() * W, Hh);
      g.stroke();
    }
  } else if (pattern === 'terrazzo') {
    const cs = isHand
      ? ['#c4b097', '#9db2af', '#d4c2ad', '#b59c83', '#8a9692']
      : ['#b9a58c', '#8fa3a0', '#c9b7a2', '#a88f76', '#7e8a86'];
    for (let k = 0; k < 160; k++) {
      g.fillStyle = cs[k % 5];
      g.beginPath();
      g.arc(R() * W, R() * Hh, 2 + R() * 7, 0, 7);
      g.fill();
    }
  } else if (pattern === 'grass') {
    g.lineCap = 'round';
    for (let k = 0; k < 9000; k++) {
      const x = R() * W,
        y = R() * Hh,
        length = 7 + R() * 13,
        angle = R() * Math.PI * 2;
      g.strokeStyle = rgbK(baseColor, 0.62 + R() * 0.72);
      g.lineWidth = 1 + R() * 1.6;
      for (const dx of [-W, 0, W])
        for (const dy of [-Hh, 0, Hh]) {
          if (x + dx < -20 || x + dx > W + 20 || y + dy < -20 || y + dy > Hh + 20) continue;
          g.beginPath();
          g.moveTo(x + dx, y + dy);
          g.lineTo(x + dx + Math.cos(angle) * length, y + dy + Math.sin(angle) * length);
          g.stroke();
        }
    }
  } else {
    for (let k = 0; k < 1500; k++) {
      g.fillStyle = `rgba(0,0,0,${R() * 0.04})`;
      g.fillRect(R() * W, R() * Hh, 2, 2);
    }
  }
  if (isHand) {
    g.fillStyle = 'rgba(235, 215, 190, 0.22)';
    for (let k = 0; k < 14; k++) {
      g.beginPath();
      g.arc(R() * W, R() * Hh, 20 + R() * 45, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (s.grout) {
    g.fillStyle = isHand ? '#ded3c2' : s.grout;
    g.fillRect(0, 0, W, 3);
    g.fillRect(0, 0, 3, Hh);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / s.sx, 1 / s.sy);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const result = (floorMats[kind] = new THREE.MeshStandardMaterial({
    map: t,
    roughness: isHand ? Math.min(1, s.rough + 0.32) : s.rough,
  }));
  if (
    !isHand &&
    material?.assetKey &&
    (bundledMaterials as Record<string, BundledMaterialEntry>)[material.assetKey]
  ) {
    const source = (bundledMaterials as Record<string, BundledMaterialEntry>)[material.assetKey],
      loader = new THREE.TextureLoader();
    const settings = (texture: THREE.Texture): void => {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(1 / s.sx, 1 / s.sy);
      texture.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    };
    for (const [key, property] of [
      ['diff', 'map'],
      ['nor_gl', 'normalMap'],
      ['arm', 'roughnessMap'],
    ] as const) {
      let complete!: (value?: unknown) => void;
      const ready = new Promise((resolve) => {
        complete = resolve;
      });
      pendingSurfaceAssets.add(ready);
      const texture = loader.load(
        `${import.meta.env.BASE_URL}${source.maps[key].file}`,
        () => {
          if (property === 'map') result.map?.dispose();
          result[property] = texture;
          result.needsUpdate = true;
          renderDirty = true;
          pendingSurfaceAssets.delete(ready);
          complete();
        },
        undefined,
        () => {
          pendingSurfaceAssets.delete(ready);
          complete();
        },
      );
      settings(texture);
      if (key === 'diff') texture.colorSpace = THREE.SRGBColorSpace;
    }
    result.color.set('#ffffff');
    result.roughness = 1;
    result.needsUpdate = true;
  }
  return result;
}

function applyRenderStyle3D(
  style: typeof editorPreferences.renderStyle = editorPreferences.renderStyle,
) {
  const isHand = style === 'handDrawn';
  if (!renderer) return;
  if (isHand) {
    renderer.setClearColor(0xf6ede0, 1);
    if (ground) (ground.material as THREE.MeshStandardMaterial).color.set(0xf6ede0);
    if (sun) sun.color.set(0xffebd2);
    if (hemi) {
      hemi.color.set(0xfff4df);
      hemi.groundColor.set(0xd8c2a8);
    }
    if (wallMat) wallMat.color.set('#f9f4ec');
    if (capMat) capMat.color.set('#4a3e35');
    if (hdEdgeMat) hdEdgeMat.color.set(0x3d3024);
  } else {
    renderer.setClearColor(0xf8f6f0, 1);
    if (ground) (ground.material as THREE.MeshStandardMaterial).color.set(0xf8f6f0);
    if (sun) sun.color.set(0xfff1dd);
    if (hemi) {
      hemi.color.set(0xfff8ee);
      hemi.groundColor.set(0xb9a88f);
    }
    if (wallMat) wallMat.color.set(state.finishes?.wallColor || studio.wallColor || '#f4eee5');
    if (capMat) capMat.color.set('#3f3c38');
    if (hdEdgeMat) hdEdgeMat.color.set(0x6f675b);
  }
  for (const k in floorMats) {
    for (const map of new Set(
      [floorMats[k]?.map, floorMats[k]?.normalMap, floorMats[k]?.roughnessMap].filter(
        Boolean,
      ) as THREE.Texture[],
    ))
      map.dispose();
    floorMats[k]?.dispose?.();
    delete floorMats[k];
  }
  sigArch = '';
  sigFurn = '';
  sigLabels = '';
  if (inited && active) {
    sync(true);
  }
  if (scene && camera) {
    drawScene();
    labelRenderer?.render(scene, camera);
  }
}
window.addEventListener('floorplan:render-style-changed', ((e: CustomEvent) =>
  applyRenderStyle3D(e.detail)) as EventListener);

const asMat = (m: MatArg): THREE.Material => (typeof m === 'string' ? mat(m) : m);
const sh = <T extends THREE.Object3D>(o: T): T => {
  o.castShadow = o.receiveShadow = true;
  return o;
};
const mesh = (geo: THREE.BufferGeometry, m: MatArg): THREE.Mesh =>
  sh(new THREE.Mesh(geo, asMat(m)));
const rot = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
  o.rotation.set(x, y, z);
  return o;
};
function box(
  w: number,
  h: number,
  d: number,
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
): THREE.Mesh {
  const o = mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y + h / 2, z);
  return o;
}
function rbox(
  w: number,
  h: number,
  d: number,
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
  r: number = 0.04,
): THREE.Mesh {
  const o = mesh(
    new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)),
    m,
  );
  o.position.set(x, y + h / 2, z);
  return o;
}
function cyl(
  rt: number,
  rb: number,
  h: number,
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
  seg: number = 28,
): THREE.Mesh {
  const o = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y + h / 2, z);
  return o;
}

function lathe(
  pts: [number, number][],
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
  seg: number = 40,
): THREE.Mesh {
  const o = mesh(
    new THREE.LatheGeometry(
      pts.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h)),
      seg,
    ),
    m,
  );
  o.position.set(x, y, z);
  return o;
}

function rod(
  a: [number, number, number],
  b: [number, number, number],
  r0: number,
  m: MatArg,
  r1: number = r0,
  seg: number = 12,
): THREE.Mesh {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    o = mesh(new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), seg), m);
  o.position.copy(A).add(B).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  return o;
}

const tube = (
  pts: [number, number, number][],
  r: number,
  m: MatArg,
  seg: number = 40,
): THREE.Mesh =>
  mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(
        pts.map((p) => new THREE.Vector3(...p)),
        false,
        'centripetal',
      ),
      seg,
      r,
      10,
    ),
    m,
  );

function blob(
  rx: number,
  ry: number,
  rz: number,
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
  seg: number = 24,
): THREE.Mesh {
  const o = mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), m);
  o.scale.set(rx, ry, rz);
  o.position.set(x, y, z);
  return o;
}

function ring(
  R: number,
  r: number,
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
): THREE.Mesh {
  const o = mesh(new THREE.TorusGeometry(R, r, 10, 48), m);
  o.rotation.x = Math.PI / 2;
  o.position.set(x, y, z);
  return o;
}
function rrect(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape(),
    x = -w / 2,
    y = -d / 2;
  r = Math.min(r, w / 2 - 0.001, d / 2 - 0.001);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function shell(
  w: number,
  d: number,
  h: number,
  t: number,
  r: number,
  m: MatArg,
  x: number = 0,
  y: number = 0,
  z: number = 0,
): THREE.Mesh {
  const s = rrect(w, d, r);
  s.holes.push(rrect(w - 2 * t, d - 2 * t, Math.max(0.004, r - t)));
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  const o = mesh(geo, m);
  o.position.set(x, y, z);
  return o;
}
const darker = (hex: string, k: number = 0.8): string =>
  '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const lighter = (hex: string, k: number = 0.2): string =>
  '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k).getHexString();

const legs = (
  g: THREE.Object3D,
  w: number,
  d: number,
  h: number,
  m: MatArg,
  inset: number = 0.05,
  r: number = 0.02,
): void =>
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([a, b]) =>
    g.add(
      rod(
        [a * (w / 2 - inset), 0, b * (d / 2 - inset)],
        [a * (w / 2 - inset), h, b * (d / 2 - inset)],
        r * 0.7,
        m,
        r,
      ),
    ),
  );
const metal = () => mat('#cfd2d4', { metalness: 0.9, roughness: 0.25 });
const chrome = () => mat('#eef0f2', { metalness: 1, roughness: 0.08 });
const hwMat = () => mat('#b9b3a8', { metalness: 0.85, roughness: 0.3 });
const blackMetal = () => mat('#2b2b2d', { metalness: 0.6, roughness: 0.4 });
const mirror = () => mat('#dfeaee', { metalness: 0.55, roughness: 0.06 });
const ceramic = (o: THREE.MeshStandardMaterialParameters = {}) =>
  mat('#fbfbf9', { roughness: 0.12, ...o });
const fabric = (c: string) => mat(c, { roughness: 0.96 });
const woodM = (c: string) => mat(c, { roughness: 0.55 });
const screenMat = (glow: string = '#1a2636') =>
  mat('#0b0e13', { roughness: 0.1, metalness: 0.3, emissive: glow, emissiveIntensity: 0.35 });
const glowMat = (c: string = '#fff4dc', e: string = '#ffdca0', k: number = 0.5, trim = false) =>
  mat(c, {
    emissive: e,
    emissiveIntensity: k,
    roughness: 0.9,
    side: THREE.DoubleSide,
    userData: trim ? { daylit: k } : { glow: true },
  });

function pull(
  g: THREE.Object3D,
  len: number,
  vert: boolean,
  x: number,
  y: number,
  z: number,
): void {
  const m = hwMat(),
    o = new THREE.Group();
  o.add(
    vert ? box(0.01, len, 0.01, m, 0, -len / 2, 0.028) : box(len, 0.01, 0.01, m, 0, -0.005, 0.028),
  );
  [-1, 1].forEach((s: number) =>
    o.add(
      vert
        ? box(0.008, 0.008, 0.028, m, 0, s * (len / 2 - 0.015) - 0.004, 0.014)
        : box(0.008, 0.008, 0.028, m, s * (len / 2 - 0.015), -0.004, 0.014),
    ),
  );
  o.position.set(x, y, z);
  g.add(o);
}
function knob(g: THREE.Object3D, x: number, y: number, z: number): void {
  const k = cyl(0.011, 0.014, 0.02, hwMat(), x, y - 0.01, z + 0.01, 16);
  k.rotation.x = Math.PI / 2;
  g.add(k, blob(0.014, 0.014, 0.008, hwMat(), x, y, z + 0.022, 12));
}

function fronts(
  g: THREE.Object3D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  z: number,
  nx: number,
  ny: number,
  m: MatArg,
  hd: string = 'bar',
  hy: number | null = null,
): void {
  const gap = 0.005,
    pw = w / nx,
    ph = h / ny,
    fz = z + 0.018;
  g.add(box(w, h, 0.002, '#2a2724', x0 + w / 2, y0, z + 0.001));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const cx = x0 + pw * (i + 0.5),
        yb = y0 + ph * j,
        drawer = ph < 0.4 && pw >= ph;
      g.add(rbox(pw - gap, ph - gap, 0.018, m, cx, yb + gap / 2, z + 0.009, 0.003));
      if (hd === 'none') continue;
      if (hd === 'edge') {
        g.add(box(pw - 0.05, 0.01, 0.006, '#3c3a37', cx, yb + ph - gap - 0.018, fz));
        continue;
      }
      if (drawer) {
        hd === 'knob'
          ? knob(g, cx, yb + ph / 2, fz)
          : pull(g, Math.min(0.3, pw * 0.45), false, cx, yb + ph / 2, fz);
        continue;
      }
      const len = Math.min(0.45, ph * 0.35),
        hx = nx === 1 ? cx + pw / 2 - 0.045 : i % 2 ? cx - pw / 2 + 0.04 : cx + pw / 2 - 0.04;
      const y = Math.min(
        yb + ph - 0.05 - len / 2,
        Math.max(yb + 0.05 + len / 2, hy ?? yb + ph / 2),
      );
      hd === 'knob' ? knob(g, hx, y, fz) : pull(g, len, true, hx, y, fz);
    }
}
const vasePts = (r: number, h: number): [number, number][] => [
  [0, 0],
  [r * 0.65, 0],
  [r, h * 0.32],
  [r * 0.92, h * 0.62],
  [r * 0.42, h * 0.86],
  [r * 0.5, h],
];
function vase(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  c: string,
  R: () => number,
  flowers: boolean = true,
): void {
  g.add(lathe(vasePts(r, h), mat(c, { roughness: 0.35, side: THREE.DoubleSide }), x, y, z, 32));
  if (!flowers) return;
  const cols = ['#f4efe8', '#b87462', '#76937f', '#ffffff'];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.26 + R() * 0.4,
      s = 0.03 + R() * 0.05,
      top: [number, number, number] = [
        x + Math.cos(a) * s,
        y + h + 0.12 + R() * 0.14,
        z + Math.sin(a) * s,
      ];
    g.add(
      rod([x, y + h * 0.6, z], top, 0.003, '#5c8766', 0.003, 6),
      blob(0.022, 0.018, 0.022, cols[k % 4], ...top, 12),
    );
  }
}
function tableLamp(g: THREE.Object3D, x: number, y: number, z: number, s: number = 1): void {
  g.add(
    lathe(
      [
        [0, 0],
        [0.06 * s, 0],
        [0.075 * s, 0.05 * s],
        [0.08 * s, 0.12 * s],
        [0.055 * s, 0.2 * s],
        [0.018 * s, 0.25 * s],
        [0.012 * s, 0.3 * s],
      ],
      ceramic({ roughness: 0.3 }),
      x,
      y,
      z,
      32,
    ),
  );
  g.add(
    lathe(
      [
        [0.13 * s, 0],
        [0.1 * s, 0.18 * s],
      ],
      glowMat('#fff6dd', '#ffdca0', 0.35),
      x,
      y + 0.26 * s,
      z,
      40,
    ),
    blob(0.03 * s, 0.03 * s, 0.03 * s, glowMat('#fff', '#ffe2b0', 1), x, y + 0.31 * s, z, 12),
  );
  const pl = new THREE.PointLight(0xffe2b8, 0, 3.0, 1.8);
  pl.position.set(x, y + 0.32 * s, z);
  pl.userData.isLocalLamp = true;
  pl.userData.nightIntensity = 2.4;
  g.add(pl);
}

const plate = (g: THREE.Group, r: number, x: number, y: number, z: number) =>
  g.add(
    lathe(
      [
        [0, 0],
        [r * 0.6, 0],
        [r * 0.72, 0.008],
        [r, 0.02],
      ],
      ceramic({ side: THREE.DoubleSide }),
      x,
      y,
      z,
      32,
    ),
  );

function plantPot(g: THREE.Group, x: number, y: number, z: number, s: number = 1) {
  const potM = mat('#d8bea2', { roughness: 0.6 }),
    leafM = mat('#76937f', { roughness: 0.5, side: THREE.DoubleSide }),
    leafM2 = mat('#5c8766', { roughness: 0.5, side: THREE.DoubleSide });
  g.add(
    lathe(
      [
        [0, 0],
        [0.045 * s, 0],
        [0.055 * s, 0.06 * s],
        [0.05 * s, 0.06 * s],
        [0, 0.05 * s],
      ],
      potM,
      x,
      y,
      z,
      20,
    ),
  );
  g.add(cyl(0.048 * s, 0.048 * s, 0.005 * s, '#4a3a2c', x, y + 0.05 * s, z, 16));
  for (let k = 0; k < 7; k++) {
    const a = (k * Math.PI * 2) / 7,
      lx = x + Math.cos(a) * 0.025 * s,
      lz = z + Math.sin(a) * 0.025 * s;
    const lf = blob(
      0.022 * s,
      0.008 * s,
      0.015 * s,
      k % 2 ? leafM : leafM2,
      lx,
      y + 0.065 * s,
      lz,
      12,
    );
    lf.rotation.set(-Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4);
    g.add(lf);
  }
  g.add(blob(0.015 * s, 0.015 * s, 0.015 * s, leafM2, x, y + 0.075 * s, z, 10));
}

function laptop3d(g: THREE.Group, x: number, y: number, z: number, ry: number = 0) {
  const sub = new THREE.Group();
  sub.position.set(x, y, z);
  sub.rotation.y = ry;
  const al = mat('#d5d9dd', { metalness: 0.8, roughness: 0.25 }),
    darkAl = mat('#2b2e33', { metalness: 0.6, roughness: 0.4 });
  sub.add(rbox(0.3, 0.008, 0.21, al, 0, 0, 0.1, 0.003));
  sub.add(rbox(0.26, 0.002, 0.09, darkAl, 0, 0.005, 0.07, 0.002));
  sub.add(rbox(0.09, 0.002, 0.05, '#bcc1c6', 0, 0.005, 0.16, 0.002));
  const scrG = new THREE.Group();
  scrG.position.set(0, 0.004, -0.005);
  scrG.rotation.x = -1.75;
  scrG.add(rbox(0.3, 0.006, 0.21, al, 0, 0, 0.105, 0.003));
  scrG.add(box(0.27, 0.002, 0.18, screenMat('#3b6f9a'), 0, 0.0035, 0.105));
  sub.add(scrG);
  g.add(sub);
}

function mug3d(g: THREE.Group, x: number, y: number, z: number, c: string = '#ffffff') {
  const cm = ceramic({ roughness: 0.2 });
  g.add(
    lathe(
      [
        [0, 0],
        [0.035, 0],
        [0.036, 0.07],
        [0.032, 0.07],
        [0.03, 0.01],
        [0, 0.01],
      ],
      cm,
      x,
      y,
      z,
      20,
    ),
  );
  g.add(cyl(0.028, 0.028, 0.002, '#3a271d', x, y + 0.055, z, 16));
  g.add(
    tube(
      [
        [x + 0.035, y + 0.05, z],
        [x + 0.052, y + 0.035, z],
        [x + 0.035, y + 0.02, z],
      ],
      0.005,
      cm,
      12,
    ),
  );
}

function book3d(
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
  w: number = 0.18,
  d: number = 0.24,
  h: number = 0.025,
  c: string = '#76937f',
  ry: number = 0,
) {
  const sub = new THREE.Group();
  sub.position.set(x, y, z);
  sub.rotation.y = ry;
  sub.add(rbox(w, h, d, mat(c, { roughness: 0.7 }), 0, 0, 0, 0.003));
  sub.add(box(w - 0.01, h - 0.004, d - 0.008, '#f7f5ed', 0.004, 0.002, 0));
  g.add(sub);
}

function bayCushionHeightOffset(f: Furniture): number {
  if (f.type !== 'baycushion') return 0;
  const nearby = state.furniture
    .filter((w) => w.type === 'windowbay' || w.type === 'windowproject')
    .map((w) => {
      const dx = Math.abs(f.cx - w.cx),
        dy = Math.abs(f.cy - w.cy);

      const windowLongSide = Math.max(w.w, w.d);
      const cushionLongSide = Math.max(f.w, f.d);
      const reach = (windowLongSide + cushionLongSide) / 2 + 400;
      const distance = Math.hypot(dx, dy);
      return { w, distance, reach };
    })
    .filter((m) => m.distance <= m.reach)
    .sort((a, b) => a.distance - b.distance)[0];
  if (!nearby) return 0;
  return M(windowSpec(nearby.w).sill) - 0.45;
}

let sceneCeiling = H;
const PIECE_BLEED = 4;
function buildFurniture(f: Furniture, furniture: Furniture[] = []) {
  const expanded = buildExpandedFurniture(f);
  const sizePreset = isSizePreset(f.catalogItemId);
  const standaloneTable =
    (f.type === 'table' || f.type === 'roundtable') &&
    f.catalogItemId?.startsWith('floorcery:product:');
  if (expanded?.userData.serviceType)
    expanded.traverse((node) => {
      const material =
        (node as THREE.Mesh).isMesh &&
        ((node as THREE.Mesh).material as THREE.MeshStandardMaterial);
      if (!material) return;
      if (envTex && (material.metalness > 0 || material.roughness < 0.4)) {
        material.envMap = envTex;
        material.userData.env = material.metalness > 0.5 ? 1 : 0.5;
      }
      dimMaterial(material);
    });
  const g = expanded || new THREE.Group(),
    w = M(f.w),
    d = M(f.d),
    c = f.color || '#ddd',
    bz = -d / 2,
    R = rng(Math.round(f.w * 7 + f.d * 13 + f.cx + f.cy)),
    builtin = builtinExtras(f, furniture);
  const HT = (fallback: number) => M(furnitureHeight(f, fallback * 1000));
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  const frCol = isHand ? '#cca986' : f.frameColor || '#c8ab8d';
  if (!expanded)
    switch (f.type) {
      case 'bench': {
        g.add(rbox(w, 0.06, d, woodM(isHand ? '#cca986' : c || '#d8bea2'), 0, 0.42, 0, 0.015));
        for (const x of [-w * 0.4, w * 0.4])
          for (const z of [-d * 0.32, d * 0.32])
            g.add(
              box(
                0.05,
                0.42,
                0.05,
                mat(isHand ? '#4a3b30' : '#1f2937', { roughness: 0.6 }),
                x,
                0,
                z,
              ),
            );
        break;
      }
      case 'wall': {
        g.add(box(w, sceneCeiling, d, mat(isHand ? '#f9f4ec' : c, { roughness: 0.85 }), 0, 0, 0));
        break;
      }
      case 'walllow': {
        g.add(box(w, 1.1, d, mat(isHand ? '#f9f4ec' : c, { roughness: 0.85 }), 0, 0, 0));
        break;
      }
      case 'wallglass': {
        g.add(box(w, HT(2.4), Math.max(d, 0.03), glassMat, 0, 0, 0));
        break;
      }
      case 'wallcurve': {
        g.add(box(w, sceneCeiling, d, mat(isHand ? '#f9f4ec' : c, { roughness: 0.85 }), 0, 0, 0));
        break;
      }
      case 'door': {
        g.add(box(w, 2.05, Math.max(d, 0.04), woodM(isHand ? '#cca986' : c), 0, 0, 0));
        break;
      }
      case 'bed': {
        const fr = woodM(isHand ? '#cca986' : frCol);
        const baseFabric = isHand ? '#faf6ef' : c || '#f4efe8';
        const fab = fabric(baseFabric),
          fh = 0.28,
          mt = 0.22,
          top = fh + mt;
        g.add(
          box(w - 0.12, 0.06, d - 0.14, isHand ? '#4a3b30' : '#3f3c38', 0, 0, 0.03),
          rbox(w, fh - 0.06, d - 0.08, fr, 0, 0.06, 0.04, 0.015),
        );
        g.add(rbox(w, 1.05, 0.06, fr, 0, 0, bz + 0.03, 0.012));
        g.add(
          rbox(
            w - 0.08,
            0.62,
            0.04,
            fabric(isHand ? '#f5ede2' : '#f4efe8'),
            0,
            0.4,
            bz + 0.07,
            0.02,
          ),
        );
        const md = d - 0.13,
          dd = md * 0.65,
          dz = d / 2 - 0.015 - dd / 2;
        g.add(rbox(w - 0.06, mt, md, '#ffffff', 0, fh, bz + 0.11 + md / 2, 0.07));
        if (w < 1.2) {
          const quiltColor = isHand ? '#728970' : c && c !== '#f4efe8' ? c : '#8ea896';
          const throwColor = isHand ? '#be654d' : '#eedecb';
          g.add(
            rbox(w + 0.01, 0.26, dd, fabric(quiltColor), 0, top - 0.2, dz, 0.04),
            rbox(w + 0.015, 0.05, 0.2, fabric('#ffffff'), 0, top + 0.025, dz - dd / 2 + 0.1, 0.025),
          );
          g.add(
            rbox(
              w + 0.02,
              0.27,
              dd * 0.48,
              fabric(throwColor),
              0,
              top - 0.195,
              d / 2 - dd * 0.24 - 0.02,
              0.03,
            ),
          );
          g.add(
            rot(
              rbox(w * 0.6, 0.14, 0.38, fabric('#ffffff'), 0, top - 0.01, bz + 0.34, 0.07),
              -0.28,
            ),
          );
          g.add(
            rot(
              rbox(
                w * 0.42,
                0.24,
                0.1,
                fabric(isHand ? '#be654d' : '#eedecb'),
                0,
                top + 0.02,
                bz + 0.48,
                0.04,
              ),
              -0.3,
            ),
          );
        } else {
          const quiltColor = isHand ? '#728970' : fab;
          const throwColor = isHand ? '#be654d' : '#d5bfab';
          g.add(
            rbox(
              w + 0.02,
              0.27,
              dd,
              typeof quiltColor === 'string' ? fabric(quiltColor) : quiltColor,
              0,
              top - 0.2,
              dz,
              0.04,
            ),
            rbox(
              w + 0.024,
              0.06,
              0.22,
              fabric('#ffffff'),
              0,
              top + 0.025,
              dz - dd / 2 + 0.11,
              0.025,
            ),
          );
          g.add(rbox(w + 0.04, 0.28, 0.44, fabric(throwColor), 0, top - 0.205, d / 2 - 0.34, 0.03));
          const pw = (w - 0.2) / 2;
          [-1, 1].forEach((s, idx) => {
            const px = s * (pw / 2 + 0.04);
            g.add(
              rot(rbox(pw, 0.15, 0.4, fabric('#ffffff'), px, top - 0.01, bz + 0.34, 0.07), -0.28),
            );
            g.add(
              rot(
                rbox(
                  pw * 0.65,
                  0.28,
                  0.1,
                  fabric(
                    idx === 0 ? (isHand ? '#be654d' : '#b87462') : isHand ? '#6b846b' : '#76937f',
                  ),
                  px,
                  top + 0.02,
                  bz + 0.52,
                  0.04,
                ),
                -0.3,
              ),
            );
          });
        }
        break;
      }
      case 'armchair': {
        const col = isHand ? '#6b846b' : c || '#76937f';
        const fab = fabric(col),
          dk = fabric(darker(col, 0.9));
        const a = Math.min(0.16, w * 0.18),
          bd = Math.min(0.2, d * 0.24),
          lh = 0.14,
          sd = d - bd - 0.02,
          cw = w - 2 * a;
        legs(g, w, d, lh, woodM(frCol), 0.07, 0.018);

        g.add(
          rbox(w, 0.16, d, dk, 0, lh, 0, 0.035),
          rbox(w, 0.73, bd, dk, 0, lh, bz + bd / 2, 0.06),
        );

        [-1, 1].forEach((s) =>
          g.add(rbox(a, 0.5, d - 0.02, dk, s * (w / 2 - a / 2), lh, 0.01, 0.065)),
        );

        g.add(
          rbox(cw - 0.015, 0.15, sd, fab, 0, lh + 0.16, bz + bd + sd / 2, 0.055),
          rot(rbox(cw - 0.03, 0.44, 0.16, fab, 0, lh + 0.3, bz + bd + 0.08, 0.07), -0.16),
        );

        const pillowCol = isHand
          ? '#be654d'
          : col === '#76937f' || col === '#5c8766'
            ? '#b87462'
            : '#76937f';
        g.add(
          rot(
            rbox(0.36, 0.34, 0.11, fabric(pillowCol), -w * 0.08, lh + 0.33, bz + bd + 0.16, 0.05),
            -0.22,
            0.2,
          ),
        );
        break;
      }
      case 'sofa': {
        const sofaCol = isHand ? '#eae2d5' : c || '#ede8df';
        const fab = fabric(sofaCol),
          dk = fabric(darker(sofaCol, 0.92)),
          a = Math.min(0.18, w * 0.14),
          n = w > 2.2 ? 3 : 2,
          cw = (w - 2 * a) / n,
          bd = Math.min(0.2, d * 0.24),
          lh = 0.14,
          sd = d - bd - 0.02;
        legs(g, w, d, lh, woodM(frCol), 0.07, 0.018);
        g.add(
          rbox(w, 0.16, d, dk, 0, lh, 0, 0.03),
          rbox(w, 0.73, bd, dk, 0, lh, bz + bd / 2, 0.06),
        );
        [-1, 1].forEach((s) => g.add(rbox(a, 0.5, d, dk, s * (w / 2 - a / 2), lh, 0, 0.07)));
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + a + cw / 2 + i * cw;
          g.add(
            rbox(cw - 0.012, 0.15, sd, fab, x, lh + 0.16, bz + bd + sd / 2, 0.055),
            rot(rbox(cw - 0.03, 0.44, 0.16, fab, x, lh + 0.3, bz + bd + 0.08, 0.07), -0.16),
          );
        }
        [-1, 1].forEach((s, idx) =>
          g.add(
            rot(
              rbox(
                0.42,
                0.42,
                0.12,
                fabric(
                  idx === 0 ? (isHand ? '#be654d' : '#b87462') : isHand ? '#6b846b' : '#76937f',
                ),
                s * (w / 2 - a - 0.26),
                lh + 0.32,
                bz + bd + 0.22,
                0.06,
              ),
              -0.3,
              s * -0.25,
            ),
          ),
        );
        break;
      }
      case 'cornersofa': {
        const k = Math.min(0.95, d * 0.56, w * 0.4),
          b = 0.2;
        const sofaCol = isHand ? '#eae2d5' : c || '#ede8df';
        const fab = fabric(sofaCol),
          dk = fabric(darker(sofaCol, 0.92)),
          lh = 0.12,
          sw = (w - b - 0.2) / 2;
        [
          [-w / 2 + 0.07, bz + 0.07],
          [w / 2 - 0.07, bz + 0.07],
          [w / 2 - 0.07, bz + k - 0.07],
          [-w / 2 + 0.07, d / 2 - 0.07],
          [-w / 2 + k - 0.07, d / 2 - 0.07],
          [-w / 2 + k - 0.07, bz + k - 0.07],
        ].forEach(([x, z]) => g.add(rod([x, 0, z], [x, lh, z], 0.012, woodM(frCol), 0.018)));
        g.add(
          rbox(w, 0.18, k, dk, 0, lh, bz + k / 2, 0.03),
          rbox(k, 0.18, d - k + 0.02, dk, -w / 2 + k / 2, lh, bz + k + (d - k) / 2 - 0.01, 0.03),
        );
        g.add(
          rbox(w, 0.72, b, dk, 0, lh, bz + b / 2, 0.06),
          rbox(b, 0.72, d, dk, -w / 2 + b / 2, lh, 0, 0.06),
          rbox(0.2, 0.5, k, dk, w / 2 - 0.1, lh, bz + k / 2, 0.07),
          rbox(k, 0.5, 0.2, dk, -w / 2 + k / 2, lh, d / 2 - 0.1, 0.07),
        );
        for (let i = 0; i < 2; i++) {
          const x = -w / 2 + b + sw / 2 + i * sw;
          g.add(
            rbox(sw - 0.012, 0.15, k - b - 0.02, fab, x, lh + 0.18, bz + b + (k - b) / 2, 0.055),
            rot(rbox(sw - 0.04, 0.42, 0.16, fab, x, lh + 0.3, bz + b + 0.07, 0.07), -0.16),
          );
        }
        g.add(
          rbox(
            k - b - 0.02,
            0.15,
            d - k - 0.22,
            fab,
            -w / 2 + b + (k - b) / 2,
            lh + 0.18,
            bz + k + (d - k - 0.2) / 2,
            0.055,
          ),
        );
        const L = d - 0.2 - b - 0.18,
          nl = Math.max(1, Math.round(L / 0.75));
        for (let i = 0; i < nl; i++)
          g.add(
            rot(
              rbox(
                0.16,
                0.42,
                L / nl - 0.03,
                fab,
                -w / 2 + b + 0.07,
                lh + 0.3,
                bz + b + 0.18 + (L / nl) * (i + 0.5),
                0.07,
              ),
              0,
              0,
              0.16,
            ),
          );
        g.add(
          rot(
            rbox(
              0.42,
              0.42,
              0.12,
              fabric(isHand ? '#be654d' : '#b87462'),
              -w / 2 + b + 0.3,
              lh + 0.34,
              bz + b + 0.24,
              0.06,
            ),
            -0.35,
            0.6,
          ),
          rot(
            rbox(
              0.4,
              0.4,
              0.12,
              fabric(isHand ? '#6b846b' : '#76937f'),
              w / 2 - 0.5,
              lh + 0.34,
              bz + b + 0.2,
              0.06,
            ),
            -0.3,
            -0.25,
          ),
          rot(
            rbox(
              0.38,
              0.38,
              0.11,
              fabric(isHand ? '#e2c99a' : '#eedecb'),
              -w / 2 + b + 0.25,
              lh + 0.34,
              d / 2 - 0.45,
              0.05,
            ),
            -0.2,
            0.4,
          ),
        );
        break;
      }
      case 'nightstand': {
        const wm = woodM(c || '#d8bea2');
        legs(g, w, d, 0.1, woodM(frCol), 0.04, 0.014);
        g.add(rbox(w, 0.4, d - 0.02, wm, 0, 0.1, -0.01, 0.012));
        fronts(g, -w / 2 + 0.02, 0.12, w - 0.04, 0.36, d / 2 - 0.02, 1, 2, wm, 'bar');
        tableLamp(g, -w * 0.12, 0.5, -d * 0.12);
        book3d(g, w * 0.2, 0.5, 0.04, 0.15, 0.2, 0.022, '#76937f', 0.1);
        break;
      }
      case 'wardrobe':
      case 'cabinet':
      case 'shoecab': {
        const cm = mat(c, { roughness: 0.55 }),
          fz = d / 2 - 0.02;
        if (f.type === 'wardrobe') {
          const h = HT(2.2),
            n = Math.max(1, Math.round(w / 0.5));
          g.add(
            box(w - 0.02, 0.08, d - 0.06, '#3f3c38', 0, 0, -0.03),
            box(w, h - 0.1, d - 0.02, cm, 0, 0.08, -0.01),
          );
          fronts(
            g,
            -w / 2,
            0.08,
            w,
            h - 0.1,
            fz,
            n,
            1,
            cm,
            f.handles === false ? 'edge' : 'bar',
            Math.min(1.05, h / 2),
          );
          g.add(box(w, 0.02, d - 0.02, woodM(frCol), 0, h - 0.02, -0.01));
        } else if (f.type === 'shoecab') {
          const h = HT(1.0),
            y0 = 0.16,
            n = Math.max(1, Math.round(w / 0.45));
          g.add(
            box(w, h - y0, d - 0.02, cm, 0, y0, -0.01),
            box(
              w - 0.04,
              0.01,
              0.03,
              glowMat('#fff7e6', '#ffe9c4', 0.8, true),
              0,
              y0 - 0.01,
              fz - 0.06,
            ),
          );
          fronts(g, -w / 2, y0, w, h - y0, fz, n, 1, cm, 'edge');
          g.add(rbox(w + 0.01, 0.025, d, woodM(c || '#d8bea2'), 0, h, 0, 0.006));
          g.add(rbox(0.22, 0.015, 0.14, woodM('#c8ab8d'), -w * 0.25, h + 0.025, 0, 0.006));
          plantPot(g, w * 0.28, h + 0.025, -0.03, 0.9);
        } else {
          const h = HT(0.85),
            n = Math.max(1, Math.round(w / 0.5));
          legs(g, w, d, 0.1, woodM('#c8ab8d'), 0.05, 0.016);
          g.add(box(w, h - 0.13, d - 0.02, cm, 0, 0.1, -0.01));
          fronts(g, -w / 2, h - 0.23, w, 0.2, fz, n, 1, cm, 'bar');
          fronts(g, -w / 2, 0.1, w, h - 0.33, fz, n, 1, cm, 'bar', Math.min(0.52, h - 0.25));
          g.add(rbox(w + 0.02, 0.03, d + 0.01, woodM(c || '#d8bea2'), 0, h - 0.03, 0, 0.008));
          if (h > 1.2) break;
          plantPot(g, w * 0.3, h, 0, 1);
          book3d(g, -w * 0.25, h, bz + 0.08, 0.18, 0.24, 0.025, '#76937f', -0.12);
          g.add(
            lathe(
              [
                [0, 0],
                [0.05, 0],
                [0.12, 0.06],
                [0.13, 0.07],
              ],
              ceramic({ roughness: 0.3, side: THREE.DoubleSide }),
              0,
              h,
              0.02,
              32,
            ),
          );
          for (let k = 0; k < 3; k++)
            g.add(
              blob(
                0.035,
                0.035,
                0.035,
                ['#b87462', '#eedecb', '#76937f'][k],
                Math.cos(k * 2.1) * 0.04,
                h + 0.045,
                0.02 + Math.sin(k * 2.1) * 0.04,
                14,
              ),
            );
        }
        break;
      }
      case 'dresser': {
        const wm = woodM(c || '#d8bea2'),
          r = Math.min(0.34, w * 0.3);
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].forEach(([a, b]) =>
          g.add(
            rod(
              [a * (w / 2 - 0.04), 0, b * (d / 2 - 0.04)],
              [a * (w / 2 - 0.05), 0.58, b * (d / 2 - 0.05)],
              0.012,
              wm,
              0.02,
            ),
          ),
        );
        g.add(box(w - 0.04, 0.14, d - 0.04, wm, 0, 0.58), rbox(w, 0.03, d, wm, 0, 0.72, 0, 0.008));
        fronts(g, -w / 2 + 0.03, 0.585, w - 0.06, 0.13, d / 2 - 0.02, 2, 1, wm, 'knob');
        const mr = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 12, 64), woodM('#c8ab8d'));
        mr.position.set(0, 0.77 + r, bz + 0.04);
        sh(mr);
        const mg = new THREE.Mesh(new THREE.CircleGeometry(r, 64), mirror());
        mg.position.set(0, 0.77 + r, bz + 0.035);
        g.add(mr, mg, box(0.08, 0.03, 0.06, woodM('#c8ab8d'), 0, 0.75, bz + 0.04));
        (
          [
            ['#e7c9b5', 0.03, 0.09],
            ['#76937f', 0.025, 0.12],
            ['#f4efe8', 0.02, 0.07],
          ] as [string, number, number][]
        ).forEach(([cc, rr, hh], i) =>
          g.add(
            cyl(
              rr,
              rr,
              hh,
              mat(cc, { roughness: 0.15, transparent: true, opacity: 0.8 }),
              w * 0.25 + i * 0.06,
              0.75,
              0.02,
            ),
          ),
        );
        plantPot(g, -w * 0.26, 0.75, 0.04, 0.75);
        const sz = d / 2 + 0.25;
        if (builtin.seat !== false) {
          [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ].forEach(([a, b]) =>
            g.add(
              rod([a * 0.13, 0, sz + b * 0.13], [a * 0.12, 0.4, sz + b * 0.12], 0.01, wm, 0.014),
            ),
          );
          g.add(rbox(0.34, 0.08, 0.34, fabric('#ede8df'), 0, 0.4, sz, 0.035));
        }
        break;
      }
      case 'desk': {
        const tm = woodM(c || '#d8bea2'),
          bm = blackMetal(),
          dt = HT(0.745) - 0.025;
        g.add(rbox(w, 0.025, d, tm, 0, dt, 0, 0.006));
        [-1, 1].forEach((s) => {
          const x = s * (w / 2 - 0.06);
          g.add(
            box(0.03, dt, 0.03, bm, x, 0, d / 2 - 0.06),
            box(0.03, dt, 0.03, bm, x, 0, bz + 0.06),
            box(0.03, 0.03, d - 0.1, bm, x, 0, 0),
            box(0.03, 0.03, d - 0.1, bm, x, dt - 0.03, 0),
          );
        });
        g.add(
          box(w - 0.12, 0.04, 0.015, bm, 0, dt - 0.06, bz + 0.06),
          box(0.4, 0.09, d - 0.12, tm, w / 2 - 0.32, dt - 0.09, 0),
        );
        pull(g, 0.16, false, w / 2 - 0.32, dt - 0.045, d / 2 - 0.06);
        const my = dt + 0.025;
        laptop3d(g, 0, my, 0.04, 0);
        mug3d(g, w / 2 - 0.18, my, 0.06);
        plantPot(g, -w / 2 + 0.16, my, bz + 0.14, 0.85);
        const lx = -w / 2 + 0.14,
          lz = bz + 0.1;
        g.add(
          cyl(0.04, 0.045, 0.02, bm, lx, my, lz, 20),
          tube(
            [
              [lx, my + 0.02, lz],
              [lx, my + 0.28, lz + 0.02],
              [lx + 0.08, my + 0.38, lz + 0.08],
            ],
            0.007,
            bm,
          ),
        );
        const hd = cyl(0.018, 0.05, 0.08, bm, lx + 0.09, my + 0.32, lz + 0.1, 20);
        hd.rotation.x = 0.5;
        g.add(hd);
        const pl = new THREE.PointLight(0xfff0d0, 0, 2.6, 1.8);
        pl.position.set(lx + 0.09, my + 0.3, lz + 0.1);
        pl.userData.isLocalLamp = true;
        pl.userData.nightIntensity = 2.0;
        g.add(pl);
        break;
      }
      case 'chair': {
        const lw = woodM('#c8ab8d'),
          fab = fabric(c || '#b87462'),
          sy = 0.44;
        [
          [-1, 1],
          [1, 1],
        ].forEach(([s]) =>
          g.add(
            rod(
              [s * (w / 2 - 0.04), 0, d / 2 - 0.05],
              [s * (w / 2 - 0.05), sy, d / 2 - 0.07],
              0.012,
              lw,
              0.018,
            ),
          ),
        );
        [-1, 1].forEach((s) =>
          g.add(
            rod(
              [s * (w / 2 - 0.04), 0, bz + 0.03],
              [s * (w / 2 - 0.05), 0.84, bz + 0.07],
              0.012,
              lw,
              0.018,
            ),
          ),
        );
        g.add(
          box(w - 0.08, 0.025, 0.02, lw, 0, 0.15, d / 2 - 0.06),
          box(w - 0.08, 0.025, 0.02, lw, 0, 0.15, bz + 0.05),
        );
        [-1, 1].forEach((s) => g.add(box(0.02, 0.025, d - 0.12, lw, s * (w / 2 - 0.045), 0.18, 0)));
        g.add(
          box(w - 0.06, 0.04, d - 0.1, lw, 0, sy - 0.03, 0),
          rbox(w - 0.04, 0.05, d - 0.08, fab, 0, sy, 0.005, 0.022),
        );
        g.add(
          rot(rbox(w - 0.08, 0.15, 0.025, lw, 0, 0.66, bz + 0.065, 0.012), -0.12),
          rot(box(w - 0.08, 0.025, 0.02, lw, 0, 0.52, bz + 0.055), -0.12),
        );
        break;
      }
      case 'bookshelf': {
        const h = 1.8,
          t = 0.022,
          ns = 5,
          wm = woodM(c || '#d8bea2'),
          sh0 = (h - 0.06 - t) / ns,
          cols = [
            '#76937f',
            '#b87462',
            '#718096',
            '#eedecb',
            '#f4efe8',
            '#c8ab8d',
            '#5c8766',
            '#d5d9dd',
          ];
        g.add(
          box(w, h, 0.012, woodM(darker(c || '#d8bea2', 0.88)), 0, 0, bz + 0.006),
          box(t, h, d, wm, -w / 2 + t / 2),
          box(t, h, d, wm, w / 2 - t / 2),
          box(w - 2 * t, 0.06, d - 0.03, wm, 0, 0, 0.0),
        );
        for (let s = 0; s <= ns; s++) {
          const y = s < ns ? 0.06 + s * sh0 : h - t;
          g.add(box(w - 2 * t, t, d - 0.012, wm, 0, y, 0.006));
          if (s === ns) break;
          const yb = y + t,
            end = w / 2 - t - 0.01;
          let x = -w / 2 + t + 0.01,
            deco = R() < 0.55 ? x + R() * (w - 0.45) : 99;
          while (x < end - 0.03) {
            if (x >= deco) {
              deco = 99;
              if (R() < 0.5) plantPot(g, x + 0.07, yb, 0, 0.85);
              else
                for (let k = 0; k < 3; k++)
                  g.add(
                    box(
                      0.2 - k * 0.02,
                      0.028,
                      d * 0.7,
                      mat(cols[Math.floor(R() * 8)], { roughness: 0.8 }),
                      x + 0.1,
                      yb + k * 0.028,
                      0.01,
                    ),
                  );
              x += 0.2;
              continue;
            }
            if (R() < 0.07) {
              x += 0.03 + R() * 0.05;
              continue;
            }
            const bw = 0.018 + R() * 0.03,
              bh = Math.min(sh0 - t - 0.03, 0.17 + R() * 0.13),
              bd = d * (0.62 + R() * 0.22);
            if (x + bw > end) break;
            g.add(
              box(
                bw,
                bh,
                bd,
                mat(cols[Math.floor(R() * 8)], { roughness: 0.75 }),
                x + bw / 2,
                yb,
                d / 2 - 0.015 - bd / 2,
              ),
            );
            x += bw + 0.002;
          }
        }
        break;
      }
      case 'baycushion':
        g.add(rbox(w, 0.08, d, fabric(c || '#e7dccd'), 0, 0.45, 0, 0.03));
        g.add(
          rot(rbox(w - 0.1, 0.34, 0.14, fabric('#f4efe8'), 0, 0.52, bz + 0.14, 0.06), 0.25),
          rot(rbox(w - 0.1, 0.34, 0.14, fabric('#76937f'), 0, 0.52, d / 2 - 0.14, 0.06), -0.25),
        );
        g.add(
          rbox(w * 0.8, 0.04, 0.3, fabric('#dfcbba'), 0, 0.53, d * 0.12, 0.02),
          rbox(0.28, 0.015, 0.2, woodM('#c8ab8d'), 0, 0.53, -d * 0.15, 0.006),
        );
        mug3d(g, 0, 0.545, -d * 0.15, '#ffffff');
        break;
      case 'coffeetable': {
        const tm = mat(isHand ? '#f3ece1' : c || '#f8f8f7', { roughness: isHand ? 0.45 : 0.25 }),
          lw = woodM(isHand ? '#cca986' : '#c8ab8d');
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].forEach(([a, b]) =>
          g.add(
            rod(
              [a * (w / 2 - 0.05), 0, b * (d / 2 - 0.05)],
              [a * (w / 2 - 0.07), 0.365, b * (d / 2 - 0.07)],
              0.012,
              lw,
              0.02,
            ),
          ),
        );
        g.add(
          rbox(w, 0.035, d, tm, 0, 0.365, 0, 0.015),
          rbox(w - 0.12, 0.02, d - 0.12, woodM(isHand ? '#cca986' : '#dfcbba'), 0, 0.12, 0, 0.006),
        );
        book3d(g, -w * 0.2, 0.4, 0, 0.2, 0.26, 0.026, isHand ? '#6b846b' : '#76937f', -0.15);
        plantPot(g, w * 0.22, 0.4, -0.04, 1);
        mug3d(g, 0, 0.4, 0.08, isHand ? '#be654d' : '#ffffff');
        break;
      }
      case 'tvstand': {
        const sm = woodM(isHand ? '#cca986' : c || '#d8bea2'),
          n = Math.max(2, Math.round(w / 0.6));
        legs(g, w, d, 0.1, mat(isHand ? '#4a3b30' : '#1f2937', { roughness: 0.5 }), 0.08, 0.012);
        g.add(rbox(w, 0.4, d - 0.02, sm, 0, 0.1, -0.01, 0.01));
        fronts(g, -w / 2 + 0.005, 0.105, w - 0.01, 0.39, d / 2 - 0.02, n, 1, sm, 'edge');
        if (builtin.screen !== false)
          g.add(
            rbox(
              1.45,
              0.84,
              0.025,
              mat('#18181a', { roughness: 0.4, metalness: 0.3 }),
              0,
              0.95,
              bz + 0.03,
              0.004,
            ),
            box(1.43, 0.81, 0.002, screenMat(), 0, 0.962, bz + 0.0435),
          );
        g.add(
          rbox(0.9, 0.06, 0.09, '#2a2a2c', 0, 0.5, -0.02, 0.02),
          box(0.86, 0.045, 0.002, fabric('#3a3a3c'), 0, 0.507, 0.026),
        );
        plantPot(g, w / 2 - 0.22, 0.5, 0, 0.95);
        book3d(g, -w / 2 + 0.25, 0.5, 0, 0.18, 0.24, 0.03, isHand ? '#be654d' : '#b87462', 0.1);
        break;
      }
      case 'rug': {
        const c1 = isHand ? '#ece3d4' : c || '#ede7dc';
        const c2 = isHand ? '#dfd0bb' : '#dfd7c9';
        const c3 = isHand ? '#faf5ec' : '#f4efe8';
        (
          [
            [w, d, 0.01, c1, 0],
            [w - 0.16, d - 0.16, 0.002, c2, 0.01],
            [w - 0.26, d - 0.26, 0.002, c3, 0.0115],
          ] as [number, number, number, string, number][]
        ).forEach(([a, b, h, cc, y]) => {
          const r = box(a, h, b, mat(cc, { roughness: 1 }), 0, y + 0.002);
          r.castShadow = false;
          g.add(r);
        });
        break;
      }
      case 'plant': {
        const r = Math.min(w, d) / 2,
          H = 0.9 + r * 1.6;
        const pot = mat(isHand ? '#be654d' : '#d8bea2', { roughness: 0.65 });
        const lm = isHand
          ? [
              mat('#587858', { roughness: 0.6, side: THREE.DoubleSide }),
              mat('#6b846b', { roughness: 0.6, side: THREE.DoubleSide }),
            ]
          : [
              mat('#5c8766', { roughness: 0.6, side: THREE.DoubleSide }),
              mat('#76937f', { roughness: 0.6, side: THREE.DoubleSide }),
            ];
        g.add(
          lathe(
            [
              [0, 0],
              [r * 0.4, 0],
              [r * 0.44, 0.02],
              [r * 0.54, 0.36],
              [r * 0.57, 0.4],
              [r * 0.52, 0.4],
              [r * 0.5, 0.37],
              [0, 0.37],
            ],
            pot,
            0,
            0,
            0,
            36,
          ),
          cyl(r * 0.49, r * 0.49, 0.005, '#4a3a2c', 0, 0.368, 0, 28),
        );
        g.add(rod([0, 0.37, 0], [0.02, H * 0.62, -0.01], 0.016, '#6b5540', 0.009));
        const N = 22 + Math.round(r * 36),
          sc = Math.sqrt(r / 0.25);
        for (let k = 0; k < N; k++) {
          const t = k / N,
            a = k * 2.399 + R() * 0.3,
            len = (0.14 + R() * 0.08) * (1.1 - t * 0.4) * sc,
            s0 = 0.03 + R() * 0.08 * sc,
            p = new THREE.Group();
          p.position.set(0, H * (0.42 + 0.58 * t), 0);
          p.rotation.set(0, -a, 0.1 + t * 0.5 + R() * 0.3, 'YXZ');
          const lf = blob(len / 2, 0.005, len * 0.27, lm[k % 2], s0 + len / 2, 0, 0, 16);
          lf.rotation.z = -0.3;
          p.add(box(s0, 0.005, 0.005, isHand ? '#587858' : '#5c8766', s0 / 2, 0, 0), lf);
          g.add(p);
        }
        break;
      }
      case 'table': {
        const tm = woodM(isHand ? '#cca986' : c || '#d8bea2'),
          lw = woodM(isHand ? '#cca986' : '#c8ab8d'),
          ns = Math.max(1, Math.round(w / 0.62)),
          top = HT(0.75);
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].forEach(([a, b]) =>
          g.add(
            rod(
              [a * (w / 2 - 0.08), 0, b * (d / 2 - 0.08)],
              [a * (w / 2 - 0.1), top - 0.035, b * (d / 2 - 0.1)],
              0.016,
              lw,
              0.026,
            ),
          ),
        );
        g.add(
          rbox(w, 0.035, d, tm, 0, top - 0.035, 0, 0.012),
          box(w - 0.22, 0.07, d - 0.22, lw, 0, top - 0.105),
        );
        if (sizePreset || standaloneTable) break;
        if (builtin.seats !== false) {
          g.add(box(w * 0.7, 0.003, 0.32, fabric(isHand ? '#faf6ef' : '#ede8df'), 0, top, 0));
          for (let i = 0; i < ns; i++)
            [-1, 1].forEach((s) => {
              const x = -w / 2 + (w / ns) * (i + 0.5),
                z = s * (d / 2 - 0.17);
              g.add(box(0.36, 0.003, 0.26, fabric('#f4efe8'), x, top, z));
              plate(g, 0.11, x, top + 0.003, z);
              g.add(
                cyl(
                  0.028,
                  0.024,
                  0.09,
                  mat('#dfeef3', { transparent: true, opacity: 0.35, roughness: 0.05 }),
                  x + 0.14,
                  top + 0.003,
                  z - s * 0.09,
                  16,
                ),
              );
              const cz = s * (d / 2 + 0.16),
                cy = 0.44,
                cg = new THREE.Group();
              cg.position.set(x, 0, cz);
              cg.rotation.y = s > 0 ? Math.PI : 0;
              [
                [-0.16, -0.16],
                [0.16, -0.16],
                [-0.16, 0.16],
                [0.16, 0.16],
              ].forEach(([cx, czz]) =>
                cg.add(rod([cx, 0, czz], [cx * 0.85, cy, czz * 0.85], 0.01, lw, 0.015)),
              );
              const chairFabric = isHand ? (i % 2 === 0 ? '#be654d' : '#6b846b') : '#b87462';
              cg.add(rbox(0.38, 0.045, 0.38, fabric(chairFabric), 0, cy, 0, 0.02));
              cg.add(
                rod([-0.16, cy, -0.15], [-0.14, 0.82, -0.15], 0.01, lw),
                rod([0.16, cy, -0.15], [0.14, 0.82, -0.15], 0.01, lw),
              );
              cg.add(rbox(0.36, 0.13, 0.02, lw, 0, 0.68, -0.15, 0.01));
              g.add(cg);
            });
        }
        plantPot(g, 0, top + 0.003, 0, 1.05);
        break;
      }
      case 'roundtable': {
        const b = Math.min(0.25, w * 0.3),
          lw = woodM(isHand ? '#cca986' : '#c8ab8d'),
          top = HT(0.75);
        g.add(
          lathe(
            [
              [b, 0],
              [b, 0.015],
              [b * 0.8, 0.035],
              [0.06, 0.12],
              [0.045, (top * 0.35) / 0.75],
              [0.05, (top * 0.6) / 0.75],
              [0.12, top - 0.06],
              [0.18, top - 0.035],
            ],
            lw,
            0,
            0,
            0,
            40,
          ),
          cyl(
            w / 2,
            w / 2,
            0.035,
            woodM(isHand ? '#cca986' : c || '#d8bea2'),
            0,
            top - 0.035,
            0,
            64,
          ),
        );
        if (sizePreset || standaloneTable) break;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + 0.4,
            rr = w / 2 - 0.17;
          plate(g, 0.11, Math.cos(a) * rr, top + 0.0015, Math.sin(a) * rr);
        }
        plantPot(g, 0, top + 0.0015, 0, 1);
        break;
      }
      case 'counter': {
        const cm = mat(c || '#ede8df', { roughness: 0.45 }),
          stone = mat(f.topColor || '#f8f8f7', { roughness: 0.18 }),
          n = Math.max(1, Math.round(w / 0.6)),
          fz = d / 2 - 0.04;
        const ct = HT(0.86) - 0.04,
          hd = f.handles === false ? 'edge' : 'bar';
        g.add(
          box(w - 0.01, 0.1, d - 0.1, '#3f3c38', 0, 0, -0.05),
          box(w, ct - 0.1, d - 0.04, cm, 0, 0.1, -0.02),
        );
        fronts(g, -w / 2, ct - 0.18, w, 0.18, fz, n, 1, cm, hd);
        fronts(g, -w / 2, 0.1, w, ct - 0.28, fz, n, 1, cm, hd, Math.min(0.56, ct - 0.19));
        g.add(rbox(w + 0.01, 0.04, d, stone, 0, ct, 0, 0.004));
        if (f.uppers !== false) {
          const upperY = Math.max(1.48, ct + 0.66);
          g.add(box(w, 0.62, 0.01, mat('#faf7f2', { roughness: 0.3 }), 0, ct + 0.04, bz + 0.005));
          g.add(box(w, 0.7, 0.33, cm, 0, upperY, bz + 0.165));
          fronts(g, -w / 2, upperY, w, 0.7, bz + 0.33, n, 1, cm, hd, upperY + 0.08);
          g.add(
            box(
              w - 0.04,
              0.01,
              0.02,
              glowMat('#fff7e6', '#ffe9c4', 0.8, true),
              0,
              upperY - 0.01,
              bz + 0.29,
            ),
          );
        }
        if (showsCounterFixtures(f, state.furniture) && w >= 1.6) {
          const stx = w / 2 - 0.45;
          g.add(
            rbox(
              0.5,
              0.008,
              0.36,
              mat('#1f2937', { roughness: 0.1, metalness: 0.3 }),
              stx,
              ct + 0.042,
              0,
              0.004,
            ),
          );
          [-0.12, 0.12].forEach((ox) =>
            g.add(
              ring(0.08, 0.005, mat('#3f4c5e', { roughness: 0.2 }), stx + ox, ct + 0.048, 0),
              cyl(
                0.02,
                0.02,
                0.003,
                mat('#ff6b4a', { emissive: '#ff5522', emissiveIntensity: 0.4 }),
                stx + ox,
                ct + 0.048,
                0,
                16,
              ),
            ),
          );
          const skx = -w / 2 + 0.45,
            stm = mat('#cbd5e1', { metalness: 0.85, roughness: 0.28 });
          g.add(
            shell(0.46, 0.34, 0.02, 0.015, 0.03, stm, skx, ct + 0.042, 0),
            box(0.43, 0.002, 0.31, mat('#9aa1a8', { metalness: 0.8 }), skx, ct + 0.05, 0),
          );
          const cmm = chrome();
          g.add(
            tube(
              sinkTapPath(w * 1000, d * 1000, ct * 1000).map(
                (point) => point.map((value) => value / 1000) as [number, number, number],
              ),
              0.01,
              cmm,
            ),
          );
        } else if (showsCounterFixtures(f, state.furniture) && w >= 0.8) {
          g.add(rbox(0.36, 0.018, 0.25, woodM('#c8ab8d'), -w / 2 + 0.3, ct + 0.04, 0, 0.005));
          plantPot(g, w / 2 - 0.2, ct + 0.04, bz + 0.14, 0.9);
        }
        break;
      }
      case 'stove': {
        const sm = mat('#cbd5e1', { metalness: 0.8, roughness: 0.25 });
        g.add(
          rbox(w, 0.012, d, mat('#1f2937', { roughness: 0.1, metalness: 0.3 }), 0, 0.862, 0, 0.004),
        );
        (w / d > 1.4
          ? [
              [-w / 4, 0],
              [w / 4, 0],
            ]
          : [
              [-w / 4, -d / 4],
              [w / 4, -d / 4],
              [-w / 4, d / 4],
              [w / 4, d / 4],
            ]
        ).forEach(([x, z]) => {
          g.add(
            ring(0.08, 0.006, mat('#3f4c5e', { roughness: 0.2 }), x, 0.874, z),
            cyl(
              0.02,
              0.02,
              0.003,
              mat('#ff6b4a', { emissive: '#ff5522', emissiveIntensity: 0.4 }),
              x,
              0.874,
              z,
              16,
            ),
          );
          g.add(cyl(0.018, 0.02, 0.014, '#1f2937', x, 0.874, d / 2 - 0.04, 16));
        });
        if (f.hood !== false) {
          g.add(
            rbox(w, 0.06, 0.5, sm, 0, 1.55, bz + 0.25, 0.01),
            box(0.3, 0.72, 0.26, sm, 0, 1.61, bz + 0.13),
          );
          g.add(
            rot(
              box(
                w - 0.02,
                0.3,
                0.008,
                mat('#15181b', { roughness: 0.05, metalness: 0.5 }),
                0,
                1.58,
                bz + 0.38,
              ),
              -0.9,
            ),
            box(
              0.16,
              0.012,
              0.003,
              mat('#101214', { emissive: '#6fd0ff', emissiveIntensity: 0.6 }),
              0,
              1.575,
              bz + 0.502,
            ),
          );
        }
        break;
      }
      case 'ksink': {
        const st = mat('#cbd5e1', { metalness: 0.85, roughness: 0.28 }),
          inner = mat('#9aa1a8', { metalness: 0.8, roughness: 0.35 }),
          two = w >= 0.75,
          bw = two ? w * 0.42 : w * 0.7,
          bd = d * 0.66;
        g.add(box(w, 0.008, d, st, 0, 0.862, 0));
        (two ? [-w * 0.23, w * 0.23] : [0]).forEach((x) =>
          g.add(
            shell(bw, bd, 0.02, 0.015, 0.04, st, x, 0.862, 0.03),
            box(bw - 0.03, 0.002, bd - 0.03, inner, x, 0.87, 0.03),
            cyl(0.03, 0.03, 0.003, chrome(), x, 0.872, 0.03, 20),
          ),
        );
        const path = sinkTapPath(w * 1000, d * 1000).map(
            (point) => point.map((value) => value / 1000) as [number, number, number],
          ),
          fx = path[0][0],
          cm = chrome();
        g.add(cyl(0.025, 0.028, 0.03, cm, fx, 0.87, bz + 0.06, 20), tube(path, 0.012, cm));
        g.add(rot(box(0.012, 0.012, 0.09, cm, fx + 0.035, 0.98, bz + 0.09), -0.3));
        break;
      }
      case 'fridge': {
        const fm = f.integrated
            ? mat(c || '#ece8e1', { roughness: 0.45 })
            : mat(c || '#d5d9dd', { metalness: 0.7, roughness: 0.25 }),
          h = HT(1.8),
          fz = d / 2 - 0.05,
          scale = h / 1.8;
        g.add(
          box(w - 0.02, 0.06, d - 0.06, '#2a2c2e', 0, 0, -0.03),
          rbox(w, h - 0.06, d - 0.05, fm, 0, 0.06, -0.025, 0.02),
          box(w - 0.01, h - 0.07, 0.003, '#2a2c2e', 0, 0.065, fz + 0.0015),
        );
        if (w > 0.85) {
          [-1, 1].forEach((s) => {
            g.add(rbox(w / 2 - 0.004, h - 0.08, 0.04, fm, (s * w) / 4, 0.07, fz + 0.023, 0.012));
            pull(g, 0.8 * scale, true, s * 0.035, 1.05 * scale, fz + 0.043);
          });
          if (!f.integrated)
            g.add(box(0.1, 0.14, 0.003, screenMat('#2a6f8f'), -w / 4, 1.25 * scale, fz + 0.044));
        } else {
          g.add(
            rbox(w - 0.006, 1.06 * scale, 0.04, fm, 0, 0.72 * scale, fz + 0.023, 0.012),
            rbox(w - 0.006, 0.64 * scale, 0.04, fm, 0, 0.07 * scale, fz + 0.023, 0.012),
          );
          pull(g, 0.5 * scale, true, -w / 2 + 0.06, 1.05 * scale, fz + 0.043);
          pull(g, w * 0.5, false, 0, 0.64 * scale, fz + 0.043);
          if (!f.integrated)
            g.add(box(0.08, 0.1, 0.003, screenMat('#2a6f8f'), w * 0.22, 1.4 * scale, fz + 0.044));
        }
        break;
      }
      case 'toilet':
      case 'bidettoilet': {
        const cer = ceramic(),
          Rb = w * 0.45,
          zc = bz + d * 0.62,
          kz = (d * 0.37) / Rb,
          cm = chrome();
        g.add(
          rbox(w * 0.88, 0.4, d * 0.24, cer, 0, 0.36, bz + d * 0.12, 0.04),
          rbox(w * 0.92, 0.03, d * 0.27, cer, 0, 0.76, bz + d * 0.135, 0.012),
          cyl(0.022, 0.022, 0.006, cm, 0, 0.79, bz + d * 0.135, 20),
        );
        const ped = lathe(
          [
            [0, 0],
            [Rb * 0.62, 0],
            [Rb * 0.66, 0.02],
            [Rb * 0.56, 0.12],
            [Rb * 0.62, 0.22],
            [Rb * 0.92, 0.33],
            [Rb, 0.37],
          ],
          cer,
          0,
          0,
          zc,
          40,
        );
        const seat = cyl(
            Rb * 1.01,
            Rb * 1.01,
            0.022,
            mat('#ffffff', { roughness: 0.18 }),
            0,
            0.37,
            zc,
            40,
          ),
          lid = cyl(
            Rb * 0.97,
            Rb * 0.99,
            0.02,
            mat('#ffffff', { roughness: 0.18 }),
            0,
            0.392,
            zc,
            40,
          );
        ped.scale.z = seat.scale.z = lid.scale.z = kz;
        g.add(ped, seat, lid);
        [-1, 1].forEach((s) =>
          g.add(box(0.03, 0.02, 0.03, cm, s * w * 0.18, 0.39, zc - Rb * kz - 0.005)),
        );
        if (f.type === 'bidettoilet') {
          const plastic = mat('#f8fbfa', { roughness: 0.22 });
          g.add(rbox(w * 0.82, 0.085, d * 0.17, plastic, 0, 0.445, bz + d * 0.32, 0.02));
          g.add(rbox(w * 0.18, 0.045, d * 0.32, plastic, w * 0.43, 0.42, bz + d * 0.56, 0.016));
          g.add(
            box(w * 0.045, 0.004, d * 0.09, screenMat('#7fb7c1'), w * 0.43, 0.446, bz + d * 0.56),
          );
          g.add(cyl(0.01, 0.01, 0.004, chrome(), w * 0.43, 0.453, bz + d * 0.48, 12));
        }
        break;
      }
      case 'vanity': {
        const vm = mat(c || '#ede8df', { roughness: 0.5 }),
          stone = mat('#f8f8f7', { roughness: 0.18 }),
          nb = w >= 1.1 ? 2 : 1,
          cd = d - 0.04,
          cm = chrome();
        g.add(rbox(w, 0.45, cd, vm, 0, 0.33, bz + cd / 2, 0.008));
        fronts(g, -w / 2 + 0.005, 0.335, w - 0.01, 0.44, d / 2 - 0.04, nb, 2, vm, 'edge');
        g.add(rbox(w, 0.03, d, stone, 0, 0.78, 0, 0.006));
        const rb = Math.min(0.19, (w / nb) * 0.36);
        for (let i = 0; i < nb; i++) {
          const x = nb === 1 ? 0 : i ? w / 4 : -w / 4;
          g.add(
            lathe(
              [
                [0, 0],
                [rb * 0.55, 0],
                [rb * 0.85, 0.03],
                [rb, 0.1],
                [rb * 0.97, 0.12],
              ],
              ceramic({ side: THREE.DoubleSide }),
              x,
              0.81,
              0.03,
              40,
            ),
            cyl(0.018, 0.018, 0.003, cm, x, 0.812, 0.03, 16),
          );
          g.add(
            cyl(0.02, 0.022, 0.02, cm, x, 0.81, bz + 0.06, 16),
            tube(
              [
                [x, 0.83, bz + 0.06],
                [x, 1.03, bz + 0.06],
                [x, 1.07, bz + 0.11],
                [x, 1.03, bz + 0.15],
              ],
              0.01,
              cm,
            ),
            rot(box(0.01, 0.01, 0.06, cm, x, 1.05, bz + 0.04), 0.4),
          );
        }
        const mw = Math.min(w * 0.9, nb * 0.7);
        g.add(
          rbox(
            mw + 0.02,
            0.82,
            0.02,
            glowMat('#fff7e6', '#ffe9c4', 0.9, true),
            0,
            1.14,
            bz + 0.01,
            0.01,
          ),
          box(mw, 0.8, 0.01, mirror(), 0, 1.15, bz + 0.025),
        );
        plantPot(g, w / 2 - 0.1, 0.81, bz + 0.1, 0.7);
        g.add(rbox(0.18, 0.03, 0.12, fabric('#ede8df'), -w / 2 + 0.12, 0.81, 0.05, 0.012));
        break;
      }
      case 'shower': {
        const cm = chrome(),
          x = -w / 4;
        g.add(
          rbox(w, 0.05, d, mat('#f8f6f0', { roughness: 0.3 }), 0, 0, 0, 0.01),
          box(
            w * 0.6,
            0.003,
            0.05,
            mat('#9aa1a8', { metalness: 0.8, roughness: 0.3 }),
            0,
            0.05,
            bz + 0.08,
          ),
        );
        if (f.enclosure !== false) {
          [
            [w, 0.01, 0, d / 2 - 0.005],
            [0.01, d, w / 2 - 0.005, 0],
          ].forEach(([gw, gd, px, pz]) => {
            const p = box(gw, 1.95, gd, glassMat, px, 0.05, pz);
            p.castShadow = false;
            g.add(p);
          });
          g.add(
            box(0.02, 1.95, 0.02, frameMat, w / 2 - 0.01, 0.05, d / 2 - 0.01),
            box(0.02, 1.95, 0.03, frameMat, -w / 2 + 0.01, 0.05, d / 2 - 0.005),
            box(0.03, 1.95, 0.02, frameMat, w / 2 - 0.005, 0.05, bz + 0.01),
          );
          g.add(
            box(w, 0.015, 0.02, frameMat, 0, 1.985, d / 2 - 0.005),
            box(0.02, 0.015, d, frameMat, w / 2 - 0.005, 1.985, 0),
          );
        }
        g.add(
          rbox(0.14, 0.1, 0.04, cm, x, 1.0, bz + 0.02, 0.01),
          rod([x, 1.1, bz + 0.03], [x, 1.95, bz + 0.03], 0.012, cm),
        );
        g.add(
          tube(
            [
              [x, 1.95, bz + 0.03],
              [x, 2.02, bz + 0.06],
              [x, 2.03, bz + 0.22],
            ],
            0.01,
            cm,
          ),
          rbox(0.24, 0.012, 0.24, cm, x, 2.02, bz + 0.25, 0.004),
        );
        g.add(
          rot(cyl(0.015, 0.02, 0.2, cm, x + 0.1, 1.25, bz + 0.05, 16), 0.25),
          blob(0.03, 0.012, 0.03, cm, x + 0.1, 1.47, bz + 0.08, 16),
        );
        g.add(box(0.26, 0.012, 0.1, ceramic(), w / 2 - 0.2, 1.2, bz + 0.05));
        (
          [
            ['#76937f', 0.03, 0.18],
            ['#b87462', 0.025, 0.15],
            ['#ede8df', 0.028, 0.12],
          ] as [string, number, number][]
        ).forEach(([cc, r, hh], i) =>
          g.add(
            cyl(
              r,
              r,
              hh,
              mat(cc, { roughness: 0.3 }),
              w / 2 - 0.28 + i * 0.07,
              1.212,
              bz + 0.05,
              16,
            ),
          ),
        );
        break;
      }
      case 'bathtub': {
        const cer = isHand ? ceramic({ roughness: 0.35 }) : ceramic(),
          h = 0.56,
          t = 0.07,
          cm = isHand ? mat('#a89f91', { metalness: 0.4, roughness: 0.3 }) : chrome();
        g.add(shell(w, d, h, t, 0.16, cer), box(w - 0.1, 0.12, d - 0.1, cer, 0, 0, 0));
        g.add(
          box(
            w - 2 * t + 0.004,
            0.004,
            d - 2 * t + 0.004,
            mat(isHand ? '#9dcbe3' : '#bae6fd', {
              roughness: 0.06,
              transparent: true,
              opacity: 0.75,
            }),
            0,
            0.4,
            0,
          ),
        );
        const fx = w / 2 - t / 2;
        g.add(
          tube(
            [
              [fx, h - 0.02, 0],
              [fx, h + 0.12, 0],
              [fx - 0.06, h + 0.15, 0],
              [fx - 0.13, h + 0.1, 0],
            ],
            0.014,
            cm,
          ),
        );
        [-1, 1].forEach((s) => g.add(cyl(0.02, 0.02, 0.04, cm, fx, h, s * 0.1, 16)));
        g.add(
          rot(rbox(0.08, 0.16, 0.3, cer, -w / 2 + t + 0.06, h - 0.12, 0, 0.04), 0, 0, -0.5),
          rbox(
            0.22,
            0.05,
            0.16,
            fabric(isHand ? '#faf6ef' : '#ede8df'),
            fx - 0.05,
            h,
            d / 2 - 0.1,
            0.02,
          ),
        );
        if (isHand) {
          const caddy = rbox(
            Math.min(w * 0.3, 0.42),
            0.022,
            d * 0.96,
            woodM('#cca986'),
            0,
            h + 0.012,
            0,
            0.005,
          );
          const towel = cyl(0.028, 0.028, 0.13, fabric('#faf6ef'), -0.06, h + 0.035, 0, 16);
          towel.rotation.z = Math.PI / 2;
          const candle = cyl(0.02, 0.02, 0.035, ceramic({ roughness: 0.2 }), 0.06, h + 0.03, 0, 16);
          const flame = cyl(
            0.004,
            0.001,
            0.012,
            glowMat('#ffdd88', '#ff9933', 1.5),
            0.06,
            h + 0.052,
            0,
            8,
          );
          g.add(caddy, towel, candle, flame);
        }
        break;
      }
      case 'washer':
      case 'dryer': {
        const bm = mat(c || '#ffffff', { roughness: 0.25 }),
          R0 = Math.min(w, d) * 0.25,
          fz = d / 2 - 0.02;
        g.add(
          box(w - 0.02, 0.04, d - 0.04, '#8f969b', 0, 0, -0.02),
          rbox(w, 0.81, d - 0.02, bm, 0, 0.04, -0.01, 0.025),
        );
        g.add(
          box(w - 0.04, 0.1, 0.006, '#f1f5f9', 0, 0.72, fz + 0.003),
          rbox(0.18, 0.07, 0.01, bm, -w / 2 + 0.12, 0.735, fz + 0.006, 0.004),
        );
        g.add(box(0.12, 0.035, 0.003, screenMat('#1f6f6a'), w * 0.14, 0.745, fz + 0.007));
        const kn = cyl(0.03, 0.03, 0.02, chrome(), -w * 0.02, 0.75, fz + 0.016, 28);
        kn.rotation.x = Math.PI / 2;
        g.add(kn);
        const dr = new THREE.Mesh(
          new THREE.CircleGeometry(R0, 40),
          mat('#1b1f22', { roughness: 0.6 }),
        );
        dr.position.set(0, 0.4, fz + 0.004);
        g.add(dr);
        const rg = new THREE.Mesh(
          new THREE.TorusGeometry(R0 + 0.02, 0.022, 14, 48),
          mat('#c7cfd5', { metalness: 0.7, roughness: 0.25 }),
        );
        rg.position.set(0, 0.4, fz + 0.016);
        sh(rg);
        g.add(rg);
        const Rs = R0 * 1.42,
          cap = new THREE.Mesh(
            new THREE.SphereGeometry(Rs, 32, 12, 0, Math.PI * 2, 0, 0.78),
            mat(f.type === 'dryer' ? '#4a4038' : '#26343d', {
              roughness: 0.04,
              metalness: 0.2,
              transparent: true,
              opacity: 0.8,
            }),
          );
        cap.rotation.x = Math.PI / 2;
        cap.position.set(0, 0.4, fz + 0.012 - Rs * Math.cos(0.78));
        g.add(cap);
        g.add(box(w - 0.06, 0.004, 0.003, '#b9c3ca', 0, 0.08, fz + 0.002));
        break;
      }
      case 'crib': {
        const wm = woodM(c || '#c8ab8d');
        g.add(
          rbox(w - 0.09, 0.12, d - 0.09, fabric('#ffffff'), 0, 0.3, 0, 0.04),
          box(w - 0.06, 0.025, d - 0.06, wm, 0, 0.28),
        );
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].forEach(([a, b]) =>
          g.add(
            rbox(0.045, 0.95, 0.045, wm, a * (w / 2 - 0.022), 0, b * (d / 2 - 0.022), 0.008),
            blob(0.028, 0.028, 0.028, wm, a * (w / 2 - 0.022), 0.97, b * (d / 2 - 0.022), 14),
          ),
        );
        [-1, 1].forEach((s) => {
          const z = s * (d / 2 - 0.022),
            x = s * (w / 2 - 0.022);
          g.add(
            rbox(w - 0.05, 0.035, 0.03, wm, 0, 0.88, z, 0.008),
            rbox(w - 0.05, 0.035, 0.03, wm, 0, 0.25, z, 0.008),
            rbox(0.03, 0.035, d - 0.05, wm, x, 0.88, 0, 0.008),
            rbox(0.03, 0.035, d - 0.05, wm, x, 0.25, 0, 0.008),
          );
          for (let p = -w / 2 + 0.09; p < w / 2 - 0.05; p += 0.075)
            g.add(rod([p, 0.28, z], [p, 0.88, z], 0.009, wm, 0.009, 8));
          for (let p = -d / 2 + 0.09; p < d / 2 - 0.05; p += 0.075)
            g.add(rod([x, 0.28, p], [x, 0.88, p], 0.009, wm, 0.009, 8));
        });
        g.add(
          rbox(w * 0.5, 0.03, d - 0.14, fabric('#eedecb'), w * 0.12, 0.42, 0, 0.015),
          rbox(0.3, 0.06, 0.2, fabric('#ffffff'), -w / 2 + 0.22, 0.42, 0, 0.03),
        );
        const bx = -w * 0.3 + 0.1,
          bear = '#c8ab8d';
        g.add(
          blob(0.05, 0.06, 0.045, bear, bx, 0.5, 0.12),
          blob(0.045, 0.042, 0.04, bear, bx, 0.59, 0.12),
          blob(0.016, 0.016, 0.01, bear, bx - 0.032, 0.625, 0.12),
          blob(0.016, 0.016, 0.01, bear, bx + 0.032, 0.625, 0.12),
        );
        break;
      }
      case 'beanbag': {
        const fab = fabric(c || '#ede8df');
        g.add(
          blob(w * 0.5, 0.3, d * 0.5, fab, 0, 0.3, 0, 40),
          blob(w * 0.42, 0.22, d * 0.22, fab, 0, 0.5, bz + d * 0.26, 32),
        );
        break;
      }
      case 'sidetable': {
        const r = Math.min(w, d) / 2,
          bm = blackMetal();
        g.add(
          lathe(
            [
              [r * 0.55, 0],
              [r * 0.55, 0.012],
              [0.03, 0.035],
              [0.018, 0.3],
              [0.025, 0.5],
              [0.08, 0.52],
            ],
            bm,
            0,
            0,
            0,
            40,
          ),
          cyl(r, r * 0.98, 0.025, mat(c || '#f8f8f7', { roughness: 0.25 }), 0, 0.52, 0, 48),
        );
        book3d(g, -r * 0.2, 0.545, 0, 0.14, 0.18, 0.02, '#76937f', 0.2);
        mug3d(g, r * 0.2, 0.545, 0, '#ffffff');
        break;
      }
      case 'floorlamp': {
        const r = Math.min(w, d) / 2,
          lm = mat(c || '#2b2b2d', { roughness: 0.35, metalness: 0.5 });
        g.add(
          lathe(
            [
              [0, 0],
              [r * 0.55, 0],
              [r * 0.58, 0.012],
              [r * 0.5, 0.03],
              [0.02, 0.035],
            ],
            lm,
            0,
            0,
            0,
            40,
          ),
          rod([0, 0.03, 0], [0, 1.36, 0], 0.011, lm),
        );
        g.add(
          lathe(
            [
              [r * 0.85, 0],
              [r * 0.55, 0.36],
            ],
            glowMat('#fff6dd', '#ffdca0', 0.45),
            0,
            1.22,
            0,
            48,
          ),
          blob(0.035, 0.035, 0.035, glowMat('#fff', '#ffe2b0', 1.2), 0, 1.36, 0, 12),
        );
        g.add(ring(r * 0.85, 0.004, lm, 0, 1.22, 0), ring(r * 0.55, 0.004, lm, 0, 1.58, 0));
        const pl = new THREE.PointLight(0xffdfa8, 0, 4.8, 1.8);
        pl.position.set(0, 1.36, 0);
        pl.userData.isLocalLamp = true;
        pl.userData.nightIntensity = 3.8;
        g.add(pl);
        break;
      }
      case 'island': {
        const cm = mat(c || '#ede8df', { roughness: 0.45 }),
          stone = mat('#f8f8f7', { roughness: 0.18 }),
          cd = d - 0.3,
          n = Math.max(1, Math.round((w - 0.1) / 0.6)),
          cab = new THREE.Group(),
          fz = cd / 2 - 0.03;
        cab.add(
          box(w - 0.12, 0.1, cd - 0.08, '#3f3c38', 0, 0, -0.04),
          box(w - 0.1, 0.74, cd - 0.03, cm, 0, 0.1, -0.015),
        );
        fronts(cab, -w / 2 + 0.05, 0.64, w - 0.1, 0.2, fz, n, 1, cm, 'bar');
        fronts(cab, -w / 2 + 0.05, 0.1, w - 0.1, 0.54, fz, n, 1, cm, 'bar', 0.56);
        cab.rotation.y = Math.PI;
        cab.position.z = bz + cd / 2;
        g.add(cab);
        g.add(rbox(w, 0.05, d, stone, 0, 0.84, 0, 0.006));
        [-1, 1].forEach((s) => g.add(box(0.04, 0.84, d, stone, s * (w / 2 - 0.02), 0, 0)));
        const nb = Math.max(2, Math.round(w / 0.6));
        for (let i = 0; i < nb; i++) {
          const bx = -w / 2 + (w / nb) * (i + 0.5),
            bzPos = d / 2 - 0.12;
          const bg = new THREE.Group();
          bg.position.set(bx, 0, bzPos);
          const bm = blackMetal(),
            sy = 0.68,
            br = 0.17;
          [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ].forEach(([a, b]) =>
            bg.add(
              rod([a * br * 0.72, 0, b * br * 0.72], [a * br * 0.4, sy, b * br * 0.4], 0.01, bm),
            ),
          );
          bg.add(
            ring(Math.SQRT2 * br * (0.72 - 0.32 * 0.4), 0.007, bm, 0, 0.26, 0),
            cyl(br * 0.55, br * 0.55, 0.02, bm, 0, sy - 0.01, 0, 24),
          );
          bg.add(
            lathe(
              [
                [0, 0],
                [br * 0.85, 0],
                [br * 0.95, 0.02],
                [br * 0.97, 0.04],
                [br * 0.9, 0.06],
                [0, 0.065],
              ],
              fabric('#76937f'),
              0,
              sy,
              0,
              32,
            ),
          );
          g.add(bg);
        }
        g.add(rbox(0.32, 0.018, 0.22, woodM('#c8ab8d'), -w * 0.24, 0.89, 0, 0.005));
        g.add(
          lathe(
            [
              [0, 0],
              [0.06, 0],
              [0.14, 0.06],
              [0.15, 0.07],
            ],
            ceramic({ roughness: 0.3 }),
            w * 0.22,
            0.89,
            0,
            32,
          ),
        );
        for (let k = 0; k < 4; k++)
          g.add(
            blob(
              0.035,
              0.035,
              0.035,
              ['#d98c4a', '#76937f', '#b87462', '#eedecb'][k],
              w * 0.22 + Math.cos(k * 1.6) * 0.04,
              0.93 + (k === 3 ? 0.035 : 0),
              Math.sin(k * 1.6) * 0.04,
              14,
            ),
          );
        plantPot(g, -w * 0.26, 0.89, bz + 0.15, 0.9);
        break;
      }
      case 'barstool': {
        const r = Math.min(w, d) / 2,
          bm = blackMetal(),
          sy = 0.7;
        [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ].forEach(([a, b]) =>
          g.add(rod([a * r * 0.72, 0, b * r * 0.72], [a * r * 0.4, sy, b * r * 0.4], 0.011, bm)),
        );
        g.add(
          ring(Math.SQRT2 * r * (0.72 - 0.32 * 0.4), 0.008, bm, 0, 0.28, 0),
          cyl(r * 0.55, r * 0.55, 0.02, bm, 0, sy - 0.01, 0, 32),
        );
        g.add(
          lathe(
            [
              [0, 0],
              [r * 0.85, 0],
              [r * 0.95, 0.02],
              [r * 0.97, 0.045],
              [r * 0.9, 0.07],
              [0, 0.075],
            ],
            fabric(c || '#76937f'),
            0,
            sy,
            0,
            40,
          ),
        );
        break;
      }
      case 'waterheater': {
        const r = Math.min(d / 2, 0.23),
          L = w - 0.06,
          yc = 1.95,
          zc = bz + r + 0.02,
          tm = mat(c, { roughness: 0.35 }),
          cp = mat('#cfd4d8', { roughness: 0.4 });
        const tank = mesh(new THREE.CylinderGeometry(r, r, L, 40), tm);
        tank.rotation.z = Math.PI / 2;
        tank.position.set(0, yc, zc);
        g.add(tank);
        [-1, 1].forEach((s) =>
          g.add(
            blob(0.035, r * 0.99, r * 0.99, cp, (s * L) / 2, yc, zc, 32),
            box(0.05, r * 1.1, 0.02, '#9a9ea3', s * L * 0.3, yc - r * 0.55, bz + 0.01),
          ),
        );
        g.add(
          rbox(0.2, 0.09, 0.02, '#e7eaec', L * 0.18, yc - 0.05, zc + r * 0.93, 0.008),
          box(
            0.07,
            0.03,
            0.002,
            screenMat('#2f8f7a'),
            L * 0.18 - 0.04,
            yc - 0.02,
            zc + r * 0.93 + 0.011,
          ),
        );
        (
          [
            [-L * 0.3, '#3b7bbf'],
            [-L * 0.18, '#c0463a'],
          ] as [number, string][]
        ).forEach(([x, cc]) =>
          g.add(
            rod([x, yc - r * 0.8, zc], [x, 1.3, zc], 0.012, metal()),
            cyl(0.02, 0.02, 0.03, cc, x, 1.5, zc, 12),
          ),
        );
        break;
      }
      case 'tv': {
        const th = w * 0.5625,
          yb = 1.2 - th / 2,
          z = bz + 0.03;
        g.add(rbox(w * 0.6, th * 0.6, 0.03, '#222', 0, yb + th * 0.2, bz + 0.015, 0.01));
        g.add(
          rbox(
            w,
            th,
            0.025,
            mat('#18181a', { roughness: 0.4, metalness: 0.3 }),
            0,
            yb,
            z + 0.01,
            0.004,
          ),
          box(w - 0.016, th - 0.022, 0.002, screenMat('#1f2b3a'), 0, yb + 0.014, z + 0.0235),
          box(0.04, 0.006, 0.002, '#8a8a8e', 0, yb + 0.004, z + 0.0235),
        );
        break;
      }
      case 'aircon': {
        const am = mat(c, { roughness: 0.3 }),
          h = 1.8,
          fz = d / 2 - 0.005;
        g.add(
          rbox(w, 0.06, d, '#cfd3d6', 0, 0, 0, 0.015),
          rbox(w - 0.01, h - 0.06, d - 0.01, am, 0, 0.06, 0, 0.06),
        );
        g.add(
          rbox(w - 0.06, 1.0, 0.01, mat(lighter(c, 0.4), { roughness: 0.12 }), 0, 0.22, fz, 0.005),
          box(w - 0.1, 0.42, 0.01, '#3d4145', 0, 1.28, fz),
        );
        for (let i = 0; i < 8; i++)
          g.add(rot(box(w - 0.11, 0.012, 0.03, '#e4e7ea', 0, 1.3 + i * 0.05, fz + 0.008), -0.35));
        g.add(
          box(
            0.1,
            0.035,
            0.003,
            mat('#101214', { emissive: '#4fb3a5', emissiveIntensity: 0.7 }),
            0,
            1.12,
            fz + 0.006,
          ),
        );
        for (let i = 0; i < 8; i++)
          g.add(box(w - 0.12, 0.005, 0.004, '#b9bfc4', 0, 0.09 + i * 0.015, fz + 0.002));
        break;
      }
      case 'acwall': {
        const h = 0.3,
          am = mat(c, { roughness: 0.3 }),
          s = new THREE.Shape();
        s.moveTo(0, 0.02);
        s.lineTo(0, h);
        s.lineTo(d * 0.75, h);
        s.quadraticCurveTo(d, h, d, h * 0.55);
        s.quadraticCurveTo(d, 0, d * 0.55, 0);
        s.lineTo(0.02, 0);
        s.lineTo(0, 0.02);
        const geo = new THREE.ExtrudeGeometry(s, {
          depth: w - 0.02,
          bevelEnabled: true,
          bevelThickness: 0.01,
          bevelSize: 0.006,
          bevelSegments: 3,
          curveSegments: 16,
        });
        geo.rotateY(-Math.PI / 2);
        geo.translate((w - 0.02) / 2, 2.2, bz);
        g.add(mesh(geo, am));
        g.add(
          box(w - 0.12, 0.004, 0.07, '#3a3d40', 0, 2.19, bz + d * 0.55),
          rot(box(w - 0.12, 0.008, 0.06, am, 0, 2.18, bz + d * 0.72), 0.35),
        );
        g.add(
          box(
            0.06,
            0.018,
            0.002,
            mat('#101214', { emissive: '#4fb3a5', emissiveIntensity: 0.7 }),
            w * 0.3,
            2.2 + h * 0.5,
            bz + d + 0.007,
          ),
        );
        for (let i = 0; i < 6; i++)
          g.add(box(w - 0.12, 0.003, 0.008, '#d5d9dc', 0, 2.2 + h + 0.006, bz + 0.03 + i * 0.022));
        break;
      }
      case 'dishwasher': {
        const dm = mat(c || '#d5d9dd', { metalness: 0.7, roughness: 0.25 }),
          fz = d / 2 - 0.02;
        g.add(
          box(w - 0.01, 0.08, d - 0.07, '#3f3c38', 0, 0, -0.035),
          box(w - 0.005, 0.76, d - 0.03, '#8b9095', 0, 0.08, -0.015),
        );
        g.add(
          rbox(w - 0.006, 0.7, 0.02, dm, 0, 0.085, fz, 0.004),
          box(w - 0.006, 0.055, 0.02, '#26282a', 0, 0.785, fz),
        );
        for (let i = 0; i < 4; i++)
          g.add(
            box(
              0.012,
              0.006,
              0.002,
              mat('#101214', { emissive: i ? '#6fd0ff' : '#7fe08a', emissiveIntensity: 0.8 }),
              w * 0.1 + i * 0.03,
              0.81,
              fz + 0.011,
            ),
          );
        pull(g, w * 0.6, false, 0, 0.74, fz + 0.01);
        break;
      }
      case 'ovencol': {
        const cm = mat(c || '#dfcbba', { roughness: 0.5 }),
          h = HT(2.1),
          fz = d / 2 - 0.02,
          frm = mat('#1c1d1f', { roughness: 0.3, metalness: 0.5 }),
          gl = mat('#0b0c0d', { roughness: 0.03, metalness: 0.6 });
        g.add(
          box(w - 0.02, 0.08, d - 0.06, '#3f3c38', 0, 0, -0.03),
          box(w, h - 0.08, d - 0.02, cm, 0, 0.08, -0.01),
        );
        fronts(g, -w / 2, 0.08, w, 0.6, fz, 1, 2, cm, 'bar');
        fronts(g, -w / 2, 1.78, w, h - 1.8, fz, 1, 1, cm, 'bar', 1.84);
        [
          [0.7, 0.58],
          [1.3, 0.46],
        ].forEach(([y, ah]) => {
          g.add(
            box(w - 0.02, ah - 0.01, 0.02, frm, 0, y, fz + 0.01),
            box(w - 0.1, ah * 0.52, 0.003, gl, 0, y + ah * 0.1, fz + 0.021),
            box(w - 0.04, 0.06, 0.003, '#2a2c2e', 0, y + ah - 0.075, fz + 0.021),
          );
          g.add(
            box(
              0.08,
              0.022,
              0.002,
              mat('#101214', { emissive: '#ff9a3c', emissiveIntensity: 0.7 }),
              0,
              y + ah - 0.056,
              fz + 0.023,
            ),
          );
          pull(g, w * 0.7, false, 0, y + ah * 0.72, fz + 0.02);
        });
        break;
      }
      case 'purifier': {
        const pm = mat(c || '#f4f4f2', { roughness: 0.45 }),
          h = 0.72;
        g.add(
          rbox(w, h, d, pm, 0, 0, 0, Math.min(w, d) * 0.2),
          rbox(w - 0.05, 0.006, d - 0.05, '#8d959b', 0, h - 0.002, 0, 0.02),
        );
        for (let i = 0; i < 7; i++)
          g.add(
            box(
              w - 0.07,
              0.004,
              0.006,
              '#6f777d',
              0,
              h + 0.002,
              -d / 2 + 0.05 + (i * (d - 0.1)) / 6,
            ),
          );
        g.add(rbox(w - 0.06, 0.42, 0.006, fabric('#c8ccd0'), 0, 0.06, d / 2 - 0.001, 0.01));
        const rg = new THREE.Mesh(
          new THREE.TorusGeometry(0.03, 0.004, 8, 32),
          mat('#101214', { emissive: '#4fb3a5', emissiveIntensity: 0.8 }),
        );
        rg.position.set(0, 0.6, d / 2 + 0.002);
        g.add(rg);
        break;
      }
      case 'officechair': {
        const r = Math.min(w, d) * 0.46,
          bm = mat('#2b2b2d', { roughness: 0.45 }),
          cm = chrome();
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5,
            tx = Math.sin(a) * r * 0.95,
            tz = Math.cos(a) * r * 0.95;
          g.add(
            rod([0, 0.1, 0], [tx, 0.07, tz], 0.022, bm, 0.014, 10),
            cyl(0.008, 0.008, 0.03, bm, tx, 0.04, tz, 8),
            rot(cyl(0.026, 0.026, 0.03, '#111', tx, 0.026 - 0.015, tz, 16), 0, a, Math.PI / 2),
          );
        }
        g.add(
          cyl(0.05, 0.06, 0.05, bm, 0, 0.08, 0, 20),
          cyl(0.025, 0.025, 0.22, cm, 0, 0.12, 0, 16),
          cyl(0.036, 0.036, 0.12, bm, 0, 0.12, 0, 16),
          rbox(0.22, 0.05, 0.22, bm, 0, 0.34, 0.02, 0.01),
        );
        const seatColor = c || '#718096';
        g.add(
          rbox(w * 0.78, 0.03, d * 0.72, bm, 0, 0.38, 0.04, 0.01),
          rbox(w * 0.8, 0.08, d * 0.74, fabric(seatColor), 0, 0.4, 0.05, 0.035),
        );
        g.add(
          tube(
            [
              [0, 0.36, 0],
              [0, 0.38, bz + 0.12],
              [0, 0.6, bz + 0.07],
            ],
            0.02,
            bm,
          ),
        );
        const bf = shell(w * 0.72, 0.6, 0.03, 0.025, 0.08, bm);
        bf.rotation.x = Math.PI / 2 - 0.12;
        bf.position.set(0, 0.88, bz + 0.06);
        g.add(bf);
        g.add(
          rot(
            box(
              w * 0.68,
              0.56,
              0.006,
              mat('#5c6778', {
                roughness: 0.85,
                transparent: true,
                opacity: 0.88,
                side: THREE.DoubleSide,
              }),
              0,
              0.6,
              bz + 0.085,
            ),
            -0.12,
          ),
          rot(rbox(w * 0.5, 0.08, 0.03, fabric(seatColor), 0, 0.66, bz + 0.11, 0.015), -0.12),
        );
        g.add(
          rod([-0.05, 1.14, bz + 0.025], [-0.05, 1.22, bz + 0.015], 0.008, bm),
          rod([0.05, 1.14, bz + 0.025], [0.05, 1.22, bz + 0.015], 0.008, bm),
          rbox(w * 0.45, 0.12, 0.05, fabric('#5c6778'), 0, 1.2, bz + 0.02, 0.025),
        );
        [-1, 1].forEach((s) =>
          g.add(
            box(0.035, 0.22, 0.035, bm, s * w * 0.4, 0.42, 0.04),
            rbox(0.07, 0.03, d * 0.4, bm, s * w * 0.4, 0.63, 0.04, 0.012),
          ),
        );
        break;
      }
      case 'piano': {
        const pk = mat(c || '#242322', { roughness: 0.12, metalness: 0.1 }),
          bd = d * 0.5,
          kz = bz + bd,
          h = 1.25,
          kd = d * 0.22 - 0.03,
          iv = mat('#faf8f3', { roughness: 0.3 }),
          eb = mat('#111', { roughness: 0.25 }),
          kw = (w - 0.12) / 52;
        g.add(
          box(w, h, bd, pk, 0, 0, bz + bd / 2),
          rbox(w + 0.02, 0.03, bd + 0.03, pk, 0, h, bz + bd / 2 + 0.01, 0.008),
        );
        [-1, 1].forEach((s) =>
          g.add(
            rbox(0.06, 0.13, kd + 0.06, pk, s * (w / 2 - 0.03), 0.6, kz + (kd + 0.06) / 2, 0.01),
            box(0.05, 0.6, 0.05, pk, s * (w / 2 - 0.08), 0, kz + kd + 0.01),
            box(0.06, 0.04, d - bd, pk, s * (w / 2 - 0.08), 0, kz + (d - bd) / 2),
          ),
        );
        g.add(
          box(w - 0.12, 0.08, kd + 0.05, pk, 0, 0.6, kz + (kd + 0.05) / 2),
          box(w - 0.12, 0.1, 0.03, pk, 0, 0.68, kz + 0.015),
        );
        for (let i = 0; i < 52; i++) {
          const x = -w / 2 + 0.06 + kw * (i + 0.5);
          g.add(box(kw - 0.0015, 0.022, kd, iv, x, 0.68, kz + 0.03 + kd / 2));
          if (i < 51 && 'ACDFG'.includes('ABCDEFG'[i % 7]))
            g.add(box(kw * 0.58, 0.02, kd * 0.62, eb, x + kw / 2, 0.7, kz + 0.03 + kd * 0.31));
        }
        g.add(rot(box(w * 0.42, 0.18, 0.012, pk, 0, 0.84, kz + 0.012), -0.25));
        [-0.06, 0, 0.06].forEach((x) =>
          g.add(
            box(
              0.025,
              0.012,
              0.07,
              mat('#c9a35a', { metalness: 0.9, roughness: 0.3 }),
              x,
              0.05,
              kz + 0.03,
            ),
          ),
        );
        const mt = cyl(0.0, 0.05, 0.2, woodM('#5a3e2b'), w * 0.3, h + 0.03, bz + bd / 2, 4);
        mt.rotation.y = Math.PI / 4;
        g.add(mt);
        g.add(
          rot(box(0.14, 0.18, 0.015, woodM('#c8ab8d'), -w * 0.3, h + 0.03, bz + 0.06), -0.15),
          rot(box(0.11, 0.14, 0.002, '#9fb3c2', -w * 0.3, h + 0.05, bz + 0.07), -0.15),
        );
        break;
      }
      case 'treadmill': {
        const tm = mat(c || '#374151', { roughness: 0.55 }),
          bm = mat('#24262b', { roughness: 0.5 }),
          al = mat('#9a9ea3', { metalness: 0.6, roughness: 0.4 });
        g.add(
          rbox(w, 0.14, d - 0.25, tm, 0, 0.03, 0.125, 0.03),
          box(w - 0.16, 0.006, d - 0.5, '#141414', 0, 0.17, 0.15),
        );
        [-1, 1].forEach((s) =>
          g.add(box(0.07, 0.008, d - 0.45, al, s * (w / 2 - 0.05), 0.17, 0.15)),
        );
        [bz + 0.06, d / 2 - 0.06].forEach((z) =>
          [-1, 1].forEach((s) => g.add(box(0.06, 0.03, 0.06, bm, s * (w / 2 - 0.06), 0, z))),
        );
        g.add(rbox(w, 0.22, 0.32, tm, 0, 0, bz + 0.16, 0.05));
        [-1, 1].forEach((s) =>
          g.add(
            rod(
              [s * (w / 2 - 0.06), 0.15, bz + 0.2],
              [s * (w / 2 - 0.06), 1.15, bz + 0.3],
              0.025,
              bm,
              0.022,
            ),
            tube(
              [
                [s * (w / 2 - 0.06), 1.0, bz + 0.28],
                [s * (w / 2 - 0.06), 1.0, bz + 0.5],
                [s * (w / 2 - 0.07), 0.97, bz + 0.62],
              ],
              0.018,
              bm,
            ),
          ),
        );
        const cg = new THREE.Group();
        cg.position.set(0, 1.2, bz + 0.31);
        cg.rotation.x = -0.5;
        cg.add(
          rbox(w * 0.8, 0.2, 0.08, bm, 0, -0.1, 0, 0.02),
          box(w * 0.4, 0.11, 0.004, screenMat('#2a5d8f'), 0, -0.055, 0.041),
        );
        g.add(cg);
        break;
      }
      case 'radiator': {
        const rm = mat(c || '#f4f4f2', { roughness: 0.45 }),
          e = Number.isFinite(f.elev) ? M(Math.max(0, Math.min(6000, f.elev!))) : 0.15,
          h = HT(0.6),
          n = Math.min(120, Math.max(2, Math.round(w / 0.05)));
        g.add(box(w, h, d * 0.8, rm, 0, e, 0));
        for (let k = 1; k < n; k++)
          g.add(
            box(
              0.004,
              h - 0.04,
              0.004,
              mat('#d9d7d2'),
              -w / 2 + (k * w) / n,
              e + 0.02,
              d * 0.4 + 0.002,
            ),
          );
        g.add(box(w, 0.012, d * 0.8, mat('#e6e4df'), 0, e + h, 0));
        g.add(cyl(0.012, 0.012, e, chrome(), w / 2 - 0.04, 0, 0, 12));
        break;
      }
      case 'pipe': {
        const pm = mat(c || '#e7e3dc', { roughness: 0.35, metalness: 0.15 }),
          n = Number.isFinite(f.count) ? Math.max(1, Math.min(8, Math.round(f.count!))) : 2;
        if (f.vertical === false) {
          const r = Math.min(d / 2, 0.016),
            e = Number.isFinite(f.elev) ? M(Math.max(0, Math.min(6000, f.elev!))) : 0.2;
          for (let k = 0; k < n; k++) {
            const p = cyl(r, r, w, pm, 0, 0, 0, 14);
            p.rotation.z = Math.PI / 2;
            p.position.set(0, e + r + k * (2 * r + 0.02), bz + d - r);
            g.add(p);
          }
        } else {
          const r = Math.max(0.0005, Math.min((w / n) * 0.4, d / 2, 0.018)),
            top = HT(sceneCeiling);
          for (let k = 0; k < n; k++)
            g.add(cyl(r, r, top, pm, -w / 2 + ((k + 0.5) * w) / n, 0, bz + d - r - 0.002, 14));
        }
        break;
      }
      case 'accesspanel': {
        const e = Number.isFinite(f.elev) ? M(Math.max(0, Math.min(6000, f.elev!))) : 0.3,
          h = HT(0.4),
          pm = mat(c || '#f2efe9', { roughness: 0.7 });
        g.add(box(w, h, Math.max(0.008, d * 0.5), pm, 0, e, bz + Math.max(0.004, d * 0.25)));
        [
          [w, 0.008, 0, e],
          [w, 0.008, 0, e + h - 0.008],
        ].forEach(([bw, bh, x, y]) =>
          g.add(box(bw, bh, 0.004, mat('#9a948b'), x, y, bz + d * 0.5 + 0.002)),
        );
        [-1, 1].forEach((s) =>
          g.add(box(0.008, h, 0.004, mat('#9a948b'), s * (w / 2 - 0.004), e, bz + d * 0.5 + 0.002)),
        );
        break;
      }
      default:
        g.add(box(w, HT(0.8), d, c));
    }
  if (
    f.h &&
    [
      'bed',
      'sofa',
      'cornersofa',
      'vanity',
      'washer',
      'dryer',
      'dishwasher',
      'bench',
      'chair',
      'bookshelf',
    ].includes(f.type)
  ) {
    const bounds = new THREE.Box3().setFromObject(g),
      height = bounds.max.y - bounds.min.y;
    if (height > 0) {
      g.scale.y = M(f.h) / height;
    }
  }
  if (f.type === 'nightstand') g.scale.y = HT(0.5) / 0.5;
  const model =
    (sizePreset || standaloneTable) && !expanded
      ? fitFurnitureModel(g, { w: f.w, d: f.d, h: furnitureHeight(f) })
      : g;
  if (expanded) {
    model.position.x += wx(f.cx);
    model.position.z += wz(f.cy);
  } else model.position.set(wx(f.cx), bayCushionHeightOffset(f), wz(f.cy));
  model.rotation.y = (-(f.rot || 0) * Math.PI) / 180;
  model.userData.fid = f.id;
  attachHandDrawnEdges(model);
  return model;
}

function attachHandDrawnEdges(group: THREE.Object3D): void {
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  if (!isHand || !hdEdgeMat) return;
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    if (
      (o as THREE.Mesh).isMesh &&
      (o as THREE.Mesh).geometry &&
      !o.userData.skipEdge &&
      !o.userData.hasEdges &&
      (o as THREE.Mesh).material !== glassMat &&
      !o.userData.isHdEdge
    ) {
      meshes.push(o as THREE.Mesh);
    }
  });
  for (const m of meshes) {
    try {
      const edges = new THREE.EdgesGeometry(m.geometry, 26);
      const line = new THREE.LineSegments(edges, hdEdgeMat);
      line.userData.isHdEdge = true;
      line.raycast = () => {};
      m.add(line);
    } catch (e) {}
  }
}

function clearGroup(g: THREE.Object3D): void {
  const sharedMaterials = new Set<THREE.Material | null | undefined>(
    [
      ...matCache.values(),
      ...Object.values(floorMats),
      glassMat,
      wallMat,
      capMat,
      frameMat,
      sunBlockMat,
      edgeMat,
      skirtMat,
      hdEdgeMat,
    ].filter(Boolean),
  );
  const disposedGeometries = new Set<THREE.BufferGeometry>(),
    disposedMaterials = new Set<THREE.Material>();
  g.traverse((o) => {
    releaseBundledInstance(o);
    let parent: THREE.Object3D | null = o;
    while (parent && parent !== g) {
      if (parent.userData?.fid && o !== parent && parent.userData?.sharedModel) return;
      parent = parent.parent;
    }
    if ((o as THREE.Mesh).geometry && !disposedGeometries.has((o as THREE.Mesh).geometry)) {
      disposedGeometries.add((o as THREE.Mesh).geometry);
      (o as THREE.Mesh).geometry.dispose();
    }
    for (const m of (Array.isArray((o as THREE.Mesh).material)
      ? (o as THREE.Mesh).material
      : [(o as THREE.Mesh).material]) as THREE.Material[]) {
      if (m && !sharedMaterials.has(m) && !disposedMaterials.has(m)) {
        disposedMaterials.add(m);
        m.dispose();
      }
    }
  });
  g.clear();
}
const sunPassingDoors = new Set(['doorglass']);
type GlassDoor = Parameters<typeof hasDoorGlass>[0] & Parameters<typeof doorPane>[2];
const paneOf = (door: GlassDoor, width: number, height: number): DoorPane | undefined =>
  hasDoorGlass(door) ? doorPane(width, height, door) : undefined;
const mouldingWidth = 25;
function glazedLeaf(
  width: number,
  shown: number,
  thickness: number,
  pane: DoorPane,
  material: THREE.Material,
): THREE.Mesh[] {
  const right = width * 1000,
    top = shown * 1000,
    glassTop = Math.min(pane.high, top),
    parts = [
      ...aroundPane([0, right], [0, top], pane, thickness),
      ...aroundPane(
        [pane.left - mouldingWidth, pane.right + mouldingWidth],
        [pane.low - mouldingWidth, Math.min(pane.high + mouldingWidth, top)],
        pane,
        thickness + 0.02,
      ),
    ].map((geometry) => mesh(geometry, material));
  if (glassTop - pane.low > 1) {
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(M(pane.right - pane.left), M(glassTop - pane.low), 0.008),
      glassMat,
    );
    glass.position.set(width / 2, M((pane.low + glassTop) / 2), 0);
    parts.push(glass);
  }
  if (shown > 1.05)
    for (const face of [-1, 1]) {
      const plate = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 24), metal());
      plate.rotation.x = Math.PI / 2;
      plate.position.set(width - 0.05, 1, face * (thickness / 2 + 0.005));
      const neck = box(0.016, 0.016, 0.045, metal(), width - 0.05, 0.992);
      neck.position.z = face * (thickness / 2 + 0.03);
      const lever = box(0.115, 0.018, 0.014, metal(), width - 0.0995, 0.991);
      lever.position.z = face * (thickness / 2 + 0.05);
      parts.push(plate, neck, lever);
    }
  return parts;
}
let sunBlockMat: THREE.MeshBasicMaterial | undefined;
function outlineGeometry({ outline, holes }: WallOutline, depth: number): THREE.ExtrudeGeometry {
  const vectors = (points: Pair[]): THREE.Vector2[] =>
    points.map(([x, y]) => new THREE.Vector2(M(x), M(y)));
  const shape = new THREE.Shape(vectors(outline));
  holes.forEach((hole) => shape.holes.push(new THREE.Path(vectors(hole))));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}
function aroundPane(
  [from, to]: Pair,
  [low, high]: Pair,
  pane: DoorPane,
  depth: number,
): THREE.BufferGeometry[] {
  return wallOutlines({
    from,
    to,
    height: high - low,
    openings: [{ start: pane.left, end: pane.right, low: pane.low - low, high: pane.high - low }],
  }).map((piece) => outlineGeometry(piece, depth).translate(0, M(low), 0));
}
function sunBlockerMesh(width: number, height: number, depth: number, pane?: DoorPane): THREE.Mesh {
  sunBlockMat ||= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const [around] = pane ? aroundPane([0, width * 1000], [0, height * 1000], pane, depth) : [];
  const mesh = new THREE.Mesh(
    around?.translate(-width / 2, -height / 2, 0) || new THREE.BoxGeometry(width, height, depth),
    sunBlockMat,
  );
  mesh.userData.sunBlocker = mesh.userData.skipEdge = true;
  mesh.castShadow = !!study;
  mesh.raycast = () => {};
  return mesh;
}
function sunBlocker([x0, y0, x1, y1]: Rect, top: number, head = 2.1, door?: GlassDoor): void {
  const height = Math.min(head, top);
  if (height <= 0.001) return;
  const spanX = Math.abs(x1 - x0),
    spanY = Math.abs(y1 - y0),
    along = spanX >= spanY,
    width = Math.max(spanX, spanY);
  const mesh = sunBlockerMesh(
    M(width),
    height,
    M(Math.min(spanX, spanY)),
    door && paneOf(door, width, head * 1000),
  );
  if (!along) mesh.rotation.y = Math.PI / 2;
  mesh.position.set(wx((x0 + x1) / 2), height / 2, wz((y0 + y1) / 2));
  archUp.add(mesh);
}
let railMat: THREE.MeshStandardMaterial | undefined;
function railingGroup(start: Point, end: Point, height: number, thickness: number): THREE.Group {
  railMat ||= new THREE.MeshStandardMaterial({ color: '#4b4f50', roughness: 0.45, metalness: 0.5 });
  const group = new THREE.Group();
  group.position.set(wx(start.x), 0, wz(start.y));
  group.rotation.y = -Math.atan2(end.y - start.y, end.x - start.x);
  const parts = railingParts(
    M(Math.hypot(end.x - start.x, end.y - start.y)),
    height,
    M(thickness),
  ).map(({ x, y, w, h, d }) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0));
  if (!parts.length) return group;
  const mesh = new THREE.Mesh(mergeGeometries(parts), railMat);
  parts.forEach((part) => part.dispose());
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}
function wallBox([x0, y0, x1, y1]: Rect, yb: number, yt: number, m?: THREE.Material[]): void {
  if (yt - yb <= 0.001) return;
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  const o = new THREE.Mesh(
    new THREE.BoxGeometry(M(x1 - x0), yt - yb, M(y1 - y0)),
    m || [wallMat, wallMat, capMat, wallMat, wallMat, wallMat],
  );
  o.position.set(wx((x0 + x1) / 2), (yb + yt) / 2, wz((y0 + y1) / 2));
  o.castShadow = o.receiveShadow = true;
  o.userData.hasEdges = true;
  archUp.add(o);

  const ln = new THREE.LineSegments(
    new THREE.EdgesGeometry(o.geometry),
    isHand ? hdEdgeMat : edgeMat,
  );
  ln.position.copy(o.position);
  ln.userData.walkOnly = !isHand;
  ln.visible = isHand || opt.mode === 'walk';
  archUp.add(ln);
  if (yb <= 0.001) {
    const p = o.geometry.parameters,
      sh = Math.min(0.12, yt),
      sk = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.02, sh, p.depth + 0.02), skirtMat);
    sk.position.set(o.position.x, sh / 2, o.position.z);
    sk.userData.walkOnly = true;
    sk.visible = opt.mode === 'walk';
    archUp.add(sk);
  }
}
const edgeMat = new THREE.LineBasicMaterial({ color: 0x6f675b }),
  skirtMat = new THREE.MeshStandardMaterial({ color: '#8b7f6e', roughness: 0.6 });
function shapeOf(poly: Polygon, flip?: boolean): THREE.Shape {
  const s = new THREE.Shape();
  poly.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](wx(x), flip ? wz(y) : -wz(y)));
  return s;
}

const liveSource = () => ({
  WALLS,
  ANGLED_WALLS,
  WINS,
  DOORS,
  SLIDES,
  ROOMS,
  wallHeightOf,
  state,
  active: true,
  cut: opt.cut >= H ? Infinity : opt.cut,
  floorVoids: levelVoids(state),
  ceilingVoids: ceilingVoidsOf(state, state.activeLevelId),
});
function ceilingVoidsOf(project: Project, levelId: string | undefined) {
  const stack = levelStack(project),
    index = stack.findIndex((level) => level.id === levelId) + 1;
  return index > 0 && index < stack.length ? levelVoids(project, stack[index].id) : [];
}
function levelSource(project: Project, levelId: string) {
  const floor = levelProject(project, levelId),
    architecture: Architecture = JSON.parse(JSON.stringify(floor.architecture || {})),
    normalized = normalizeArchitecture({ walls: [], ...architecture }),
    heights = new Map(
      normalized.wallSegments.map((segment) => [
        signatureOfWall((segment.legacyRect || []) as LegacyWall),
        segment.height,
      ]),
    );
  return {
    WALLS: normalized.walls,
    ANGLED_WALLS:
      architecture.angledWalls || normalized.wallSegments.filter((segment) => !segment.legacyRect),
    WINS: architecture.windows || [],
    DOORS: architecture.doors || [],
    SLIDES: architecture.slides || [],
    ROOMS: architecture.rooms || [],
    wallHeightOf: (wall: LegacyWall) => heights.get(signatureOfWall(wall)),
    state: { demolished: [], ...floor, furniture: floor.furniture || [], rooms: floor.rooms || {} },
    active: false,
    cut: Infinity,
    floorVoids: levelVoids(project, levelId),
    ceilingVoids: ceilingVoidsOf(project, levelId),
  };
}
function shapeWithVoids(
  poly: Polygon,
  voids: ReturnType<typeof levelVoids>,
  flip?: boolean,
): THREE.Shape {
  const shape = shapeOf(poly, flip);
  for (const opening of voids) {
    const hole = convexIntersection(poly, opening.poly);
    if (polygonArea(hole) < 10000) continue;
    shape.holes.push(new THREE.Path(shapeOf(hole, flip).getPoints()));
  }
  return shape;
}
function buildArch() {
  ceilingMats.forEach((_, material) => material.dispose());
  ceilingMats.clear();
  clearGroup(archFloor);
  clearGroup(archUp);
  clearGroup(lampG);
  doors.length = 0;
  colliders = [];
  lintels = [];
  buildArchFrom(liveSource());
  attachHandDrawnEdges(archUp);
  lampWalls = colliders
    .filter(([, , , , , low]) => low !== 0)
    .map(([x0, z0, x1, z1, thick, low]) => ({ ...wallBlocker([x0, z0, x1, z1, thick]), low }));
  lampWalls.push(...lintels);
  applyLight();
  applyGrow();
  buildLevels();
}
function buildLevels() {
  if (!levelsG) return;
  clearGroup(levelsG);
  const stack = levelStack(state),
    index = stack.findIndex((level) => level.active),
    mode = levelState.visibility3d;
  if (stack.length < 2 || mode === 'active') return updateGround(stack, index);
  const kept = [archFloor, archUp, lampG, colliders] as const,
    keptDoors = doors.splice(0);
  try {
    stack.forEach((level, i) => {
      if (level.active || (mode === 'below' && i > index)) return;
      const root = new THREE.Group();
      root.position.y = M(level.elevation - stack[index].elevation);
      root.userData.levelId = level.id;
      archFloor = new THREE.Group();
      archUp = new THREE.Group();
      lampG = new THREE.Group();
      colliders = [];
      const source = levelSource(state, level.id);
      buildArchFrom(source);
      const objects = new THREE.Group();
      source.state.furniture
        .filter(
          (f) => !/^(window|door)/.test(f.type) && f.type !== 'customglb' && !bundledVariant(f),
        )
        .forEach((f, rank) => {
          const group = buildFurniture(f, source.state.furniture);
          layerFurniture(group, rank);
          objects.add(group);
        });
      clearGroup(lampG);
      root.add(archFloor, archUp, objects);
      root.traverse((o) => {
        delete o.userData.fid;
        delete o.userData.room;
        delete o.userData.door;
        delete o.userData.initialDoor;
        delete o.userData.initialWindow;
        o.userData.levelId = level.id;
      });
      attachHandDrawnEdges(archUp);
      levelsG.add(root);
    });
  } finally {
    [archFloor, archUp, lampG, colliders] = kept;
    doors.splice(0, doors.length, ...keptDoors);
  }
  updateGround(stack, index);
  updateShadowBounds();
}
function updateGround(stack: ReturnType<typeof levelStack>, index: number): void {
  if (!ground) return;
  const datum = stack.find((level) => level.elevation === 0) || stack[0];
  ground.position.y = M(datum.elevation - (stack[index]?.elevation || 0)) - 0.015;
}

type ArchSource = ReturnType<typeof levelSource>;
type ArchWallSpan = LegacyWall | Rect;
type WindowSpecOf = ReturnType<typeof windowSpec>;
type ArchVoid = { start: number; end: number; low: number; high: number };

const lightOver = (type: string | undefined, height: number): number | undefined =>
  type === 'low' || height < 1900 ? M(height) : undefined;
const openingGap = (f: Furniture): LightGap => {
  if (f.type.startsWith('door')) return { high: 2.1 };
  const { sill, head } = windowSpec(f);
  return { low: sill > 0 ? M(sill) : undefined, high: M(head) };
};
function poseLeaf({ node, axis, closed, opened }: SceneLeaf, amount: number): void {
  const value = closed + (opened - closed) * amount;
  if (axis === 'turn') node.rotation.y = value;
  else node.position.x = value;
}
function registerDoor(
  leaves: Omit<SceneLeaf, 'open' | 'cur'>[],
  top: number,
  open: boolean,
  id?: string,
): void {
  const door: SceneDoor = {
    id,
    top,
    leaves: leaves.map((leaf) => ({ ...leaf, open, cur: Number(open) })),
  };
  door.leaves.forEach((leaf) => {
    leaf.node.userData.door = door;
    poseLeaf(leaf, leaf.cur);
  });
  doors.push(door);
}
function aimedLeaf({ leaves }: SceneDoor): number {
  const base = leaves[0].node.parent!,
    local = ray.ray.clone().applyMatrix4(base.matrixWorld.clone().invert()),
    x = local.origin.x - (local.origin.z / local.direction.z) * local.direction.x,
    next = leaves.findIndex(({ closed, to }) => x < closed + to);
  return next < 0 ? leaves.length - 1 : next;
}
function toggleLeaves(door: SceneDoor): void {
  const { leaves } = door;
  if (leaves[0].axis === 'turn' || leaves.length === 1) {
    leaves.forEach((leaf) => (leaf.open = !leaf.open));
    return;
  }
  const aimed = aimedLeaf(door);
  leaves.forEach((leaf, index) => (leaf.open = index === aimed && !leaf.open));
}

function buildArchFrom(source: ArchSource) {
  const { WALLS, ANGLED_WALLS, WINS, DOORS, SLIDES, ROOMS, wallHeightOf, state } = source;
  const cut = source.cut;
  const ceilingY = M(projectCeilingHeight(state.architecture, state.demolished));
  const top = Math.min(cut, ceilingY);
  if (source.active) sceneCeiling = ceilingY;
  const seams = roomSeamQuads({
    rooms: ROOMS,
    walls: WALLS,
    voids: [...source.floorVoids, ...source.ceilingVoids],
    outdoor: (room) => isBalcony(room, state.rooms?.[room.id]),
  });
  const daylit = daylitRooms({
    rooms: ROOMS,
    openings: [...WINS, ...[...SLIDES, ...DOORS.filter(hasDoorGlass)].map(({ rect }) => rect)],
    furniture: state.furniture,
    outdoor: (id) =>
      isBalcony(
        ROOMS.find((room) => room.id === id)!,
        state.rooms?.[id],
      ),
  });
  if (wallMat)
    wallMat.color.set(
      editorPreferences.renderStyle === 'handDrawn'
        ? '#f9f4ec'
        : state.finishes?.wallColor || defaultFinishes.wallColor,
    );
  ROOMS.forEach((r) => {
    const m = floorMat(state.rooms[r.id]?.mat || r.mat, state.rooms[r.id]?.layout),
      bay = r.counted === false;
    const geo = bay
      ? new THREE.ExtrudeGeometry(shapeOf(r.poly), { depth: 0.45, bevelEnabled: false })
      : new THREE.ShapeGeometry(shapeWithVoids(r.poly, source.floorVoids));
    geo.rotateX(-Math.PI / 2);
    const fl = new THREE.Mesh(geo, bay ? [m, mat('#e9e4da')] : m);
    fl.receiveShadow = true;
    fl.userData.room = r.id;
    if (bay) {
      fl.castShadow = true;
      archUp.add(fl);
    } else archFloor.add(fl);
    for (const quad of bay ? [] : seams.get(r.id) || []) {
      const sg = new THREE.ShapeGeometry(shapeOf(quad));
      sg.rotateX(-Math.PI / 2);
      const seam = new THREE.Mesh(sg, m);
      seam.position.y = -0.0005;
      seam.receiveShadow = true;
      seam.userData.room = r.id;
      archFloor.add(seam);
    }

    const cg = new THREE.ShapeGeometry(shapeWithVoids(r.poly, source.ceilingVoids, true));
    cg.rotateX(Math.PI / 2);
    const ceil = new THREE.Mesh(
      cg,
      ceilingMaterial(
        state.finishes?.ceilingColor || defaultFinishes.ceilingColor,
        daylit.has(r.id),
      ),
    );
    ceil.position.y = ceilingY;
    ceil.visible = cut >= ceilingY;
    ceil.userData.ceiling = true;
    ceil.castShadow = !!study;
    archUp.add(ceil);
    for (const quad of bay ? [] : seams.get(r.id) || []) {
      const sg = new THREE.ShapeGeometry(shapeOf(quad, true));
      sg.rotateX(Math.PI / 2);
      const seam = new THREE.Mesh(sg, ceil.material);
      seam.position.y = ceilingY - 0.0005;
      seam.visible = cut >= ceilingY;
      seam.userData.ceiling = true;
      archUp.add(seam);
    }
    if (r.at) {
      const lamp = new THREE.Mesh(
        new THREE.CircleGeometry(0.22, 32).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: '#fff',
          emissive: '#fff2d6',
          emissiveIntensity: 0.3,
        }),
      );
      lamp.position.set(wx(r.at[0]), ceilingY - 0.022, wz(r.at[1]));
      lamp.userData = { room: r.id, light: `room:${r.id}`, shown: cut >= ceilingY };
      lampG.add(lamp);
      const pl = new THREE.PointLight(0xffd9a8, 0, 7, 1.6);
      pl.position.set(wx(r.at[0]), ceilingY - 0.25, wz(r.at[1]));
      pl.userData = { room: r.id, light: `room:${r.id}` };
      lampG.add(pl);
    }
  });
  const railMat = mat('#2f3237', { roughness: 0.45, metalness: 0.35 });
  for (const opening of source.floorVoids || [])
    for (const [a, b] of opening.rails) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = M(Math.hypot(dx, dy));
      if (length < 0.05) continue;
      const rail = new THREE.Group();
      rail.position.set(wx((a[0] + b[0]) / 2), 0, wz((a[1] + b[1]) / 2));
      rail.rotation.y = -Math.atan2(dy, dx);
      rail.userData.balustrade = opening.stairId;
      const top = new THREE.Mesh(new THREE.BoxGeometry(length + 0.04, 0.04, 0.05), railMat);
      top.position.y = 0.98;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(length, 0.86, 0.012), glassMat);
      glass.position.y = 0.51;
      rail.add(top, glass);
      for (const end of [-length / 2, length / 2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), railMat);
        post.position.set(end, 0.5, 0);
        post.castShadow = true;
        rail.add(post);
      }
      archUp.add(rail);
    }
  [...DOORS, ...SLIDES].forEach((d) => {
    const [x0, y0, x1, y1] = d.rect;
    const s = box(
      M(x1 - x0),
      0.012,
      M(y1 - y0),
      mat('#d8d0c0', { roughness: 0.3 }),
      wx((x0 + x1) / 2),
      0,
      wz((y0 + y1) / 2),
    );
    s.castShadow = false;
    archFloor.add(s);
  });

  const userWindows = state.furniture.filter((f) => f.type.startsWith('window'));
  const userDoors = state.furniture.filter((f) => f.type.startsWith('door'));

  const insideRoom = (px: number, py: number, rooms: typeof ROOMS = ROOMS): boolean =>
    rooms.some((room) => {
      const polygon = room.poly;
      if (!polygon || polygon.length < 3) return false;
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i],
          b = polygon[j];
        if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0])
          inside = !inside;
      }
      return inside;
    });
  const indoorRooms = ROOMS.filter((room) => !isBalcony(room, state.rooms?.[room.id]));
  const indoorSide = (f: Furniture): number => {
    const angle = ((f.rot || 0) * Math.PI) / 180,
      reach = (f.d || 200) / 2 + 150,
      nx = -Math.sin(angle) * reach,
      ny = Math.cos(angle) * reach;
    return (
      Number(insideRoom(f.cx + nx, f.cy + ny, indoorRooms)) -
      Number(insideRoom(f.cx - nx, f.cy - ny, indoorRooms))
    );
  };
  const addBayWindow = (f: Furniture, horiz: boolean, wall: ArchWallSpan | null = null) => {
    const isProject = f.type === 'windowproject';
    const width = M(f.w),
      projection = Math.max(0.35, M(f.d));
    const spec = windowSpec(f),
      sill = M(spec.sill),
      head = M(spec.head);
    const wallThickness = wall
      ? M(horiz ? Math.abs(wall[3] - wall[1]) : Math.abs(wall[2] - wall[0]))
      : 0.18;
    const wallHalf = Math.max(0.06, wallThickness / 2);

    const normalX = horiz ? 0 : -1,
      normalY = horiz ? 1 : 0;
    const probe = Math.max(300, (wallThickness * 1000) / 2 + 200);
    const insidePlus = insideRoom(f.cx + normalX * probe, f.cy + normalY * probe);
    const insideMinus = insideRoom(f.cx - normalX * probe, f.cy - normalY * probe);

    const manualFlip = ((Math.round((f.rot || 0) / 180) % 2) + 2) % 2 === 1;
    const outward = insidePlus !== insideMinus ? (insidePlus ? -1 : 1) : manualFlip ? -1 : 1;
    const group = new THREE.Group();
    group.position.set(wx(f.cx), 0, wz(f.cy));
    group.rotation.y = horiz ? 0 : -Math.PI / 2;
    const put = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      material: THREE.Material,
    ) => {
      if (h <= 0.001) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z * outward);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    const wallFinish = mat('#aba499', { roughness: 0.94 });
    const plaster = mat('#d4d0c9', { roughness: 0.85 });
    const sillMat = mat('#e9e5de', { roughness: 0.7 });
    const outerZ = wallHalf + projection;
    const returnDepth = projection + wallHalf;
    const returnMid = (outerZ - wallHalf) / 2 + wallHalf;
    const cheek = 0.13;
    const innerWidth = Math.max(0.3, width - cheek * 2);

    if (isProject) {
      put(width, sill, 0.13, 0, sill / 2, outerZ - 0.065, wallFinish);
      put(width, 0.13, returnDepth, 0, 0.065, returnMid, wallFinish);
    }

    [-1, 1].forEach((side) => {
      const sideHeight = isProject ? top : Math.min(head, top);
      put(
        cheek,
        sideHeight,
        returnDepth,
        side * (width / 2 - cheek / 2),
        sideHeight / 2,
        returnMid,
        plaster,
      );
    });

    if (isProject && top > head) {
      const lintelHeight = top - head;
      put(width, lintelHeight, cheek, 0, head + lintelHeight / 2, outerZ - cheek / 2, wallFinish);
    }
    put(width + 0.08, 0.085, returnDepth + 0.08, 0, sill - 0.042, returnMid, sillMat);

    put(innerWidth, head - sill - 0.12, 0.028, 0, (head + sill) / 2, outerZ - 0.015, glassMat);
    const paneHeight = head - sill;
    const frameDepth = 0.06;
    [-innerWidth / 2, 0, innerWidth / 2].forEach((x) => {
      put(0.045, paneHeight, frameDepth, x, (sill + head) / 2, outerZ, frameMat);
    });
    [sill, head, sill + paneHeight * 0.52].forEach((y) => {
      put(innerWidth + 0.05, 0.045, frameDepth, 0, y, outerZ, frameMat);
    });

    put(innerWidth, 0.06, returnDepth, 0, sill, returnMid, sillMat);
    group.userData.fid = f.id;
    archUp.add(group);
  };
  const placedBayWindows = new Set();
  const placedStandardWindows = new Set();
  const coveredWindowSpans = new Map<string, Pair[]>();
  const coverWindow = (f: Furniture, a: number, b: number) => {
    if (!coveredWindowSpans.has(f.id)) coveredWindowSpans.set(f.id, []);
    coveredWindowSpans.get(f.id)!.push([a, b]);
  };
  const sillBoardMat = mat('#f1eee8', { roughness: 0.55 });
  const addSillBoard = (
    f: Furniture,
    spec: WindowSpecOf,
    horiz: boolean,
    wall: ArchWallSpan | null,
  ) => {
    if (!spec.board) return;
    const half = wall
      ? (horiz ? Math.abs(wall[3] - wall[1]) : Math.abs(wall[2] - wall[0])) / 2
      : (f.d || 200) / 2;
    const centre = wall
      ? horiz
        ? (wall[1] + wall[3]) / 2
        : (wall[0] + wall[2]) / 2
      : horiz
        ? f.cy
        : f.cx;
    const sign = interiorSign(
      { ...f, cx: horiz ? f.cx : centre, cy: horiz ? centre : f.cy },
      insideRoom,
      horiz,
      half,
    );
    const y1 = M(spec.sill),
      y0 = y1 - M(spec.board.thickness);
    const fallback = horiz
      ? Math.cos(((f.rot || 0) * Math.PI) / 180) < 0
        ? -1
        : 1
      : Math.sin(((f.rot || 0) * Math.PI) / 180) > 0
        ? -1
        : 1;
    sillBoardRects(f, spec, { horiz, centre, half, sign: sign || fallback }).forEach((r) => {
      const o = new THREE.Mesh(
        new THREE.BoxGeometry(M(r[2] - r[0]), y1 - y0, M(r[3] - r[1])),
        sillBoardMat,
      );
      o.position.set(wx((r[0] + r[2]) / 2), (y0 + y1) / 2, wz((r[1] + r[3]) / 2));
      o.castShadow = o.receiveShadow = true;
      o.userData.fid = f.id;
      archUp.add(o);
    });
  };
  const masonryTop = (f: Furniture, spec: WindowSpecOf): number =>
    M(spec.sill - (spec.board ? spec.board.thickness : 0));
  const addUserWindow = (
    f: Furniture,
    horiz: boolean,
    wall: ArchWallSpan | null = null,
    limit: number = top,
  ) => {
    if (f.type === 'windowbay' || f.type === 'windowproject') {
      if (!placedBayWindows.has(f.id)) {
        addBayWindow(f, horiz, wall);
        placedBayWindows.add(f.id);
      }
      return;
    }
    if (placedStandardWindows.has(f.id)) return;
    const spec = windowSpec(f),
      sill = M(spec.sill),
      head = Math.min(M(spec.head), limit),
      gh = head - sill;
    placedStandardWindows.add(f.id);
    if (gh <= 0.01) return;
    addSillBoard(f, spec, horiz, wall);
    const L = M(f.w),
      cx = wx(f.cx),
      cz = wz(f.cy);
    if (isWalkThrough(f)) {
      addOpeningLeaves(f, archUp, [cx, cz], L, [sill, head], horiz ? 0 : 90);
      return;
    }
    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(horiz ? L : 0.025, gh, horiz ? 0.025 : L),
      glassMat,
    );
    pane.position.set(cx, sill + gh / 2, cz);
    pane.userData.fid = f.id;
    archUp.add(pane);
    const n = spec.sections;
    for (let k = 0; k <= n; k++) {
      const t = -L / 2 + (k * L) / n,
        frame = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? 0.045 : 0.045, gh, horiz ? 0.045 : 0.045),
          frameMat,
        );
      frame.position.set(cx + (horiz ? t : 0), sill + gh / 2, cz + (horiz ? 0 : t));
      archUp.add(frame);
    }
    [sill, head].forEach((y) => {
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(horiz ? L : 0.045, 0.045, horiz ? 0.045 : L),
        frameMat,
      );
      frame.position.set(cx, y, cz);
      archUp.add(frame);
    });
  };

  const addOpeningLeaves = (
    f: Furniture,
    parent: THREE.Object3D,
    [x, z]: Pair,
    width: number,
    [low, high]: Pair,
    wallAngle: number,
    parentAngle: number = 0,
  ) => {
    const flipped = Math.cos((((f.rot || 0) - wallAngle) * Math.PI) / 180) < 0,
      glazed = f.type.startsWith('window') || f.type === 'doorglass',
      height = high - low,
      middle = low + height / 2;
    const base = new THREE.Group();
    base.position.set(x, 0, z);
    base.rotation.y = ((parentAngle - wallAngle - (flipped ? 180 : 0)) * Math.PI) / 180;
    parent.add(base);
    const put = (
      target: THREE.Object3D,
      [w, h, d]: [number, number, number],
      [px, py, pz]: [number, number, number],
      material: THREE.Material,
    ) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      part.position.set(px, py, pz);
      part.userData.fid = f.id;
      target.add(part);
      return part;
    };
    put(base, [width, 0.05, 0.08], [0, high, 0], frameMat);
    if (glazed) {
      put(base, [width, 0.02, 0.08], [0, low + 0.01, 0], frameMat);
      for (const side of [-1, 1])
        put(base, [0.03, height, 0.08], [(side * width) / 2, middle, 0], frameMat);
    }
    const leaves = openingLeaves({ ...f, w: width * 1000 }, indoorSide(f)),
      layers = Math.max(...leaves.map((leaf) => leaf.layer));
    const build = (leaf: (typeof leaves)[number]): Omit<SceneLeaf, 'open' | 'cur'> => {
      const node = new THREE.Group(),
        hinge = M(leaf.hinge),
        from = M(leaf.from) - hinge,
        to = M(leaf.to) - hinge,
        span = to - from,
        mid = (from + to) / 2;
      node.position.set(hinge, 0, (leaf.layer - layers / 2) * 0.035);
      base.add(node);
      if (glazed) {
        put(node, [span, height, 0.012], [mid, middle, 0], glassMat);
        for (const edge of [from + 0.0225, to - 0.0225])
          put(node, [0.045, height, 0.032], [edge, middle, 0], frameMat);
        for (const edge of [low + 0.0225, high - 0.0225])
          put(node, [span, 0.045, 0.032], [mid, edge, 0], frameMat);
      } else {
        const panel = [span, height, 0.032] as [number, number, number];
        put(node, panel, [mid, middle, 0], woodM(f.color || '#b78b63')).castShadow = true;
      }
      const free = Math.abs(from) > Math.abs(to) ? from : to,
        grip = free - Math.sign(free - mid) * (glazed ? 0.0225 : 0.1);
      if (height > 1.2)
        for (const face of [-1, 1])
          put(node, [0.02, 0.14, 0.03], [grip, low + 1.02, face * 0.028], metal());
      return leaf.turn
        ? { node, axis: 'turn', closed: 0, opened: leaf.turn, from, to }
        : { node, axis: 'slide', closed: hinge, opened: hinge + M(leaf.shift), from, to };
    };
    registerDoor(leaves.map(build), high, false, f.id);
  };

  const addSwingDoor = (
    f: Furniture,
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    localAngle: number = 0,
    width: number = M(f.w),
  ) => {
    const entry = f.type === 'doorentry',
      pane = paneOf(f, width * 1000, placedLeafHeight);
    const frameMaterial = mat(pane ? '#e9e6df' : entry ? '#514239' : '#947357');
    const leafThickness = entry ? 0.065 : pane ? 0.04 : 0.045;
    const h = Math.min(M(placedLeafHeight), top);
    const base = new THREE.Group();
    base.position.set(cx, 0, cz);
    base.rotation.y = localAngle;
    parent.add(base);
    const hinge = new THREE.Group();
    hinge.position.x = -width / 2;
    base.add(hinge);
    registerDoor(
      [{ node: hinge, axis: 'turn', closed: 0, opened: Math.PI / 2, from: 0, to: width, pane }],
      h,
      !f.startsClosed,
      f.id,
    );
    if (pane) {
      const leaf = glazedLeaf(width, h, leafThickness, pane, woodM(f.color || '#f3f1ec'));
      leaf.forEach((part) => (part.userData.fid = f.id));
      hinge.add(...leaf);
    } else {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(width, h, leafThickness),
        woodM(f.color || (entry ? '#755942' : '#b78b63')),
      );
      panel.position.set(width / 2, h / 2, 0);
      panel.castShadow = true;
      panel.userData.fid = f.id;
      hinge.add(panel);
      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), metal());
      handle.position.set(
        Math.max(0.08, width - 0.13),
        Math.min(1.02, h - 0.08),
        leafThickness / 2 + 0.03,
      );
      handle.userData.fid = f.id;
      hinge.add(handle);
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 0.085), frameMaterial);
    lintel.position.y = Math.min(2.1, top);
    base.add(lintel);
    return base;
  };
  const placedDoors = new Set<string>();
  const addUserDoor = (f: Furniture, horiz: boolean) => {
    if (placedDoors.has(f.id)) return;
    placedDoors.add(f.id);
    const L = M(f.w),
      cx = wx(f.cx),
      cz = wz(f.cy);
    if (isSwingDoor(f)) addSwingDoor(f, archUp, cx, cz, (-(f.rot || 0) * Math.PI) / 180, L);
    else addOpeningLeaves(f, archUp, [cx, cz], L, [0, Math.min(2.075, top)], horiz ? 0 : 90);
  };

  const capFaces = (geometry: THREE.BufferGeometry, height: number) => {
    const { position, normal } = geometry.attributes;
    geometry.clearGroups();
    for (let i = 0; i < position.count; i += 3) {
      const cap = normal.getY(i) > 0.9 && position.getY(i) > height - 0.002 ? 1 : 0;
      const last = geometry.groups.at(-1);
      if (last?.materialIndex === cap) last.count += 3;
      else geometry.addGroup(i, 3, cap);
    }
  };
  const placementLines = wallCentreLines(WALLS, ANGLED_WALLS, state.demolished);
  const cornerRects = rectWallCorners(
    WALLS,
    state.demolished,
    openingRects({ windows: WINS, doors: DOORS, slides: SLIDES, furniture: state.furniture }),
    ANGLED_WALLS,
  );
  const segmentGap = ([px, py]: Pair, [ax, ay]: Pair, [bx, by]: Pair): number => {
    const dx = bx - ax,
      dy = by - ay,
      len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  const jointBleed = ([x, y]: Pair, self: number | Wall): number => {
    const inRect = (r: ArchWallSpan): boolean =>
      x >= Math.min(r[0], r[2]) - 2 &&
      x <= Math.max(r[0], r[2]) + 2 &&
      y >= Math.min(r[1], r[3]) - 2 &&
      y <= Math.max(r[1], r[3]) + 2;
    const joins =
      cornerRects.some(({ rect }) => inRect(rect)) ||
      WALLS.some((r, j) => j !== self && !state.demolished.includes('w' + j) && inRect(r)) ||
      ANGLED_WALLS.some(
        (a) =>
          a !== self &&
          segmentGap([x, y], [a.start.x, a.start.y], [a.end.x, a.end.y]) <=
            (a.thickness || 180) / 2 + 2,
      );
    return joins ? PIECE_BLEED : 0;
  };
  const rectBlocker = ([x0, y0, x1, y1]: Rect): LampBlocker =>
    wallBlocker([wx(x0), wz(y0), wx(x1), wz(y1), M(Math.min(x1 - x0, y1 - y0))]);
  const collideWall = (
    a: Point,
    b: Point,
    thickness: number,
    openings: { start: number; end: number; gap: LightGap }[],
    over: number | undefined,
  ) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y),
      ux = (b.x - a.x) / length,
      uy = (b.y - a.y) / length;
    const line = (start: number, end: number, thick: number) =>
      [
        wx(a.x + ux * start),
        wz(a.y + uy * start),
        wx(a.x + ux * end),
        wz(a.y + uy * end),
        M(thick),
      ] as const;
    for (const span of solidSpans(length, thickness, openings))
      colliders.push([...line(span.start, span.end, span.thickness), over]);
    if (over !== undefined) return;
    for (const { start, end, gap } of openings)
      lintels.push({
        ...wallBlocker(line(Math.max(0, start), Math.min(length, end), thickness)),
        ...gap,
      });
  };
  ANGLED_WALLS.forEach((w) => {
    const a = w.start,
      b = w.end,
      L = Math.hypot(b.x - a.x, b.y - a.y),
      height = Math.min(top, (w.height || 2800) / 1000);
    if (L < 100 || height <= 0) return;
    if (w.type === 'railing') {
      archUp.add(railingGroup(a, b, Math.min(top, M(railingHeight(w.height))), w.thickness));
      colliders.push([wx(a.x), wz(a.y), wx(b.x), wz(b.y), M(w.thickness), 0]);
      return;
    }
    const line = placementLines.find((l) => l.id === w.id && !l.legacy) || {
      p: a,
      q: b,
      thickness: w.thickness,
    };
    const openings = (
      [...userWindows, ...userDoors]
        .map((f) => openingInterval(f, line))
        .filter(Boolean) as NonNullable<ReturnType<typeof openingInterval<Furniture>>>[]
    ).sort((a, b) => a.start - b.start);
    const group = new THREE.Group();
    group.position.set(wx(a.x), 0, wz(a.y));
    group.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    archUp.add(group);
    const wallAngle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const thick = M(w.thickness);
    const lo = jointBleed([a.x, a.y], w),
      hi = jointBleed([b.x, b.y], w);
    const voids: ArchVoid[] = [];
    let cursor = 0;
    openings.forEach(({ f, start, end }) => {
      if (end <= cursor + 1) return;
      const isDoor = f.type.startsWith('door');
      if (!isDoor) {
        placedStandardWindows.add(f.id);
        placedBayWindows.add(f.id);
      }
      const spec = isDoor ? null : windowSpec(f);
      const sill = isDoor ? 0 : M(spec!.sill);
      const head = isDoor ? 2.1 : M(spec!.head);
      voids.push({
        start,
        end,
        low: (!isDoor && isStandardWindow(f) ? masonryTop(f, spec!) : sill) * 1000,
        high: head * 1000,
      });
      const mid = M((start + end) / 2),
        width = M(end - start);
      if (isDoor) {
        if (!sunPassingDoors.has(f.type)) {
          const blocker = sunBlockerMesh(
            width,
            Math.min(2.1, height),
            thick,
            paneOf(f, width * 1000, placedLeafHeight),
          );
          blocker.position.set(mid, Math.min(2.1, height) / 2, 0);
          group.add(blocker);
        }
        if (!placedDoors.has(f.id)) {
          placedDoors.add(f.id);
          const span: Pair = [0, Math.min(2.075, height)];
          if (isSwingDoor(f)) addSwingDoor(f, group, mid, 0, 0, width);
          else addOpeningLeaves(f, group, [mid, 0], width, span, wallAngle, wallAngle);
        }
      } else if (isWalkThrough(f)) {
        const span: Pair = [Math.min(sill, height), Math.min(head, height)];
        if (span[1] - span[0] > 0.01)
          addOpeningLeaves(f, group, [mid, 0], width, span, wallAngle, wallAngle);
      } else {
        const low = Math.min(sill, height),
          high = Math.min(head, height);
        if (high > low) {
          const pane = new THREE.Mesh(new THREE.BoxGeometry(width, high - low, 0.026), glassMat);
          pane.position.set(mid, (low + high) / 2, 0);
          pane.userData.fid = f.id;
          group.add(pane);
          const frameV = (x: number) => {
            const v = new THREE.Mesh(new THREE.BoxGeometry(0.045, high - low, 0.07), frameMat);
            v.position.set(x, (low + high) / 2, 0);
            group.add(v);
          };
          for (let k = 0; k <= spec!.sections; k++)
            frameV(mid - width / 2 + (width * k) / spec!.sections);
          if (isStandardWindow(f) && spec!.board && sill <= height) {
            const nx = -(b.y - a.y) / L,
              ny = (b.x - a.x) / L;
            const px = a.x + ((b.x - a.x) * (start + end)) / (2 * L),
              py = a.y + ((b.y - a.y) * (start + end)) / (2 * L);
            const probe = w.thickness / 2 + 150;
            const plus = insideRoom(px + nx * probe, py + ny * probe),
              minus = insideRoom(px - nx * probe, py - ny * probe);
            const sign = plus !== minus ? (plus ? 1 : -1) : 1;
            const depth = thick / 2 + M(spec!.board!.projection),
              boardThickness = M(spec!.board!.thickness);
            const board = new THREE.Mesh(
              new THREE.BoxGeometry(width + M(2 * spec!.board!.extend), boardThickness, depth),
              sillBoardMat,
            );
            board.position.set(mid, sill - boardThickness / 2, (sign * depth) / 2);
            board.userData.fid = f.id;
            board.castShadow = board.receiveShadow = true;
            group.add(board);
          }
          for (const y of [low, high]) {
            const h = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, 0.07), frameMat);
            h.position.set(mid, y, 0);
            group.add(h);
          }
        }
      }
      cursor = Math.max(cursor, end);
    });
    wallOutlines({ from: -lo, to: L + hi, height: height * 1000, openings: voids }).forEach(
      (piece) => {
        const geometry = outlineGeometry(piece, thick);
        capFaces(geometry, height);
        const mesh = new THREE.Mesh(geometry, [wallMat, capMat]);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      },
    );
    collideWall(
      a,
      b,
      w.thickness || 180,
      openings
        .filter(({ f }) => isWalkThrough(f))
        .map(({ f, start, end }) => ({ start, end, gap: openingGap(f) })),
      lightOver(w.type, w.height || 2800),
    );
  });
  const junctions = new Map<string, { p: Point; r: number; n: number }>();
  ANGLED_WALLS.forEach((w) => {
    if (w.type === 'railing') return;
    for (const p of [w.start, w.end]) {
      const key = `${p.x.toFixed(1)}:${p.y.toFixed(1)}`;
      const item = junctions.get(key) || { p, r: 0, n: 0 };
      item.r = Math.max(item.r, w.thickness / 2000);
      item.n++;
      junctions.set(key, item);
    }
  });
  junctions.forEach(({ p, r, n }) => {
    if (n < 2) return;
    const height = Math.min(top, 2.8);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, height, 16), [
      wallMat,
      capMat,
      wallMat,
    ]);
    mesh.position.set(wx(p.x), height / 2, wz(p.y));
    mesh.castShadow = mesh.receiveShadow = true;
    archUp.add(mesh);
  });
  WALLS.forEach((w, i) => {
    if (state.demolished.includes('w' + i)) return;
    if (w[4] === 'railing') {
      const { start, end, thickness } = legacyWallToSegment(w, { id: `w${i}` }),
        height = Math.min(cut, M(railingHeight(wallHeightOf(w))));
      archUp.add(railingGroup(start, end, height, thickness));
      colliders.push([wx(w[0]), wz(w[1]), wx(w[2]), wz(w[3]), M(thickness), 0]);
      return;
    }
    const wallHeight = wallHeightOf(w) || ceilingY * 1000,
      top = Math.min(cut, M(wallHeight));
    const horiz = Math.abs(w[2] - w[0]) >= Math.abs(w[3] - w[1]),
      axis0 = horiz ? Math.min(w[0], w[2]) : Math.min(w[1], w[3]),
      axis1 = horiz ? Math.max(w[0], w[2]) : Math.max(w[1], w[3]);
    const wins = [...userWindows, ...userDoors]
      .filter((f) => {
        const near = horiz
          ? Math.abs(f.cy - (w[1] + w[3]) / 2) < Math.max(180, Math.abs(w[3] - w[1]) * 1.5)
          : Math.abs(f.cx - (w[0] + w[2]) / 2) < Math.max(180, Math.abs(w[2] - w[0]) * 1.5);
        const a = horiz ? f.cx : f.cy;
        return near && a + f.w / 2 > axis0 && a - f.w / 2 < axis1;
      })
      .sort((a, b) => (horiz ? a.cx - b.cx : a.cy - b.cy));
    const tk = M(Math.min(Math.abs(w[2] - w[0]), Math.abs(w[3] - w[1]))) || 0.18;
    const span = (from: number, to: number): Rect =>
      horiz ? [from, w[1], to, w[3]] : [w[0], from, w[2], to];
    const endPoint = (t: number): Pair => (horiz ? [t, (w[1] + w[3]) / 2] : [(w[0] + w[2]) / 2, t]);
    const lo = jointBleed(endPoint(axis0), i),
      hi = jointBleed(endPoint(axis1), i);
    if (!wins.length) {
      wallBox(span(axis0 - lo, axis1 + hi), 0, w[4] === 'low' ? Math.min(1, top) : top);
      colliders.push([
        wx(w[0]),
        wz(w[1]),
        wx(w[2]),
        wz(w[3]),
        tk,
        lightOver(w[4], w[4] === 'low' ? Math.min(1000, wallHeight) : wallHeight),
      ]);
      return;
    }
    const [ax, ay] = endPoint(axis0),
      [bx, by] = endPoint(axis1);
    collideWall(
      { x: ax, y: ay },
      { x: bx, y: by },
      tk * 1000,
      wins.filter(isWalkThrough).map((f) => {
        const centre = (horiz ? f.cx : f.cy) - axis0;
        return { start: centre - f.w / 2, end: centre + f.w / 2, gap: openingGap(f) };
      }),
      lightOver(w[4], wallHeight),
    );
    let cursor = axis0;
    wins.forEach((f) => {
      const a = Math.max(axis0, (horiz ? f.cx : f.cy) - f.w / 2),
        b = Math.min(axis1, (horiz ? f.cx : f.cy) + f.w / 2),
        from = a > axis0 ? a - PIECE_BLEED : axis0 - lo,
        to = b < axis1 ? b + PIECE_BLEED : axis1 + hi;
      if (a > cursor)
        wallBox(span(cursor > axis0 ? cursor - PIECE_BLEED : axis0 - lo, a + PIECE_BLEED), 0, top);
      const isDoor = f.type.startsWith('door'),
        spec = isDoor ? null : windowSpec(f),
        sill = isDoor ? 0 : M(spec!.sill),
        head = isDoor ? 2.1 : M(spec!.head);
      if (!isDoor) coverWindow(f, a, b);
      wallBox(
        span(from, to),
        0,
        Math.min(isDoor ? 0 : isStandardWindow(f) ? masonryTop(f, spec!) : sill, top),
      );

      if (top > head && f.type !== 'windowproject') wallBox(span(from, to), head, top);
      if (isDoor && !sunPassingDoors.has(f.type)) sunBlocker(span(a, b), top, 2.1, f);
      isDoor ? addUserDoor(f, horiz) : addUserWindow(f, horiz, w, top);
      cursor = Math.max(cursor, b);
    });
    if (cursor < axis1)
      wallBox(span(cursor > axis0 ? cursor - PIECE_BLEED : cursor, axis1 + hi), 0, top);
  });

  cornerRects.forEach(({ rect, walls }) => {
    const height = Math.min(cut, ...walls.map((i) => M(wallHeightOf(WALLS[i]) || ceilingY * 1000)));
    wallBox(rect, 0, height);
    colliders.push([
      wx(rect[0]),
      wz(rect[1]),
      wx(rect[2]),
      wz(rect[3]),
      M(Math.min(rect[2] - rect[0], rect[3] - rect[1])),
    ]);
  });
  const liveWalls = WALLS.filter(
    (w, i) => !state.demolished.includes('w' + i) && w[4] !== 'low' && w[4] !== 'railing',
  );
  userWindows.filter(isStandardWindow).forEach((f) => {
    const placed = placedStandardWindows.has(f.id);
    const info = windowInfill(f, liveWalls, coveredWindowSpans.get(f.id) || []);
    if (info && info.spans.length && (!placed || coveredWindowSpans.has(f.id))) {
      const spec = windowSpec(f),
        low = Math.min(masonryTop(f, spec), top),
        high = M(spec.head);
      info.spans.forEach(([a, b]) => {
        const r: Rect = info.horiz
          ? [a, info.cross[0], b, info.cross[1]]
          : [info.cross[0], a, info.cross[1], b];
        wallBox(r, 0, low);
        if (top > high) wallBox(r, high, top);
        if (isWalkThrough(f)) lintels.push({ ...rectBlocker(r), ...openingGap(f) });
        else
          colliders.push([
            wx(r[0]),
            wz(r[1]),
            wx(r[2]),
            wz(r[3]),
            M(Math.min(r[2] - r[0], r[3] - r[1])),
          ]);
      });
    }
    if (placed) return;
    const host: Rect | null = info
      ? info.horiz
        ? [info.lo, info.cross[0], info.hi, info.cross[1]]
        : [info.cross[0], info.lo, info.cross[1], info.hi]
      : null;
    addUserWindow(f, info ? info.horiz : Math.abs(((f.rot || 0) % 180) + 180) % 180 !== 90, host);
  });

  userWindows
    .filter(
      (f) => (f.type === 'windowbay' || f.type === 'windowproject') && !placedBayWindows.has(f.id),
    )
    .forEach((f) => addBayWindow(f, Math.abs((f.rot || 0) % 180) !== 90));

  const doorHead = (d: (typeof DOORS)[number]) => M(doorTop(d, ceilingY * 1000));
  DOORS.forEach((d) => sunBlocker(d.rect, top, doorHead(d), d));
  [
    ...DOORS.map((d): [Rect, number] => [d.rect, doorHead(d)]),
    ...SLIDES.map((s): [Rect, number] => [s.rect, s.v ? 2.4 : 2.1]),
  ].forEach(([r, h]) => {
    if (top > h) wallBox(r, h, top);
    lintels.push({ ...rectBlocker(r), high: h });
  });
  WINS.forEach((r, i) => {
    const sill = i === 0 ? 1.4 : i >= 6 ? 0.45 : 0.9,
      head = 2.4;
    wallBox(r, 0, Math.min(sill, top));
    if (top > head) wallBox(r, head, top);
    colliders.push([wx(r[0]), wz(r[1]), wx(r[2]), wz(r[3]), 0.2]);
    const gTop = Math.min(head, top);
    if (gTop <= sill) return;
    const [x0, y0, x1, y1] = r,
      hz = x1 - x0 >= y1 - y0,
      L = M(hz ? x1 - x0 : y1 - y0),
      gh = gTop - sill,
      cx = wx((x0 + x1) / 2),
      cz = wz((y0 + y1) / 2);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(hz ? L : 0.01, gh, hz ? 0.01 : L), glassMat);
    pane.position.set(cx, sill + gh / 2, cz);
    pane.userData.initialWindow = i;
    archUp.add(pane);
    const n = Math.max(1, Math.round(L / 0.9));
    for (let k = 0; k <= n; k++) {
      const t = -L / 2 + (k * L) / n,
        mu = new THREE.Mesh(
          new THREE.BoxGeometry(hz ? 0.04 : 0.06, gh, hz ? 0.06 : 0.04),
          frameMat,
        );
      mu.position.set(cx + (hz ? t : 0), sill + gh / 2, cz + (hz ? 0 : t));
      mu.userData.initialWindow = i;
      mu.castShadow = true;
      archUp.add(mu);
    }
    [sill + 0.02, gTop - 0.02].forEach((y) => {
      const tr = new THREE.Mesh(
        new THREE.BoxGeometry(hz ? L : 0.06, 0.04, hz ? 0.06 : L),
        frameMat,
      );
      tr.position.set(cx, y, cz);
      tr.userData.initialWindow = i;
      archUp.add(tr);
    });
  });
  const plainLeaf = (width: number, height: number, material: THREE.Material): THREE.Mesh[] => {
    const plate = box(0.13, 0.13, 0.018, metal(), width - 0.14, Math.min(1, height - 0.06), 0.032),
      knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 10), metal());
    knob.position.set(width - 0.14, Math.min(1, height - 0.05), 0.075);
    knob.scale.z = 0.65;
    return [box(width, height, 0.04, material, width / 2), plate, knob];
  };
  DOORS.forEach((d, initialDoorIndex) => {
    const pivot = new THREE.Group(),
      L = M(d.len),
      dh = Math.min(doorHead(d), top);
    pivot.position.set(wx(d.h[0]), 0, wz(d.h[1]));
    const material = mat(d.entry ? '#6b4f3a' : '#efe6d8', { roughness: 0.5 }),
      pane = paneOf(d, d.len, doorHead(d) * 1000),
      parts = pane ? glazedLeaf(L, dh, 0.04, pane, material) : plainLeaf(L, dh, material);
    parts.forEach((part) => (part.userData.initialDoor = initialDoorIndex));
    pivot.add(...parts);
    const ang = (v: Pair): number => Math.atan2(-v[1], v[0]),
      swing = doorSwing(d),
      closed = ang(swing.shut);
    let opened = ang(swing.open);
    if (opened - closed > Math.PI) opened -= Math.PI * 2;
    if (closed - opened > Math.PI) opened += Math.PI * 2;
    registerDoor(
      [{ node: pivot, axis: 'turn', closed, opened, from: 0, to: L, pane }],
      dh,
      !swing.startsClosed,
    );
    archUp.add(pivot);
  });
  SLIDES.forEach(({ rect: [x0, y0, x1, y1], v }) => {
    const L = M(v ? y1 - y0 : x1 - x0),
      ph = Math.min(v ? 2.4 : 2.1, top),
      pl = L * 0.55;
    [
      [-1, -0.02],
      [1, 0.02],
    ].forEach(([s, off]) => {
      const c = s < 0 ? -L / 2 + pl / 2 : L / 2 - pl / 2,
        x = v ? wx((x0 + x1) / 2) + off : wx(x0) + L / 2 + c,
        z = v ? wz(y0) + L / 2 + c : wz((y0 + y1) / 2) + off;
      const p = new THREE.Mesh(new THREE.BoxGeometry(v ? 0.02 : pl, ph, v ? pl : 0.02), glassMat);
      p.position.set(x, ph / 2, z);
      archUp.add(p);
      [ph - 0.03, 0.03].forEach((y) => {
        const fr = new THREE.Mesh(
          new THREE.BoxGeometry(v ? 0.04 : pl, 0.05, v ? pl : 0.04),
          frameMat,
        );
        fr.position.set(x, y, z);
        archUp.add(fr);
      });
      [-1, 1].forEach((e) => {
        const fr = new THREE.Mesh(new THREE.BoxGeometry(0.04, ph, 0.04), frameMat);
        fr.position.set(v ? x : x + (e * pl) / 2, ph / 2, v ? z + (e * pl) / 2 : z);
        archUp.add(fr);
      });
    });
  });
}

function layerFurniture(object: THREE.Object3D, rank: number) {
  const units = 2 + (rank % 8) * 2;
  object.traverse((o: THREE.Object3D & { isMesh?: boolean }) => {
    if (!o.isMesh) return;
    o.onBeforeRender = (r, s, c, g, material) => {
      material.polygonOffset = true;
      material.polygonOffsetFactor = 1;
      material.polygonOffsetUnits = units;
    };
    o.onAfterRender = (r, s, c, g, material) => {
      material.polygonOffset = false;
    };
  });
}

type BuiltFurniture = Map<string, { key: string; group: THREE.Object3D }>;
const outdatedFurniture = new THREE.Group();
let furnitureBuilds = 0,
  builtFurniture: BuiltFurniture = new Map();
function buildPiece(
  f: Furniture,
  rank: number,
  light?: { light: string; share: number },
): THREE.Object3D {
  furnitureBuilds++;
  if (f.type !== 'customglb' && !bundledVariant(f)) {
    const group = buildFurniture(f, state.furniture);
    wireLamps(group, f, light);
    layerFurniture(group, rank);
    return group;
  }
  const holder = new THREE.Group();
  holder.userData.fid = f.id;
  holder.position.set(wx(f.cx), 0, wz(f.cy));
  holder.rotation.y = (-(f.rot || 0) * Math.PI) / 180;
  const assetReady = (bundledVariant(f) ? loadBundledFurniture(f) : loadCustomFurniture(f))
    .then((model) => {
      if (holder.parent !== furnG) return;
      holder.userData.sharedModel = true;
      layerFurniture(model, rank);
      holder.add(model);
      renderDirty = true;
      model.traverse((o: THREE.Object3D & { isMesh?: boolean }) => {
        if (o.isMesh) o.userData.fid = f.id;
      });
    })
    .catch((e) => {
      if (holder.parent !== furnG) return;
      console.warn('GLB Loading failed', f.name, e);

      const w = Math.max(0.2, M(f.w)),
        d = Math.max(0.2, M(f.d));
      const missing = new THREE.Mesh(
        new THREE.BoxGeometry(w, Math.max(0.4, M(f.modelHeight || 800)), d),
        new THREE.MeshBasicMaterial({ color: '#db675c', wireframe: true, depthTest: true }),
      );
      missing.position.y = Math.max(0.4, M(f.modelHeight || 800)) / 2;
      missing.userData.fid = f.id;
      holder.add(missing);
      holder.userData.modelError = e.message;
    })
    .finally(() => pendingFurnitureAssets.delete(assetReady));
  pendingFurnitureAssets.add(assetReady);
  return holder;
}
function buildFurn(force = false) {
  transform?.detach();
  const former: BuiltFurniture = force ? new Map() : builtFurniture,
    { furniture } = state,
    { lights } = wiredLights(),
    isOpening = ({ type }: Furniture) => type.startsWith('window') || type.startsWith('door');
  builtFurniture = new Map();
  const groups = furniture
    .filter((f) => !isOpening(f))
    .map((f, rank) => {
      const light = lights.get(f.id),
        key = furnitureKey(f, { furniture, rank, ceiling: sceneCeiling, light }),
        built = former.get(f.id),
        kept = built?.key === key && !built.group.userData.modelError,
        group = kept ? built.group : buildPiece(f, rank, light);
      if (kept) placeFurniture(group, f);
      former.delete(f.id);
      builtFurniture.set(f.id, { key, group });
      return group;
    });
  for (const group of [...furnG.children])
    if (!groups.includes(group)) outdatedFurniture.add(group);
  for (const group of groups) furnG.add(group);

  furniture.filter(isOpening).forEach((f) => {
    const g = new THREE.Group(),
      hit = new THREE.Mesh(
        new THREE.BoxGeometry(M(f.w), 2.45, Math.max(M(f.d) * 3, 0.12)),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
    hit.userData.opening = f.id;
    g.add(hit);
    g.position.set(wx(f.cx), 1.2, wz(f.cy));
    g.rotation.y = (-(f.rot || 0) * Math.PI) / 180;
    g.userData.fid = f.id;
    furnG.add(g);
  });
  const byId = new Map(state.furniture.map((f) => [f.id, f]));
  for (const group of furnG.children) {
    const f = byId.get(group.userData.fid);
    if (f) group.userData.base = { x: group.position.x - wx(f.cx), z: group.position.z - wz(f.cy) };
  }
  furnG.visible = opt.furn;
  selKey = null;
  applyGrow();
  updateSel();
}

function buildLabels() {
  (labelG.children as CSS2DObject[]).slice().forEach((o) => {
    o.element.remove();
    labelG.remove(o);
  });
  ROOMS.filter((r) => r.at).forEach((r) => {
    const el = document.createElement('div');
    el.className =
      'rlabel pointer-events-none rounded-full border border-zinc-200 bg-white/90 px-2 py-1 text-xs font-medium whitespace-nowrap [&_small]:ml-1 [&_small]:font-normal [&_small]:text-zinc-500';
    el.innerHTML = `${esc(nm(state.rooms[r.id].name))}<small>${areaShort(area(r.poly), 1)}</small>`;
    const o = new CSS2DObject(el);
    o.position.set(wx(r.at![0]), opt.cut + 0.15, wz(r.at![1]));
    o.visible = labelG.visible;
    labelG.add(o);
  });
  const counted = ROOMS.filter((r) => r.counted !== false);
  $('#roomList').innerHTML =
    counted
      .map(
        (r) =>
          `<button data-room="${r.id}"><span>${esc(nm(state.rooms[r.id].name))}</span><small>${areaShort(area(r.poly))}</small></button>`,
      )
      .join('') +
    `<button data-room="__all"><span>${tr('ui.editor.whole.home')}</span><small>${areaShort(counted.reduce((a, r) => a + area(r.poly), 0))}</small></button>`;
  document.querySelectorAll<HTMLButtonElement>('#roomList button').forEach(
    (b) =>
      (b.onclick = () => {
        document
          .querySelectorAll('#roomList button')
          .forEach((x) => x.classList.toggle('on', x === b));
        if (opt.mode === 'walk') setMode('orbit');
        focusRoomId = b.dataset.room === '__all' ? null : b.dataset.room!;
        b.dataset.room === '__all' ? flyTo(isoWhole()) : flyToRoom(b.dataset.room!);
      }),
  );
}

let queuedSync = 0,
  archDeferred: ReturnType<typeof setTimeout> | number = 0,
  lastArchBuild = 0,
  lastFurniture: typeof state.furniture = [];
function syncSoon() {
  if (queuedSync) return;
  queuedSync = requestAnimationFrame(() => {
    queuedSync = 0;
    sync();
  });
}
const poseKeys = new Set(['cx', 'cy', 'rot']);
function poseChanges(next: typeof lastFurniture) {
  if (next.length !== lastFurniture.length) return null;
  if (builtinExtrasKey(lastFurniture) !== builtinExtrasKey(next)) return null;
  const moved = [];
  for (let i = 0; i < next.length; i++) {
    const a = lastFurniture[i],
      b = next[i];
    if (a.id !== b.id) return null;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    let changed = false;
    for (const key of keys) {
      if (a[key as keyof typeof a] === b[key as keyof typeof b]) continue;
      if (!poseKeys.has(key) || /^(window|door)/.test(b.type)) return null;
      changed = true;
    }
    if (changed) moved.push([a, b]);
  }
  return moved;
}
function placeFurniture(group: THREE.Object3D, { cx, cy, rot }: Furniture): void {
  group.position.x = group.userData.base.x + wx(cx);
  group.position.z = group.userData.base.z + wz(cy);
  group.rotation.y = (-(rot || 0) * Math.PI) / 180;
}
function moveFurniture(moved: NonNullable<ReturnType<typeof poseChanges>>) {
  for (const [, after] of moved)
    for (const group of furnG.children)
      if (group.userData.fid === after.id && group.userData.base) placeFurniture(group, after);
  selKey = null;
  updateSel();
}
function sync(force?: boolean) {
  renderDirty = true;
  if (!inited || (!active && !force)) return;
  const a = JSON.stringify([
      state.architecture,
      state.rooms,
      state.demolished,
      state.archVersion,
      state.finishes,
      state.furniture.filter((f) => f.type.startsWith('window') || f.type.startsWith('door')),
      opt.cut,
      state.activeLevelId,
      state.levels,
      levelState.visibility3d,
      state.furniture.filter((f) => f.toLevel).map((f) => [f.id, f.cx, f.cy, f.rot, f.w, f.d]),
    ]),
    f = JSON.stringify(state.furniture),
    l = JSON.stringify([state.architecture?.rooms, state.rooms, opt.cut]);
  let built = false;
  if (force || a !== sigArch) {
    const now = performance.now();
    if (!force && drag && now - lastArchBuild < 150) {
      clearTimeout(archDeferred);
      archDeferred = setTimeout(() => sync(), 160);
    } else {
      sigArch = a;
      lastArchBuild = now;
      buildArch();
      built = true;
    }
  }
  if (force || f !== sigFurn) {
    const next = JSON.parse(f),
      moved = force ? null : poseChanges(next);
    sigFurn = f;
    lastFurniture = next;
    if (moved) moveFurniture(moved);
    else {
      buildFurn(force);
      built = true;
    }
  }
  if (built) refreshStudyShadows();
  if (inited) lightLamps();
  if (force || l !== sigLabels) {
    sigLabels = l;
    buildLabels();
  }
}

watch(
  () => levelState.visibility3d,
  () => sync(),
);
function showLabels(v: boolean) {
  labelG.visible = v;
  labelG.children.forEach((o) => (o.visible = v));
}
function applyGrow() {
  if (!inited) return;
  archUp.scale.y = Math.max(grow, 0.01);
  furnG.scale.y = Math.max(furnGrow, 0.01);
  lampG.visible = grow > 0.99;
}

function updateShadowBounds() {
  if (!sun?.shadow?.camera) return;
  let minX = 0,
    maxX = 0,
    minZ = 0,
    maxZ = 0,
    hasPoints = false;
  const include = (x: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (!hasPoints) {
      minX = maxX = x;
      minZ = maxZ = z;
      hasPoints = true;
    } else {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  };
  ROOMS.forEach((r) => {
    (r.poly || []).forEach(([x, y]) => include(wx(x), wz(y)));
  });
  WALLS.forEach((w, i) => {
    if (!state.demolished.includes('w' + i)) {
      include(wx(w[0]), wz(w[1]));
      include(wx(w[2]), wz(w[3]));
    }
  });
  ANGLED_WALLS.forEach((w) => {
    if (w.start && w.end) {
      include(wx(w.start.x), wz(w.start.y));
      include(wx(w.end.x), wz(w.end.y));
    }
  });
  (state.furniture || []).forEach((f) => {
    if (Number.isFinite(f.cx) && Number.isFinite(f.cy)) {
      include(wx(f.cx), wz(f.cy));
    }
  });
  if (!hasPoints) {
    minX = -8;
    maxX = 8;
    minZ = -8;
    maxZ = 8;
  }
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2;
  const span = Math.max(7.5, Math.max(maxX - minX, maxZ - minZ) / 2 + 3);
  const cam = sun.shadow.camera;
  cam.left = -span;
  cam.right = span;
  cam.top = span;
  cam.bottom = -span;
  cam.near = 1;
  cam.far = Math.max(60, span * 3.5);
  cam.updateProjectionMatrix();
  sun.target.position.set(cx, 0, cz);
}

function setShadowSize(size: number) {
  if (sun.shadow.mapSize.x === size) return;
  sun.shadow.mapSize.setScalar(size);
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  sun.shadow.needsUpdate = true;
}
const qualityShadowSize = () =>
  studio.quality === 'high' ? 4096 : studio.quality === 'medium' ? 2048 : 1024;
function refreshStudyShadows() {
  archUp?.traverse((o) => {
    if (o.userData.ceiling || o.userData.sunBlocker) o.castShadow = !!study;
  });
  scene?.traverse((o: THREE.Object3D & { isMesh?: boolean; material?: THREE.Material }) => {
    if (o.isMesh && o.material === glassMat) o.castShadow = false;
  });
}
function sunDirection(position: { azimuth: number; altitude: number }, north = 0) {
  const turn = position.azimuth + (north * Math.PI) / 180,
    flat = Math.cos(position.altitude);
  return new THREE.Vector3(
    Math.sin(turn) * flat,
    Math.sin(position.altitude),
    -Math.cos(turn) * flat,
  );
}
function northLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.fillStyle = '#18181b';
  context.beginPath();
  context.arc(64, 64, 52, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = '600 64px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('N', 64, 68);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }),
  );
  sprite.scale.setScalar(0.7);
  sprite.renderOrder = 10;
  return sprite;
}
function updateSunPath(current: { azimuth: number; altitude: number }) {
  if (!sunPathG) {
    sunPathG = new THREE.Group();
    scene.add(sunPathG);
  }
  sunPathG.visible = !!study;
  if (!study) return;
  const north = study.site.north || 0,
    centre = sun.target.position,
    radius = sun.shadow.camera.right * 1.1;
  const key = JSON.stringify([study.date, study.site, radius, centre.x, centre.z]);
  if (key !== sunPathKey) {
    sunPathKey = key;
    sunPathG.children.slice().forEach(
      (
        o: THREE.Object3D & {
          geometry?: THREE.BufferGeometry;
          material?: THREE.Material & { map?: THREE.Texture | null };
        },
      ) => {
        sunPathG!.remove(o);
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      },
    );
    const points = [];
    for (let minute = 0; minute <= 1440; minute += 10) {
      const position = sunAt(study.date, minute, study.site);
      if (position.altitude > 0)
        points.push(centre.clone().addScaledVector(sunDirection(position, north), radius));
    }
    if (points.length > 1) {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineDashedMaterial({
          color: 0xd99a4e,
          dashSize: 0.3,
          gapSize: 0.2,
          transparent: true,
          opacity: 0.85,
        }),
      );
      line.computeLineDistances();
      sunPathG.add(line);
    }
    const northward = sunDirection({ azimuth: 0, altitude: 0 }, north);
    const axis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        centre.clone().setY(0.02),
        centre
          .clone()
          .addScaledVector(northward, radius * 0.92)
          .setY(0.02),
      ]),
      new THREE.LineDashedMaterial({ color: 0x18181b, dashSize: 0.18, gapSize: 0.14 }),
    );
    axis.computeLineDistances();
    const label = northLabel();
    label.position.copy(centre).addScaledVector(northward, radius).setY(0.4);
    const disc = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xffc46b }),
    );
    disc.userData.sunDisc = true;
    sunPathG.add(axis, label, disc);
    sunPathG.traverse((o) => (o.raycast = () => {}));
  }
  const disc = sunPathG.children.find((o) => o.userData.sunDisc)!;
  disc.visible = current.altitude > 0;
  disc.position.copy(centre).addScaledVector(sunDirection(current, north), radius);
}
type LampNode = THREE.Object3D & {
  isPointLight?: boolean;
  intensity?: number;
  material?: THREE.Material;
};
const switched = new Map<string, boolean>();
let lampTime = { night: false, dusk: false };
const darkLevels = [0, 0.4, 0.8, 1.2, 1.8];
let darkLevel = 1,
  skyLight = 1.1;
const wiredLights = () =>
  lightCircuits({
    rooms: ROOMS,
    furniture: state.furniture,
    homeFurniture: allFurniture(state),
    systems: state.systems,
  });
function lampLevel({ light, isLocalLamp }: THREE.Object3D['userData']): number {
  const { night, dusk } = lampTime;
  return Number(switched.get(light) ?? (night || (isLocalLamp && dusk ? 0.45 : 0)));
}
function allLights(): Map<string, boolean> {
  const { circuits } = wiredLights(),
    found = new Map([...circuits].map((light) => [light, lampLevel({ light }) > 0]));
  const add = (o: LampNode): void => {
    if (o.isPointLight && o.visible && o.userData.light)
      found.set(o.userData.light, lampLevel(o.userData) > 0);
  };
  lampG.children.forEach(add);
  if (opt.furn) furnG.traverse(add);
  return found;
}
function lightLamps(time = lampTime): void {
  lampTime = time;
  renderDirty = true;
  const { rooms } = wiredLights();
  hemi.intensity = opt.mode === 'walk' ? Math.max(skyLight, darkLevels[darkLevel]) : skyLight;
  lampG.children.forEach((o: LampNode) => {
    const replaced = opt.furn && rooms.has(o.userData.room),
      level = lampLevel(o.userData);
    if (o.isPointLight) {
      o.visible = !replaced;
      o.intensity = 6 * level;
    } else {
      o.visible = o.userData.shown && !replaced;
      (o.material as THREE.MeshStandardMaterial).emissiveIntensity =
        level > 0 ? 2 : dimmed() ? 0 : 0.3;
    }
  });
  furnG.traverse((o: LampNode) => {
    const { light, nightIntensity, glow, wash } = o.userData;
    if (!light) return;
    const level = lampLevel(o.userData),
      shines = level > 0 || (!dimmed() && !switched.has(light));
    if (o.isPointLight) o.intensity = nightIntensity * level;
    if (glow) (o.material as THREE.MeshStandardMaterial).emissiveIntensity = shines ? glow : 0;
    if (wash) o.visible = shines;
  });
  shadeLamps();
  dimMaterials();
}
function shadeLamps(): void {
  const shaded = switched.size > 0 || wiredLights().lights.size > 0;
  blockLamps(shaded ? lampWalls : null, shaded ? doors.flatMap(leafBlockers) : []);
}
function leafBlockers({ top, leaves }: SceneDoor): LampBlocker[] {
  const low = top < opt.cut ? top + 0.03 : undefined;
  return leaves.flatMap(({ node, from, to, pane }) => {
    if (!pane && node.children.some((child) => (child as THREE.Mesh).material === glassMat))
      return [];
    node.updateWorldMatrix(true, false);
    const piece = (start: number, end: number, gap: Pick<LampBlocker, 'low' | 'high'>) => {
      node.localToWorld(leafStart.set(start, 0, 0));
      node.localToWorld(leafEnd.set(end, 0, 0));
      return { ...wallBlocker([leafStart.x, leafStart.z, leafEnd.x, leafEnd.z, 0.04]), ...gap };
    };
    if (!pane) return [piece(from, to, { low })];
    const [left, right] = [M(pane.left), M(pane.right)];
    return [
      piece(from, left - 0.02, { low }),
      piece(left, right, { low: M(pane.low), high: M(pane.high) }),
      piece(right + 0.02, to, { low }),
    ];
  });
}
function wireLamps(
  group: THREE.Group,
  f: Furniture,
  point?: { light: string; share: number },
): void {
  if (point) {
    const ceiling = f.type === 'ceilinglight',
      light = new THREE.PointLight(0xffd9a8, 0, 7, 1.6),
      { elev, h } = serviceMounting[ceiling ? 'ceilinglight' : 'sconce'];
    light.position.set(
      0,
      ceiling ? M(f.elev ?? elev) - 0.1 : M((f.elev ?? elev) + (f.h ?? h) / 2),
      ceiling ? 0 : 0.1,
    );
    light.userData.nightIntensity = (ceiling ? 6 : 3) * point.share;
    group.add(light);
  }
  let lamp = false;
  group.traverse((o: LampNode) => (lamp ||= Boolean(o.isPointLight)));
  if (!lamp) return;
  group.traverse((o: LampNode) => {
    const material = o.material as THREE.MeshStandardMaterial | undefined;
    if (material?.userData.glow) {
      o.userData.glow = material.emissiveIntensity;
      o.material = material.clone();
    }
    if (o.isPointLight || o.userData.glow || o.userData.wash)
      Object.assign(o.userData, { light: point?.light ?? f.id, isLocalLamp: !point });
  });
}
function lightAt({ object, point }: THREE.Intersection): { light?: string; far: boolean } {
  if (object.userData.room) return { light: object.userData.light, far: true };
  let owner: THREE.Object3D | null = object;
  while (owner && !owner.userData.fid && !owner.userData.door) owner = owner.parent;
  const aimed = owner
    ? getF(owner.userData.fid)
    : switchBeside(
        { x: point.x * 1000 + OX, y: point.z * 1000 + OY, height: point.y * 1000 },
        state.furniture,
      );
  if (aimed?.type === 'switch') {
    const { system } = aimed;
    return { light: system && wiredLights().circuits.has(system) ? system : undefined, far: false };
  }
  let light: string | undefined;
  owner?.traverse((o: LampNode) => {
    const near =
      !o.userData.isLocalLamp ||
      aimed?.type === 'floorlamp' ||
      o.getWorldPosition(lampSpot).distanceTo(point) < 0.4;
    if (o.isPointLight && near) light = o.userData.light;
  });
  return { light, far: true };
}
const lampSpot = new THREE.Vector3();
function useLight(hit: THREE.Intersection, reach: number): boolean {
  const { light, far } = lightAt(hit);
  if (!light || hit.distance > (far ? Math.max(reach, 6) : reach)) return false;
  switched.set(light, !allLights().get(light));
  lightLamps();
  return true;
}
function useLightKey(key: string, code: string): void {
  const step = '+='.includes(key) ? 1 : '-_'.includes(key) ? -1 : 0;
  if (code === 'KeyL') {
    const lights = allLights(),
      lit = ![...lights.values()].every(Boolean);
    for (const id of lights.keys()) switched.set(id, lit);
  } else if (step) darkLevel = Math.max(0, Math.min(darkLevels.length - 1, darkLevel + step));
  else return;
  lightLamps();
}
function dimMaterials(): void {
  ceilingMats.forEach((daylit, m) => {
    m.emissiveIntensity = dimmed() ? hemi.intensity * 0.12 + (daylit ? daylight : 0) : daylight;
  });
  matCache.forEach(dimMaterial);
  for (const group of [furnG, levelsG])
    group.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (material) [material].flat().forEach((m) => dimMaterial(m as THREE.MeshStandardMaterial));
    });
}
function applyStudyLight() {
  renderDirty = true;
  updateShadowBounds();
  const position = sunAt(study!.date, study!.minutes, study!.site),
    altitude = (position.altitude * 180) / Math.PI,
    day = clamp01(altitude / 35),
    twilight = clamp01((altitude + 8) / 14),
    low = 1 - clamp01(altitude / 25),
    night = altitude < -4,
    camera = sun.shadow.camera,
    reach = camera.right * 2 + 12;
  sun.position
    .copy(sun.target.position)
    .addScaledVector(sunDirection(position, study!.site.north || 0), reach);
  camera.far = reach * 2 + 20;
  camera.updateProjectionMatrix();
  sun.intensity = altitude <= 0 ? 0 : 1.4 + day * 3.4;
  sun.color.setHSL(0.08, 0.3 + low * 0.55, 0.9 - low * 0.2);
  skyLight = 0.08 + twilight * 0.44;
  daylight = day * 0.5;
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  const sky = new THREE.Color(0x1c2130)
    .lerp(new THREE.Color(0xefc9a3), clamp01((altitude + 8) / 9))
    .lerp(new THREE.Color(isHand ? 0xf6ede0 : 0xf8f6f0), clamp01(altitude / 14));
  scene.background = sky;
  (ground.material as THREE.MeshStandardMaterial).color.copy(sky);
  lightLamps({ night, dusk: altitude < 6 });
  renderer.toneMappingExposure = night ? 1.25 : 1.05;
  updateSunPath(position);
}
function setSunStudy(next?: { active: boolean; date: string; minutes: number; site: Site | null }) {
  const wasActive = !!study;
  study =
    next?.active && next.site ? { date: next.date, minutes: next.minutes, site: next.site } : null;
  if (!inited) return;
  if (!!study !== wasActive) {
    if (study) {
      studyRestore = { cut: opt.cut };
      const full = Math.max(2.8, sceneCeiling || 2.8);
      if (opt.cut < full && opt.mode !== 'walk') {
        opt.cut = full;
        syncCutBtns();
        sync();
      }
      setShadowSize(COARSE ? 2048 : 4096);
    } else {
      if (studyRestore && opt.mode !== 'walk' && opt.cut !== studyRestore.cut) {
        opt.cut = studyRestore.cut;
        syncCutBtns();
        sync();
      }
      studyRestore = null;
      setShadowSize(qualityShadowSize());
      sunPathKey = '';
      if (sunPathG) sunPathG.visible = false;
    }
    refreshStudyShadows();
  }
  applyLight();
}

function applyLight() {
  if (study) return applyStudyLight();
  renderDirty = true;
  const t = (opt.hour - 6) / 12,
    az = Math.PI * (0.15 + t * 0.7),
    el = Math.sin(Math.PI * t) * 1.05 + 0.15,
    warm = 1 - Math.sin(Math.PI * t);
  sun.position.set(Math.cos(az) * 18, Math.sin(el) * 20 + 3, -Math.sin(az) * 10 + 8);
  updateShadowBounds();
  sun.color.setHSL(0.09, 0.5 + warm * 0.4, 0.92 - warm * 0.12);
  sun.intensity = opt.night ? 0.05 : 1.4 + Math.sin(Math.PI * t) * 1.6;
  skyLight = opt.night ? 0.12 : 1.1;
  daylight = opt.night ? 0 : 0.5;
  const isHand = editorPreferences.renderStyle === 'handDrawn';
  const dayBg = isHand ? 0xf6ede0 : 0xf8f6f0;
  scene.background = new THREE.Color(opt.night ? 0x1c2130 : dayBg);
  (ground.material as THREE.MeshStandardMaterial).color.set(opt.night ? 0x2a2e38 : dayBg);
  lightLamps({ night: opt.night, dusk: opt.hour >= 17 || opt.hour <= 7 });
  renderer.toneMappingExposure = opt.night ? 1.25 : 1.05;
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
const pose = (t: THREE.Vector3, p: THREE.Vector3): ScenePose => ({ t, p });

function planPose() {
  const plan = $('#plan'),
    width = plan?.clientWidth || SW(),
    height = plan?.clientHeight || SH();
  const cx = view.x0 + width / 2 / view.s,
    cy = view.y0 + height / 2 / view.s,
    visH = height / view.s / 1000;
  const dist = visH / 2 / Math.tan(((FOV / 2) * Math.PI) / 180),
    t = new THREE.Vector3(wx(cx), 0, wz(cy));
  return pose(t, new THREE.Vector3(t.x, dist, t.z + 1e-4));
}
function isoFrom(P: ScenePose) {
  const d = THREE.MathUtils.clamp(P.p.y, 5, 30),
    dir = new THREE.Vector3(0.3, 0.82, 0.49).normalize();
  return pose(P.t.clone(), P.t.clone().addScaledVector(dir, d));
}
let focusRoomId: string | null = null;
let lastWalk: { x: number; y: number; heading: { x: number; y: number } } | null = null;
const liveWallList = () => WALLS.filter((w, i) => !state.demolished.includes('w' + i));
const planPoint = (p: ReturnType<typeof isoFrame>['target']) =>
  new THREE.Vector3(wx(p.x), M(p.h), wz(p.y));
function fitOrbitRange(distance: number) {
  orbit.maxDistance = Math.max(45, distance * 1.6);
}
const isoWhole = () => {
  const bounds = planBounds({ rooms: ROOMS, walls: liveWallList(), angledWalls: ANGLED_WALLS });
  if (!bounds) return pose(new THREE.Vector3(0, 0, 0), new THREE.Vector3(5.5, 15.5, 10));
  const frame = isoFrame(bounds, {
    aspect: SW() / SH(),
    fovDeg: FOV,
    ceilingMm: projectCeilingHeight(state.architecture, state.demolished),
  });
  fitOrbitRange(frame.distance);
  return pose(planPoint(frame.target), planPoint(frame.position));
};
function homePose() {
  const points = ROOMS.flatMap((room) => room.poly || []);
  if (!points.length) return isoWhole();
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    t = new THREE.Vector3(
      wx((Math.min(...xs) + Math.max(...xs)) / 2),
      0,
      wz((Math.min(...ys) + Math.max(...ys)) / 2),
    ),
    span = M(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))),
    fit = Math.min(1, SW() / Math.max(1, SH())),
    distance = (span * 0.62) / Math.tan(((FOV / 2) * Math.PI) / 180) / Math.max(0.55, fit),
    dir = new THREE.Vector3(0.3, 0.82, 0.49).normalize();
  return pose(t, t.clone().addScaledVector(dir, THREE.MathUtils.clamp(distance, 6, 60)));
}
const topWhole = () => {
  const bounds = planBounds({ rooms: ROOMS, walls: liveWallList(), angledWalls: ANGLED_WALLS });
  if (!bounds) return pose(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 19, 1e-4));
  const frame = topFrame(bounds, {
    aspect: SW() / SH(),
    fovDeg: FOV,
    ceilingMm: projectCeilingHeight(state.architecture, state.demolished),
  });
  fitOrbitRange(frame.height);
  return pose(planPoint(frame.target), planPoint(frame.position));
};

const curPose = () => pose(orbit.target.clone(), camera.position.clone());

function camTween(A: ScenePose, B: ScenePose, e: number) {
  const t = A.t.clone().lerp(B.t, e);
  const sa = new THREE.Spherical().setFromVector3(A.p.clone().sub(A.t)),
    sb = new THREE.Spherical().setFromVector3(B.p.clone().sub(B.t));
  let dth = sb.theta - sa.theta;
  dth = Math.atan2(Math.sin(dth), Math.cos(dth));
  const s = new THREE.Spherical(
    sa.radius + (sb.radius - sa.radius) * e,
    sa.phi + (sb.phi - sa.phi) * e,
    sa.theta + dth * e,
  );
  camera.position.copy(t).add(new THREE.Vector3().setFromSpherical(s));
  camera.lookAt(t);
  orbit.target.copy(t);
}
function setPose(P: ScenePose) {
  camera.position.copy(P.p);
  orbit.target.copy(P.t);
  camera.lookAt(P.t);
}
function animate(dur: number, fn: (t: number) => void) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    fn(1);
    renderDirty = true;
    return Promise.resolve();
  }
  return new Promise((res) => {
    anim = { t0: performance.now(), dur, fn, res };
  });
}
const wait = (ms: number) =>
  new Promise((r) =>
    setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms),
  );
function flyTo(B: ScenePose, dur = 900) {
  fly = { t0: performance.now(), dur, A: curPose(), B };
}
function flyToRoom(id: string) {
  const r = ROOMS.find((r) => r.id === id),
    xs = r!.poly.map((p) => p[0]),
    ys = r!.poly.map((p) => p[1]);
  const t = new THREE.Vector3(
    wx((Math.min(...xs) + Math.max(...xs)) / 2),
    0.6,
    wz((Math.min(...ys) + Math.max(...ys)) / 2),
  );
  const size = M(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
  const dir = camera.position.clone().sub(orbit.target).setY(0);
  if (dir.lengthSq() < 0.01) dir.set(0.6, 0, 0.8);
  dir.normalize();
  const dist = size * 1.3 + 2.2;
  flyTo(
    pose(t, new THREE.Vector3(t.x + dir.x * dist * 0.7, dist * 1.05, t.z + dir.z * dist * 0.7)),
  );
}

const CAPTURE_CUT_M = 1.2;
const CAPTURE_HOME_FILL = 0.9;
function captureSilhouette(rooms: typeof ROOMS, walls: typeof WALLS, angled: typeof ANGLED_WALLS) {
  const points = [];
  for (const h of [0, CAPTURE_CUT_M * 1000]) {
    for (const w of walls)
      points.push([w[0], h, w[1]], [w[2], h, w[1]], [w[2], h, w[3]], [w[0], h, w[3]]);
    for (const room of rooms) for (const [x, y] of room.poly || []) points.push([x, h, y]);
    for (const w of angled)
      if (w.start && w.end) points.push([w.start.x, h, w.start.y], [w.end.x, h, w.end.y]);
  }
  return points;
}
function frameCapture({ roomId = null }: { roomId?: string | null } = {}) {
  const room = roomId ? ROOMS.find((item) => item.id === roomId) : null;
  const bounds = roomId
    ? room?.poly?.length
      ? planBounds({ rooms: [room] })
      : null
    : planBounds({ rooms: ROOMS, walls: liveWallList(), angledWalls: ANGLED_WALLS });
  if (!bounds) return false;
  opt.cut = CAPTURE_CUT_M;
  sync(true);
  lampG.visible = false;
  sun.castShadow = false;
  const frame = isoFrame(bounds, {
    aspect: SW() / SH(),
    fovDeg: FOV,
    ceilingMm: CAPTURE_CUT_M * 1000,
    margin: 1 / CAPTURE_HOME_FILL,
    points: captureSilhouette(
      roomId ? [room!] : ROOMS,
      roomId ? [] : liveWallList(),
      roomId ? [] : ANGLED_WALLS,
    ),
  });
  fitOrbitRange(frame.distance);
  setPose(pose(planPoint(frame.target), planPoint(frame.position)));
  renderDirty = true;
  return true;
}
let lastCaptureLabelReport: NonNullable<CaptureLabelReport> | null = null;
function captureWithLabels() {
  const source = renderer.domElement;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  context.drawImage(source, 0, 0);
  lastCaptureLabelReport = { labels: 0, areaDropped: 0, shrunk: 0, skipped: 0, overlaps: 0 };
  if (!labelG.visible) return canvas.toDataURL('image/png');
  const fontPx = Math.round(canvas.width * 0.017),
    family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const items: {
    name: string;
    area: string;
    cx: number;
    cy: number;
    factor: number;
    withArea: boolean;
  }[] = [];
  for (const label of labelG.children as CSS2DObject[]) {
    if (!label.visible || !label.element) continue;
    const projected = label.position.clone().project(camera);
    if (projected.z > 1) continue;
    items.push({
      name: label.element.firstChild?.textContent || '',
      area: label.element.querySelector('small')?.textContent || '',
      cx: ((projected.x + 1) / 2) * canvas.width,
      cy: ((1 - projected.y) / 2) * canvas.height,
      factor: 1,
      withArea: true,
    });
  }
  const measure = (item: (typeof items)[number]) => {
    const size = Math.round(fontPx * item.factor);
    context.font = `600 ${size}px ${family}`;
    const nameWidth = context.measureText(item.name).width;
    context.font = `400 ${Math.round(size * 0.9)}px ${family}`;
    const areaWidth =
      item.withArea && item.area ? context.measureText(item.area).width + size * 0.5 : 0;
    const pad = size * 0.55,
      width = nameWidth + areaWidth + pad * 2,
      height = size * 1.9;
    return {
      x0: item.cx - width / 2,
      y0: item.cy - height / 2,
      x1: item.cx + width / 2,
      y1: item.cy + height / 2,
      size,
      pad,
      nameWidth,
      areaWidth,
    };
  };
  const overlapsOrOutside = (
    box: ReturnType<typeof measure>,
    others: ReturnType<typeof measure>[],
  ) =>
    box.x0 < 0 ||
    box.y0 < 0 ||
    box.x1 > canvas.width ||
    box.y1 > canvas.height ||
    others.some(
      (other) => box.x0 < other.x1 && other.x0 < box.x1 && box.y0 < other.y1 && other.y0 < box.y1,
    );
  for (let pass = 0; pass < 40; pass++) {
    const boxes = items.map((item) => measure(item));
    const bad = items.filter((item, i) =>
      overlapsOrOutside(
        boxes[i],
        boxes.filter((_, j) => j !== i),
      ),
    );
    if (!bad.length) break;
    for (const item of bad) {
      if (item.withArea && item.area) {
        item.withArea = false;
        lastCaptureLabelReport.areaDropped++;
      } else if (item.factor > 0.8) {
        item.factor *= 0.9;
        lastCaptureLabelReport.shrunk++;
      }
    }
  }
  const drawn: ReturnType<typeof measure>[] = [];
  for (const item of items) {
    const box = measure(item);
    if (overlapsOrOutside(box, drawn)) {
      lastCaptureLabelReport.skipped++;
      continue;
    }
    drawn.push(box);
    context.fillStyle = 'rgba(255,255,255,0.94)';
    context.strokeStyle = 'rgba(161,161,170,0.7)';
    context.lineWidth = Math.max(1, fontPx / 14);
    context.beginPath();
    context.roundRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0, (box.y1 - box.y0) / 2);
    context.fill();
    context.stroke();
    context.textBaseline = 'middle';
    context.textAlign = 'left';
    context.font = `600 ${box.size}px ${family}`;
    context.fillStyle = '#18181b';
    context.fillText(item.name, box.x0 + box.pad, item.cy);
    if (item.withArea && item.area) {
      context.font = `400 ${Math.round(box.size * 0.9)}px ${family}`;
      context.fillStyle = '#52525b';
      context.fillText(item.area, box.x0 + box.pad + box.nameWidth + box.size * 0.5, item.cy);
    }
  }
  lastCaptureLabelReport.labels = items.length;
  lastCaptureLabelReport.drawn = drawn.length;
  lastCaptureLabelReport.overlaps = drawn.reduce(
    (count, box, i) =>
      count +
      drawn
        .slice(i + 1)
        .filter(
          (other) =>
            box.x0 < other.x1 && other.x0 < box.x1 && box.y0 < other.y1 && other.y0 < box.y1,
        ).length,
    0,
  );
  return canvas.toDataURL('image/png');
}
function setSplit(on: boolean) {
  stage.classList.toggle('is3d', !on);
  renderDirty = true;
}
async function enter({ animate: animated = true, split = false } = {}) {
  init();
  active = true;
  renderer.setSize(SW(), SH());
  labelRenderer.setSize(SW(), SH());
  camera.aspect = SW() / SH();
  camera.updateProjectionMatrix();
  sync(true);
  opt.mode = 'orbit';
  if (!animated) {
    grow = furnGrow = 1;
    applyGrow();
    setPose(split ? homePose() : isoFrom(planPose()));
    orbit.enabled = true;
    showLabels(opt.labels);
    if (!split) stage.classList.add('is3d');
    startLoop();
    drawScene();
    updateSel();
    return;
  }
  orbit.enabled = false;
  showLabels(false);
  const A = planPose(),
    B = isoFrom(A);
  grow = 0;
  furnGrow = 0;
  applyGrow();
  setPose(A);
  stage.classList.add('animating');
  startLoop();
  drawScene();
  stage.classList.add('is3d');
  await wait(420);
  await animate(1700, (t) => {
    camTween(A, B, ease(clamp01(t / 0.85)));
    grow = ease(clamp01((t - 0.1) / 0.55));
    furnGrow = ease(clamp01((t - 0.45) / 0.5));
    applyGrow();
  });
  orbit.enabled = true;
  showLabels(opt.labels);
  stage.classList.remove('animating');
  updateSel();
}
async function exit({ animate: animated = true } = {}) {
  if (opt.mode === 'walk') {
    walkCtl.unlock();
    stopTouchWalk();
    $('#hint3d').textContent = HINT_ORBIT();
    $('#walkOverlay').style.display = 'none';
    $('#cross').style.display = 'none';
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    orbit.target.copy(camera.position).addScaledVector(dir, 3).setY(0);
    opt.mode = 'orbit';
    syncModeBtns();
  }
  fly = null;
  orbit.enabled = false;
  showLabels(false);
  if (!animated) {
    stage.classList.remove('is3d');
    transform?.detach();
    active = false;
    cancelAnimationFrame(raf);
    raf = 0;
    lastRender = 0;
    return;
  }
  stage.classList.add('animating');
  const A = curPose(),
    B = planPose();
  await animate(1300, (t) => {
    camTween(A, B, ease(clamp01((t - 0.1) / 0.9)));
    furnGrow = 1 - ease(clamp01(t / 0.45));
    grow = 1 - ease(clamp01((t - 0.2) / 0.6));
    applyGrow();
  });
  stage.classList.remove('is3d');
  await wait(450);
  transform?.detach();
  active = false;
  cancelAnimationFrame(raf);
  raf = 0;
  lastRender = 0;
  stage.classList.remove('animating');
  grow = furnGrow = 1;
  applyGrow();
}

const ray = new THREE.Raycaster(),
  ptr = new THREE.Vector2();
function aim(e?: { clientX: number; clientY: number }): void {
  if (!e) ptr.set(0, 0);
  else {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, (-(e.clientY - r.top) / r.height) * 2 + 1);
  }
  camera.updateMatrixWorld();
  ray.setFromCamera(ptr, camera);
}
function sceneDoorOf(object: THREE.Object3D): SceneDoor | undefined {
  let o: THREE.Object3D | null = object;
  while (o && !o.userData.door) o = o.parent;
  return o?.userData.door;
}
function useAimed(e?: { clientX: number; clientY: number }, reach: number = Infinity): void {
  aim(e);
  const hits = ray.intersectObjects([...(opt.furn ? [furnG] : []), archUp, lampG], true),
    solid = hits.find(({ object }) => {
      const { isMesh, visible, material, userData } = object as SceneNode;
      return (
        isMesh &&
        visible &&
        !userData.opening &&
        (material !== glassMat || Boolean(sceneDoorOf(object)))
      );
    });
  const doorway = hits.some(
    ({ distance, object }) =>
      distance <= reach &&
      object.userData.opening &&
      doors.some(({ id }) => id === object.userData.opening),
  );
  if (solid && (solid.distance <= reach || !doorway) && useLight(solid, reach)) return;
  for (const h of hits) {
    if (h.distance > reach) return;
    const hit = h.object as SceneNode;
    if (!hit.isMesh || !hit.visible) continue;
    const opening: string | undefined = hit.userData.opening,
      door = sceneDoorOf(hit) || (opening && doors.find((item) => item.id === opening));
    if (door) {
      toggleLeaves(door);
      return;
    }
    if (!opening && hit.material !== glassMat) return;
  }
}
function pick(e: { clientX: number; clientY: number }) {
  aim(e);
  const hits = ray.intersectObjects([...(opt.furn ? [furnG] : []), archUp, archFloor], true);

  for (const h of hits) {
    let o: THREE.Object3D | null = h.object;
    while (o && !o.userData.fid && o !== scene) o = o.parent;
    if (o?.userData.fid) return { fid: o.userData.fid };
  }
  for (const h of hits) {
    if (h.object.userData.initialWindow !== undefined)
      return { initialWindow: h.object.userData.initialWindow };
  }
  for (const h of hits) {
    if (h.object.userData.initialDoor !== undefined)
      return { initialDoor: h.object.userData.initialDoor };
  }

  for (const h of hits) {
    if (h.object.userData.room) return { room: h.object.userData.room };
  }
  for (const h of hits) {
    let o = h.object as THREE.Object3D & { material?: THREE.Material };
    if (o.material === glassMat) continue;
    if (o.userData.room) return { room: o.userData.room };
    return null;
  }
  return null;
}

const ground0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundAt(x: number, y: number) {
  if (!active || anim) return null;
  const r = renderer.domElement.getBoundingClientRect(),
    hit = new THREE.Vector3();
  ptr.set(((x - r.left) / r.width) * 2 - 1, (-(y - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  if (!ray.ray.intersectPlane(ground0, hit) || hit.distanceTo(camera.position) > 60) return null;

  const wall = ray
    .intersectObjects([archUp, archFloor], true)
    .find(
      (h) =>
        (h.object as THREE.Object3D & { material?: THREE.Material }).material !== glassMat &&
        h.object.visible,
    );
  if (wall && wall.distance < hit.distanceTo(camera.position) - 0.01)
    hit.set(wall.point.x, 0, wall.point.z);
  const px = (v: THREE.Vector3) => new THREE.Vector2((v.x * r.width) / 2, (v.y * r.height) / 2),
    a = px(hit.clone().project(camera));
  const s =
    Math.max(
      a.distanceTo(
        px(
          hit
            .clone()
            .add(new THREE.Vector3(1, 0, 0))
            .project(camera),
        ),
      ),
      a.distanceTo(
        px(
          hit
            .clone()
            .add(new THREE.Vector3(0, 0, 1))
            .project(camera),
        ),
      ),
    ) / 1000;
  return { x: hit.x * 1000 + OX, y: hit.z * 1000 + OY, s };
}
function updateSel() {
  const key = ui.sel?.kind === 'furn' ? ui.sel.id : '';
  if (key !== selKey) {
    selKey = key;
    renderDirty = true;
    if (selHelper) {
      scene.remove(selHelper);
      selHelper.geometry.dispose();
      selHelper = null;
    }
    const g = key && furnG.children.find((g) => g.userData.fid === key);
    if (g) {
      selHelper = new THREE.BoxHelper(g, 0xb5653a);
      scene.add(selHelper);
    }
  }
  if (selHelper) selHelper.update();
  if (transform) {
    const f = key && getF(key);
    const group = key && furnG.children.find((g) => g.userData.fid === key);
    if (
      active &&
      opt.mode === 'orbit' &&
      studio.tool !== 'off' &&
      group &&
      f &&
      !String(f.type).startsWith('window') &&
      !String(f.type).startsWith('door')
    ) {
      if (transform.object !== group) transform.attach(group);
      transformFid = key;
      transform.setMode(studio.tool);
      transform.showX = transform.showZ = studio.tool !== 'rotate';
      transform.showY =
        studio.tool === 'rotate' ||
        (studio.tool === 'translate' &&
          !!elevationRange(f, projectCeilingHeight(state.architecture, state.demolished)));
    } else {
      transform.detach();
      transformFid = null;
    }
  }
}

const HINT_ORBIT = () =>
  COARSE
    ? tr(
        'ui.editor.1.finger.orbits.2.fingers.zoom.pan.select.furniture.to.drag.it.tap.doors.to.open',
      )
    : tr(
        'ui.editor.left.drag.orbits.right.drag.pans.scroll.zooms.select.furniture.to.drag.it.click.doors.to.open',
      );
const HINT_TOUCHWALK = () => tr('ui.editor.joystick.moves.drag.to.look.tap.doors.to.open');
const HINT_WALK = () => tr('ui.editor.wasd.moves.mouse.looks.shift.runs.e.opens.doors.esc.pauses');
function syncHint3d() {
  const hint = opt.mode === 'orbit' ? HINT_ORBIT() : touchWalk ? HINT_TOUCHWALK() : HINT_WALK(),
    lights = opt.mode === 'walk' && allLights().size > 0;
  $('#hint3d').textContent = !lights
    ? hint
    : touchWalk
      ? `${hint} · ${tr('ui.walk.switch.tap')}`
      : `${hint} · ${tr('ui.walk.switch.click')} · ${tr('ui.walk.lights.keys')}`;
}
let touchWalk = false;
const joy: { x: number; y: number; id: number | null } = { x: 0, y: 0, id: null },
  eul = new THREE.Euler(0, 0, 0, 'YXZ');
function lookBy(dx: number, dy: number) {
  eul.setFromQuaternion(camera.quaternion);
  eul.y += dx * 0.005;
  eul.x = THREE.MathUtils.clamp(eul.x + dy * 0.005, -1.35, 1.35);
  camera.quaternion.setFromEuler(eul);
}
function startTouchWalk() {
  touchWalk = true;
  $('#walkOverlay').style.display = 'none';
  $('#joy').style.display = 'block';
  $('#walkExit').style.display = 'block';
  syncHint3d();
}
function stopTouchWalk() {
  touchWalk = false;
  joy.x = joy.y = 0;
  joy.id = null;
  $('#joy i').style.transform = '';
  $('#joy').style.display = 'none';
  $('#walkExit').style.display = 'none';
}
function bindJoystick() {
  const el = $('#joy'),
    knob = $('#joy i'),
    R = 50;
  const upd = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2),
      dy = e.clientY - (r.top + r.height / 2);
    const L = Math.hypot(dx, dy);
    if (L > R) {
      dx *= R / L;
      dy *= R / L;
    }
    joy.x = dx / R;
    joy.y = dy / R;
    knob.style.transform = `translate(${dx}px,${dy}px)`;
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joy.id = e.pointerId;
    el.setPointerCapture(e.pointerId);
    upd(e);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === joy.id) upd(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== joy.id) return;
    joy.id = null;
    joy.x = joy.y = 0;
    knob.style.transform = '';
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
function forgetWalkContext() {
  focusRoomId = null;
  lastWalk = null;
}
window.addEventListener('floorplan:project-change', ((event: CustomEvent) => {
  if (event.detail?.type !== 'open') return;
  forgetWalkContext();
  switched.clear();
}) as EventListener);
window.addEventListener('floorplan:level-change', forgetWalkContext);
function rememberWalker() {
  const heading = camera.getWorldDirection(new THREE.Vector3());
  lastWalk = {
    x: Math.round(camera.position.x * 1000 + OX),
    y: Math.round(camera.position.z * 1000 + OY),
    heading: { x: heading.x, y: heading.z },
  };
}
function placeWalker(selectedRoomId: string | null) {
  const start = walkStart({
    rooms: ROOMS,
    walls: liveWallList(),
    angledWalls: ANGLED_WALLS,
    furniture: state.furniture || [],
    doors: DOORS,
    focusRoomId: selectedRoomId || focusRoomId,
    lastWalk,
  });
  if (!start) {
    camera.position.set(wx(4200), eye, wz(8755));
    camera.lookAt(wx(7000), 1.5, wz(8755));
    return;
  }
  camera.position.set(wx(start.x), eye, wz(start.y));
  camera.lookAt(wx(start.x) + start.heading.x * 2.8, 1.5, wz(start.y) + start.heading.y * 2.8);
}

type SceneNode = THREE.Object3D & {
  isMesh?: boolean;
  isLine?: boolean;
  isLineSegments?: boolean;
  isPoints?: boolean;
  isSprite?: boolean;
  material?: THREE.Material | THREE.Material[];
};
type SavedNode = {
  node: SceneNode;
  material?: THREE.Material | THREE.Material[];
  visible: boolean;
};
type PixelStat = {
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cells: number[];
};
type StandingPoint = { height: number; item?: StairFurniture; up?: boolean; to?: string };
type ShotState = { before: { cut: number; visible: Map<SceneNode, boolean> } };

function setMode(m: string): void {
  if (anim) return;
  if (opt.mode === 'walk' && m !== 'walk') rememberWalker();
  const wasWalking = opt.mode === 'walk';
  opt.mode = m;
  syncModeBtns();
  if (m === 'walk') {
    const selectedRoomId = ui.sel?.kind === 'room' ? ui.sel.id : null;
    select(null);
    if (opt.cut < H) {
      opt.cut = H;
      syncCutBtns();
      sync();
    }
    orbit.enabled = false;
    fly = null;
    if (viewState.readOnly) {
      const center = planPose().t;
      const room = ROOMS.find((item) => item.counted !== false);
      if (room) {
        const [x, y] = polylabel(room.poly, 50);
        center.set(wx(x), 0, wz(y));
      }
      camera.position.set(center.x, 1.6, center.z);
      camera.lookAt(center.x + 2.8, 1.5, center.z);
    } else {
      placeWalker(selectedRoomId);
      focusRoomId = null;
    }
    $('#walkOverlay').style.display = 'flex';
    syncHint3d();
  } else {
    walkCtl.unlock();
    stopTouchWalk();
    orbit.enabled = true;
    $('#walkOverlay').style.display = 'none';
    $('#cross').style.display = 'none';
    syncHint3d();
    if (!viewState.readOnly && wasWalking)
      orbit.target
        .copy(camera.position)
        .addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 2);
    flyTo(viewState.readOnly ? isoFrom(planPose()) : isoWhole());
  }
  showLabels(opt.labels && m === 'orbit');
  lightLamps();
  archUp.traverse((o) => {
    if (o.userData.walkOnly) o.visible = m === 'walk';
  });
  if (m === 'walk') void prepareLampShadows(renderer, scene, camera);
}
const leafStart = new THREE.Vector3(),
  leafEnd = new THREE.Vector3();
function leafDistance({ node, from, to }: SceneLeaf, x: number, z: number): number {
  node.updateWorldMatrix(true, false);
  node.localToWorld(leafStart.set(from, 0, 0));
  node.localToWorld(leafEnd.set(to, 0, 0));
  const dx = leafEnd.x - leafStart.x,
    dz = leafEnd.z - leafStart.z,
    t = clamp01(((x - leafStart.x) * dx + (z - leafStart.z) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(x - (leafStart.x + t * dx), z - (leafStart.z + t * dz));
}
function blocked(x: number, z: number, r = 0.22): boolean {
  for (const [x0, z0, x1, z1, thick = 0.18] of colliders) {
    const minX = Math.min(x0, x1),
      maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1),
      maxZ = Math.max(z0, z1);
    const thresh = r + thick / 2;
    if (x < minX - thresh || x > maxX + thresh || z < minZ - thresh || z > maxZ + thresh) continue;
    const dx = x1 - x0,
      dz = z1 - z0,
      lenSq = dx * dx + dz * dz;
    if (lenSq <= 1e-6) {
      if (Math.hypot(x - x0, z - z0) < thresh) return true;
      continue;
    }
    const t = clamp01(((x - x0) * dx + (z - z0) * dz) / lenSq);
    const px = x0 + t * dx,
      pz = z0 + t * dz;
    if (Math.hypot(x - px, z - pz) < thresh) return true;
  }
  const here = camera.position;
  for (const door of doors)
    for (const leaf of door.leaves) {
      const gap = leafDistance(leaf, x, z);
      if (gap < r * 0.8 && gap < leafDistance(leaf, here.x, here.z)) return true;
    }
  return false;
}
function stepWalk(dt: number): void {
  if (!walkCtl.isLocked && !touchWalk) return;
  const sp = (keys.ShiftLeft || keys.ShiftRight ? 2.6 : 1.4) * dt,
    fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x),
    mv = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) mv.add(fwd);
  if (keys.KeyS || keys.ArrowDown) mv.sub(fwd);
  if (keys.KeyD || keys.ArrowRight) mv.add(right);
  if (keys.KeyA || keys.ArrowLeft) mv.sub(right);
  if (touchWalk) {
    mv.addScaledVector(fwd, -joy.y).addScaledVector(right, joy.x);
  }
  const mag = Math.min(1, mv.length());
  if (mag < 0.05) return;
  mv.normalize().multiplyScalar(sp * mag);
  const p = camera.position;
  if (!blocked(p.x + mv.x, p.z)) p.x += mv.x;
  if (!blocked(p.x, p.z + mv.z)) p.z += mv.z;
  climb(dt);
}
const eye = 1.6;
function standingOn(x: number, z: number): StandingPoint {
  const point = { x: x * 1000 + OX, y: z * 1000 + OY };
  for (const item of state.furniture) {
    if (!isStair(item)) continue;
    const height = stairHeightAt(item, point);
    if (height !== null) return { height, item, up: true };
  }
  const stack = levelStack(state),
    index = stack.findIndex((level) => level.active);
  if (index > 0)
    for (const item of levelContent(state, stack[index - 1].id).furniture || []) {
      if (!isStair(item) || item.toLevel !== stack[index].id) continue;
      const height = stairHeightAt(item, point);
      if (height !== null)
        return { height: height - stairSpec(item).rise, item, up: false, to: stack[index - 1].id };
    }
  return { height: 0 };
}
function climb(dt: number): void {
  const p = camera.position,
    ground = standingOn(p.x, p.z),
    target = eye + M(ground.height);
  p.y += (target - p.y) * Math.min(1, dt * 12);
  if (!ground.item) return;
  const spec = stairSpec(ground.item),
    half = spec.riser / 2;
  if (ground.up && ground.item.toLevel && ground.height >= spec.rise - half) {
    if (setActiveLevel(ground.item.toLevel, { silent: true })) p.y -= M(spec.rise);
  } else if (!ground.up && ground.height <= -spec.rise + half) {
    if (setActiveLevel(ground.to as string, { silent: true })) p.y += M(spec.rise);
  }
}
addEventListener('keydown', (e) => {
  if (!active || (e.target as Element).matches('input,select,textarea')) return;
  keys[e.code] = true;
  if (opt.mode !== 'walk') return;
  if (e.code === 'KeyE') useAimed(undefined, 2.5);
  else if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) useLightKey(e.key, e.code);
});
addEventListener('keyup', (e) => (keys[e.code] = false));
document.addEventListener('mousedown', (e) => {
  if (active && opt.mode === 'walk' && walkCtl.isLocked && e.button === 0) useAimed(undefined, 2.5);
});

function syncModeBtns() {
  document
    .querySelectorAll<HTMLElement>('#modes3d .btn')
    .forEach((b) => b.classList.toggle('on', b.dataset.mode === opt.mode));
}
function syncCutBtns() {
  document
    .querySelectorAll<HTMLElement>('[data-cut]')
    .forEach((b) => b.classList.toggle('on', +b.dataset.cut! === opt.cut));
}
function syncWalkTexts() {
  const t = COARSE
    ? [
        tr('ui.editor.tap.to.start.at.the.front.door'),
        tr('ui.editor.joystick.moves.drag.on.screen.to.look'),
        tr('ui.editor.tap.doors.to.open.exit.walk.returns.to.orbit'),
      ]
    : [
        tr('ui.editor.click.to.start.at.the.front.door'),
        tr('ui.editor.w.a.s.d.move.mouse.looks.shift.runs'),
        tr('ui.editor.e.opens.the.door.ahead.esc.pauses'),
      ];
  t.forEach((h, i) => ($('#wo' + (i + 1)).innerHTML = viewState.readOnly && i === 0 ? '' : h));
  syncHint3d();
}
function bindUI() {
  document
    .querySelectorAll<HTMLElement>('#modes3d .btn')
    .forEach((b) => (b.onclick = () => setMode(b.dataset.mode!)));

  $('#walkOverlay').onclick = () => (COARSE ? startTouchWalk() : walkCtl.lock());
  document.addEventListener('pointerlockerror', () => {
    if (active && opt.mode === 'walk') startTouchWalk();
  });
  $('#walkExit').onclick = () => setMode('orbit');
  bindJoystick();
  syncWalkTexts();
  $('#vIso').onclick = () => {
    if (opt.mode === 'walk') setMode('orbit');
    else flyTo(viewState.readOnly ? isoFrom(planPose()) : isoWhole());
  };
  $('#vTop').onclick = () => {
    if (opt.mode === 'walk') setMode('orbit');
    flyTo(viewState.readOnly ? planPose() : topWhole());
  };
  document.querySelectorAll<HTMLElement>('[data-cut]').forEach(
    (b) =>
      (b.onclick = () => {
        if (opt.mode === 'walk') return;
        opt.cut = +b.dataset.cut!;
        syncCutBtns();
        sync();
      }),
  );
  document.querySelectorAll<HTMLElement>('#toggles3d .btn').forEach(
    (b) =>
      (b.onclick = () => {
        const k = b.dataset.t as 'furn' | 'labels' | 'night';
        opt[k] = !opt[k];
        b.classList.toggle('on', opt[k]);
        if (k === 'furn') {
          furnG.visible = opt.furn;
          if (!opt.furn && ui.sel?.kind === 'furn') select(null);
          lightLamps();
        }
        if (k === 'labels') showLabels(opt.labels && opt.mode === 'orbit' && !anim);
        if (k === 'night') applyLight();
      }),
  );
}

const timer = new THREE.Timer();
function startLoop() {
  if (!raf) {
    timer.update();
    raf = requestAnimationFrame(loop);
  }
}
let lastRender = 0;
function fitDepthRange() {
  const centre = sun.target.position,
    radius = Math.hypot(sun.shadow.camera.right * 1.15, opt.cut + 1),
    reach = camera.position.distanceTo(centre),
    focus = opt.mode === 'walk' ? 0 : camera.position.distanceTo(orbit.target) * 0.04,
    near = THREE.MathUtils.clamp(Math.max(reach - radius, focus), 0.05, 60),
    far = reach + radius + 10;
  if (Math.abs(camera.near - near) < 1e-3 && Math.abs(camera.far - far) < 1e-2) return;
  camera.near = near;
  camera.far = far;
  camera.updateProjectionMatrix();
}

let drawOccluded: () => boolean = () => false;
const occludes = (): boolean =>
  !COARSE && studio.quality !== 'low' && (opt.mode === 'orbit' || studio.quality === 'high');

function drawScene() {
  if (sun) fitDepthRange();
  if (!occludes() || !drawOccluded()) renderer.render(scene, camera);
}

function loop(timestamp = 0) {
  raf = requestAnimationFrame(loop);

  if (document.hidden || !active) {
    timer.update(timestamp);
    return;
  }
  const due = anim || fly ? timestamp : nextFrame(timestamp, lastRender, 1000 / (COARSE ? 30 : 60));
  if (due === null) return;
  lastRender = due;
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.05),
    now = performance.now();
  const growing = !!anim,
    moving = growing || !!fly || opt.mode !== 'orbit';
  if (anim) {
    const t = clamp01((now - anim.t0) / anim.dur);
    anim.fn(t);
    if (t >= 1) {
      const r = anim.res;
      anim = null;
      r();
    }
  } else if (fly) {
    const t = clamp01((now - fly.t0) / fly.dur);
    camTween(fly.A, fly.B, ease(t));
    if (t >= 1) fly = null;
  } else if (opt.mode === 'orbit') orbit.update();
  else stepWalk(dt);
  let doorsMoving = false;
  for (const { leaves } of doors)
    for (const leaf of leaves) {
      const target = leaf.open ? 1 : 0;
      if (Math.abs(target - leaf.cur) > 0.001) doorsMoving = true;
      leaf.cur += (target - leaf.cur) * Math.min(1, dt * 6);
      poseLeaf(leaf, leaf.cur);
    }
  if (doorsMoving) shadeLamps();
  updateSel();
  if (!renderDirty && !moving && !doorsMoving) return;
  renderer.shadowMap.autoUpdate = renderDirty || doorsMoving || growing;
  renderDirty = false;
  warmLampShadows(renderer, scene, camera);
  drawScene();
  if (outdatedFurniture.children.length) clearGroup(outdatedFurniture);
  renderer.shadowMap.autoUpdate = true;
  labelRenderer.render(scene, camera);
}

async function shot() {
  await waitForSceneAssets();
  if (!(await authorizeExport('3D PNG'))) return;
  const a = document.createElement('a');
  a.download = 'floor-plan-design' + '-3D.png';
  a.href = renderer.domElement.toDataURL('image/png');
  a.click();
}

async function shotHD() {
  await waitForSceneAssets();
  if (!(await authorizeExport('3D PNG HD'))) return;
  const curPR = renderer.getPixelRatio();
  renderer.setPixelRatio(Math.min(4, Math.max(2.5, (window.devicePixelRatio || 1) * 2)));
  drawScene();
  const a = document.createElement('a');
  a.download = 'floor-plan-design-HD' + '.png';
  a.href = renderer.domElement.toDataURL('image/png');
  a.click();
  renderer.setPixelRatio(curPR);
  drawScene();
}

function relang() {
  syncWalkTexts();
  if (inited) buildLabels();
}

const idFrame = Object.freeze({ width: 256, height: 192 });
let idTarget: THREE.WebGLRenderTarget | null = null;
const normalizeYawDeg = (deg: number): number => Math.round((((deg % 360) + 360) % 360) * 10) / 10;
const shotPalette = (id: number): [number, number, number] => [
  ((id * 97) % 200) + 55,
  ((id * 57) % 200) + 55,
  ((id * 151) % 200) + 55,
];

function renderCameraFor(view: CameraView | null, aspect: number): THREE.PerspectiveCamera {
  const shotCamera = new THREE.PerspectiveCamera(45, aspect, 0.05, 200);
  if (view) {
    const yaw = THREE.MathUtils.degToRad(view.yawDeg),
      pitch = THREE.MathUtils.degToRad(view.pitchDeg || 0),
      across = THREE.MathUtils.degToRad(view.hfovDeg);
    shotCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect));
    shotCamera.position.set(wx(view.position[0]), M(view.eyeMm), wz(view.position[1]));
    shotCamera.lookAt(
      shotCamera.position
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(pitch) * Math.cos(yaw),
            Math.sin(pitch),
            Math.cos(pitch) * Math.sin(yaw),
          ),
        ),
    );
  } else {
    shotCamera.position.copy(camera.position);
    shotCamera.quaternion.copy(camera.quaternion);
    const across =
      2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
    shotCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect));
  }
  shotCamera.near = 0.05;
  shotCamera.updateProjectionMatrix();
  shotCamera.updateMatrixWorld(true);
  return shotCamera;
}

function medianOf(values: number[]): number {
  const sorted = values.sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
}

function objectPass(
  shotCamera: THREE.PerspectiveCamera,
  frame: ImageData,
): { observed: ObservedObject[]; masks: string } {
  const { width, height } = idFrame;
  if (!idTarget) idTarget = new THREE.WebGLRenderTarget(width, height);
  const groups = furnG.children.filter((group) => group.userData.fid && group.visible),
    owners = new Map<number, string>(),
    saved: SavedNode[] = [],
    created: THREE.Material[] = [],
    coded = new Set<SceneNode>(),
    black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false });
  created.push(black);
  const hide = (node: SceneNode) => {
    saved.push({ node, material: node.material, visible: node.visible });
    node.visible = false;
  };
  const remember = (node: SceneNode, material: THREE.Material) => {
    saved.push({ node, material: node.material, visible: node.visible });
    node.material = Array.isArray(node.material) ? node.material.map(() => material) : material;
  };
  const nonBlocking = (node: SceneNode): boolean => {
    const material = node.material;
    return (
      material === glassMat ||
      (!!material &&
        !Array.isArray(material) &&
        ((material.transparent && material.opacity < 0.5) || material.depthWrite === false))
    );
  };
  groups.forEach((group, index) => {
    const id = index + 1,
      material = new THREE.MeshBasicMaterial({
        color: new THREE.Color((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255),
        fog: false,
        toneMapped: false,
      });
    created.push(material);
    owners.set(id, String(group.userData.fid));
    group.traverse((node: SceneNode) => {
      if (!node.isMesh || !node.visible || coded.has(node)) return;
      coded.add(node);
      if (nonBlocking(node)) hide(node);
      else remember(node, material);
    });
  });
  scene.traverse((node: SceneNode) => {
    if (!node.visible || coded.has(node)) return;
    if (node.isLine || node.isLineSegments || node.isPoints || node.isSprite) {
      coded.add(node);
      hide(node);
      return;
    }
    if (!node.isMesh) return;
    coded.add(node);
    if (nonBlocking(node)) hide(node);
    else remember(node, black);
  });
  const background = scene.background,
    clearColor = renderer.getClearColor(new THREE.Color()),
    clearAlpha = renderer.getClearAlpha(),
    previous = renderer.getRenderTarget(),
    pixels = new Uint8Array(width * height * 4);
  scene.background = null;
  renderer.setClearColor(0x000000, 1);
  try {
    renderer.setRenderTarget(idTarget);
    renderer.clear();
    renderer.render(scene, shotCamera);
    renderer.readRenderTargetPixels(idTarget, 0, 0, width, height, pixels);
  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(clearColor, clearAlpha);
    scene.background = background;
    saved.forEach(({ node, material, visible }) => {
      node.material = material;
      node.visible = visible;
    });
    created.forEach((material) => material.dispose());
  }
  const stats = new Map<number, PixelStat>();
  for (let row = 0; row < height; row++) {
    const y = height - 1 - row;
    for (let x = 0; x < width; x++) {
      const i = (row * width + x) * 4,
        id = pixels[i] + pixels[i + 1] * 256 + pixels[i + 2] * 65536;
      if (!id) continue;
      let entry = stats.get(id);
      if (!entry) {
        entry = { count: 0, minX: width, maxX: -1, minY: height, maxY: -1, cells: [] };
        stats.set(id, entry);
      }
      entry.count++;
      entry.minX = Math.min(entry.minX, x);
      entry.maxX = Math.max(entry.maxX, x);
      entry.minY = Math.min(entry.minY, y);
      entry.maxY = Math.max(entry.maxY, y);
      entry.cells.push(y * width + x);
    }
  }
  const observed: ObservedObject[] = [],
    picture = new ImageData(width, height);
  for (let i = 3; i < picture.data.length; i += 4) picture.data[i] = 255;
  for (const [id, entry] of stats) {
    const fid = owners.get(id);
    if (!fid) continue;
    const share = entry.count / (width * height),
      partial =
        entry.minX === 0 ||
        entry.minY === 0 ||
        entry.maxX === width - 1 ||
        entry.maxY === height - 1,
      bounds = new THREE.Box3().setFromObject(groups[id - 1]),
      small = (bounds.max.x - bounds.min.x) * (bounds.max.z - bounds.min.z) < 0.5;
    entry.cells.forEach((cell) => {
      const [r, g, b] = shotPalette(id);
      picture.data.set([r, g, b, 255], cell * 4);
    });
    if (!(share >= 0.003 || (share >= 0.001 && small && !partial))) continue;
    const channels: number[][] = [[], [], []];
    entry.cells.forEach((cell) => {
      const x = (cell % width) * 4 + 2,
        y = Math.floor(cell / width) * 4 + 2,
        i = (y * frame.width + x) * 4;
      channels[0].push(frame.data[i]);
      channels[1].push(frame.data[i + 1]);
      channels[2].push(frame.data[i + 2]);
    });
    const [r, g, b] = channels.map(medianOf);
    observed.push({
      id: fid,
      share: Math.round(share * 10000) / 10000,
      bbox: [
        Math.round((entry.minX / width) * 1000) / 1000,
        Math.round((entry.minY / height) * 1000) / 1000,
        Math.round(((entry.maxX + 1) / width) * 1000) / 1000,
        Math.round(((entry.maxY + 1) / height) * 1000) / 1000,
      ],
      partial,
      sampledHex: `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`,
    });
  }
  const masks = document.createElement('canvas');
  masks.width = width;
  masks.height = height;
  masks.getContext('2d')!.putImageData(picture, 0, 0);
  return { observed, masks: masks.toDataURL('image/png') };
}

async function beginShot(current: boolean): Promise<ShotState> {
  const before = { cut: opt.cut, visible: new Map<SceneNode, boolean>() };
  const ceiling = M(projectCeilingHeight(state.architecture, state.demolished));
  if (!current && opt.cut < ceiling) opt.cut = Math.max(H, ceiling) + 0.02;
  try {
    sync(!active || opt.cut !== before.cut);
    await waitForSceneAssets();
  } catch (error) {
    opt.cut = before.cut;
    if (active) sync();
    throw error;
  }
  const hidden: (THREE.Object3D | null | undefined)[] = [
    transform?.getHelper?.(),
    selHelper,
    sunPathG,
    labelG,
  ].filter(Boolean);
  scene.traverse((node: SceneNode) => {
    if (node.isLine || hidden.includes(node)) {
      before.visible.set(node, node.visible);
      node.visible = false;
    } else if (node.userData.walkOnly && node.isMesh && !current) {
      before.visible.set(node, node.visible);
      node.visible = true;
    }
  });
  if (!current) doors.forEach(({ leaves }) => leaves.forEach((leaf) => poseLeaf(leaf, 0)));
  return { before };
}

function endShot({ before }: ShotState): void {
  doors.forEach(({ leaves }) => leaves.forEach((leaf) => poseLeaf(leaf, leaf.cur)));
  before.visible.forEach((visible, node) => (node.visible = visible));
  if (opt.cut !== before.cut) {
    opt.cut = before.cut;
    if (active) sync();
  }
  renderDirty = true;
  if (active) {
    drawScene();
    labelRenderer.render(scene, camera);
  }
}

async function renderShot(
  { view = null, preview, reference }: RenderShotOptions = {} as RenderShotOptions,
): Promise<RenderShotResult> {
  if (anim) throw Error('BUSY');
  init();
  const current = !view && active;
  const shot = await beginShot(current);
  const pixelRatio = renderer.getPixelRatio(),
    size = renderer.getSize(new THREE.Vector2()),
    shotCamera = renderCameraFor(current ? null : view, preview.width / preview.height),
    sky = { intensity: hemi.intensity, ground: hemi.groundColor.getHex() };
  if (!opt.night && editorPreferences.renderStyle !== 'handDrawn') {
    hemi.intensity = Math.max(hemi.intensity, 1.45);
    hemi.groundColor.set(0xe9e4dc);
  }
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(preview.width, preview.height, false);
    renderer.render(scene, shotCamera);
    const frame = document.createElement('canvas');
    frame.width = preview.width;
    frame.height = preview.height;
    const frameContext = frame.getContext('2d', { willReadFrequently: true })!;
    frameContext.drawImage(renderer.domElement, 0, 0, preview.width, preview.height);
    const framePixels = frameContext.getImageData(0, 0, preview.width, preview.height);
    const canvas = document.createElement('canvas');
    canvas.width = reference.width;
    canvas.height = reference.height;
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(renderer.domElement, 0, 0, reference.width, reference.height);
    const previewUrl = renderer.domElement.toDataURL('image/jpeg', 0.9),
      referenceUrl = canvas.toDataURL('image/png'),
      { observed, masks } = objectPass(shotCamera, framePixels);
    const direction = shotCamera.getWorldDirection(new THREE.Vector3());
    return {
      mode: current ? 'current' : 'auto',
      preview: previewUrl,
      reference: referenceUrl,
      masks,
      observed,
      visibleIds: observed.map((entry) => entry.id),
      camera: {
        positionMm: [
          Math.round(shotCamera.position.x * 1000 + OX),
          Math.round(shotCamera.position.z * 1000 + OY),
        ],
        eyeMm: Math.round(shotCamera.position.y * 1000),
        vfovDeg: Math.round(shotCamera.fov * 10) / 10,
        hfovDeg:
          Math.round(
            THREE.MathUtils.radToDeg(
              2 *
                Math.atan(
                  Math.tan(THREE.MathUtils.degToRad(shotCamera.fov) / 2) * shotCamera.aspect,
                ),
            ) * 10,
          ) / 10,
        yawDeg: normalizeYawDeg(THREE.MathUtils.radToDeg(Math.atan2(direction.z, direction.x))),
        pitchDeg: Math.round(THREE.MathUtils.radToDeg(Math.asin(direction.y)) * 10) / 10 || 0,
      },
    };
  } finally {
    hemi.intensity = sky.intensity;
    hemi.groundColor.setHex(sky.ground);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(size.x, size.y, false);
    endShot(shot);
  }
}

const measureSize = Object.freeze({ width: 96 });
let measureTarget: THREE.WebGLRenderTarget | null = null;

function isUnder(node: THREE.Object3D, root: THREE.Object3D | null | undefined): boolean {
  for (let o: THREE.Object3D | null = node; o; o = o.parent) if (o === root) return true;
  return false;
}

function measureClass(node: SceneNode): string {
  const material = node.material;
  if (
    material === glassMat ||
    (!!material && !Array.isArray(material) && material.transparent && material.opacity < 0.5)
  )
    return 'glass';
  let owner: SceneNode | null = node;
  while (owner && owner !== scene && owner.userData.fid === undefined) owner = owner.parent;
  if (owner && owner !== scene) return `f:${owner.userData.fid}`;
  if (node.userData.ceiling) return 'ceiling';
  if (isUnder(node, archFloor)) return 'floor';
  if (isUnder(node, archUp)) return 'wall';
  return 'other';
}

async function measureViews(
  views: CameraView[],
  { aspect = 4 / 3 }: { aspect?: number } = {},
): Promise<MeasuredView[]> {
  if (anim) throw Error('BUSY');
  init();
  const shot = await beginShot(false);
  const { width } = measureSize,
    height = Math.max(1, Math.round(width / aspect)),
    total = width * height,
    shadowAuto = renderer.shadowMap.autoUpdate,
    background = scene.background,
    clearColor = renderer.getClearColor(new THREE.Color()),
    clearAlpha = renderer.getClearAlpha(),
    previous = renderer.getRenderTarget(),
    keys: string[] = [],
    ids = new Map<string, number>(),
    materials = new Map<number, THREE.MeshBasicMaterial>(),
    created: THREE.Material[] = [],
    saved: SavedNode[] = [],
    groups = new Map<string, THREE.Object3D>(),
    info = new Map<string, { centre: THREE.Vector3; front: THREE.Vector3 }>(),
    pixels = new Uint8Array(total * 4),
    results: MeasuredView[] = [];
  if (!measureTarget || measureTarget.width !== width || measureTarget.height !== height) {
    measureTarget?.dispose();
    measureTarget = new THREE.WebGLRenderTarget(width, height);
  }
  const idFor = (key: string): number => {
    if (!ids.has(key)) {
      keys.push(key);
      ids.set(key, keys.length);
    }
    return ids.get(key)!;
  };
  const paint = (node: SceneNode, key: string): void => {
    const id = idFor(key);
    if (!materials.has(id)) {
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255),
        fog: false,
        toneMapped: false,
      });
      created.push(material);
      materials.set(id, material);
    }
    const material = materials.get(id)!;
    saved.push({ node, material: node.material, visible: node.visible });
    node.material = Array.isArray(node.material) ? node.material.map(() => material) : material;
  };
  const meshes: SceneNode[] = [],
    lines: SceneNode[] = [];
  scene.traverseVisible((node: SceneNode) => {
    const material = node.material;
    if (node.isLine || node.isPoints || node.isSprite) lines.push(node);
    else if (
      node.isMesh &&
      !Array.isArray(material) &&
      material?.transparent &&
      material.opacity < 0.05
    )
      lines.push(node);
    else if (node.isMesh) meshes.push(node);
  });
  lines.forEach((node) => saved.push({ node, material: node.material, visible: node.visible }));
  lines.forEach((node) => (node.visible = false));
  meshes.forEach((node) => paint(node, measureClass(node)));
  furnG?.children.forEach((group) => {
    if (group.userData.fid !== undefined) groups.set(String(group.userData.fid), group);
  });
  scene.updateMatrixWorld(true);
  renderer.shadowMap.autoUpdate = false;
  scene.background = null;
  renderer.setClearColor(0x000000, 1);
  try {
    for (const key of keys) {
      const group = key.startsWith('f:') && groups.get(key.slice(2));
      if (!group) continue;
      const box = new THREE.Box3().setFromObject(group);
      info.set(key.slice(2), {
        centre: box.getCenter(new THREE.Vector3()),
        front: new THREE.Vector3(0, 0, 1).applyQuaternion(
          group.getWorldQuaternion(new THREE.Quaternion()),
        ),
      });
    }
    for (const view of views) {
      const cam = renderCameraFor(view, aspect);
      renderer.setRenderTarget(measureTarget);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(measureTarget, 0, 0, width, height, pixels);
      const stats = new Map<number, Omit<PixelStat, 'cells'>>();
      let empty = 0;
      for (let row = 0; row < height; row++) {
        const y = height - 1 - row;
        for (let x = 0; x < width; x++) {
          const i = (row * width + x) * 4,
            id = pixels[i] + pixels[i + 1] * 256 + pixels[i + 2] * 65536;
          if (!id) {
            empty++;
            continue;
          }
          let entry = stats.get(id);
          if (!entry) {
            entry = { count: 0, minX: width, maxX: -1, minY: height, maxY: -1 };
            stats.set(id, entry);
          }
          entry.count++;
          entry.minX = Math.min(entry.minX, x);
          entry.maxX = Math.max(entry.maxX, x);
          entry.minY = Math.min(entry.minY, y);
          entry.maxY = Math.max(entry.maxY, y);
        }
      }
      const classes: Record<string, number> = {
          wall: 0,
          floor: 0,
          ceiling: 0,
          glass: 0,
          other: 0,
          empty: 0,
        },
        objects: MeasuredObject[] = [];
      classes.empty = empty / total;
      for (const [id, entry] of stats) {
        const key = keys[id - 1],
          share = entry.count / total;
        if (!key.startsWith('f:')) {
          classes[key] = (classes[key] || 0) + share;
          continue;
        }
        const fid = key.slice(2),
          known = info.get(fid);
        let facing: number | null = null,
          distance: number | null = null;
        if (known) {
          const dx = cam.position.x - known.centre.x,
            dz = cam.position.z - known.centre.z,
            length = Math.hypot(dx, dz) || 1;
          facing = (known.front.x * dx + known.front.z * dz) / length;
          distance = length;
        }
        objects.push({
          id: fid,
          share: Math.round(share * 10000) / 10000,
          bbox: [
            Math.round((entry.minX / width) * 1000) / 1000,
            Math.round((entry.minY / height) * 1000) / 1000,
            Math.round(((entry.maxX + 1) / width) * 1000) / 1000,
            Math.round(((entry.maxY + 1) / height) * 1000) / 1000,
          ],
          partial:
            entry.minX === 0 ||
            entry.minY === 0 ||
            entry.maxX === width - 1 ||
            entry.maxY === height - 1,
          facing: facing === null ? null : Math.round(facing * 1000) / 1000,
          distance: distance === null ? null : Math.round(distance * 100) / 100,
        });
      }
      for (const key of Object.keys(classes))
        classes[key] = Math.round(classes[key] * 10000) / 10000;
      results.push({ size: [width, height], classes, objects });
    }
  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(clearColor, clearAlpha);
    scene.background = background;
    renderer.shadowMap.autoUpdate = shadowAuto;
    saved.forEach(({ node, material, visible }) => {
      node.material = material;
      node.visible = visible;
    });
    created.forEach((material) => material.dispose());
    endShot(shot);
  }
  return results;
}

registerScene({
  enter,
  exit,
  relang,
  setSunStudy,
  sync: () => sync(),
  shot,
  shotHD,
  groundAt,
  capture: async () => {
    await waitForSceneAssets();
    drawScene();
    return captureWithLabels();
  },
  frameCapture,
  captureLabelReport: () => lastCaptureLabelReport,
  renderShot,
  measureViews,
  active: () => active,
  cameraMatrices: () => {
    camera.updateMatrixWorld();
    return {
      view: camera.matrixWorldInverse.toArray(),
      projection: camera.projectionMatrix.toArray(),
    };
  },
  animating: () => !!anim,
  editing: () => !!transformBefore,
  serviceModels: () =>
    (furnG?.children || [])
      .filter((group) => group.userData.serviceType)
      .map((group) => {
        const box = new THREE.Box3().setFromObject(group);
        let meshes = 0;
        group.traverse((node: SceneNode) => (meshes += node.isMesh ? 1 : 0));
        return {
          id: group.userData.fid,
          type: group.userData.serviceType,
          service: { ...group.userData.service },
          meshes,
          min: box.min.toArray(),
          max: box.max.toArray(),
        };
      }),
  syncSoon,
  setSplit,
  furnitureBuilds: () => furnitureBuilds,
  walkTo: (x: number, y: number, toward?: Point & { height?: number }) => {
    camera.position.set(wx(x), eye, wz(y));
    climb(1);
    if (toward)
      camera.lookAt(
        wx(toward.x),
        toward.height === undefined ? camera.position.y - 0.2 : M(toward.height),
        wz(toward.y),
      );
    return { y: camera.position.y, level: state.activeLevelId || null };
  },
  walker: () => ({ x: camera.position.x * 1000 + OX, y: camera.position.z * 1000 + OY }),
  walkDoors: () =>
    doors.map(({ id, leaves }) => ({
      id,
      leaves: leaves.map(({ open, cur }) => ({ open, amount: cur })),
    })),
  lights: () => [...allLights()].map(([id, lit]) => ({ id, lit })),
  standingHeight: () => standingOn(camera.position.x, camera.position.z).height,
  balustrades: () => {
    const found: unknown[] = [];
    archUp?.traverse((node) => node.userData.balustrade && found.push(node.userData.balustrade));
    return found;
  },
  levelGroups: () =>
    (levelsG?.children || []).map((group) => ({
      id: group.userData.levelId,
      y: group.position.y,
      meshes: (() => {
        let count = 0;
        group.traverse((node: SceneNode) => node.isMesh && count++);
        return count;
      })(),
    })),
  stairModels: () =>
    (furnG?.children || [])
      .filter((group) => group.userData.stair)
      .map((group) => {
        const box = new THREE.Box3().setFromObject(group),
          parts: Record<string, number> = {};
        group.traverse((node) => {
          if (node.userData.part) parts[node.userData.part] = (parts[node.userData.part] || 0) + 1;
        });
        return {
          id: group.userData.fid,
          type: group.userData.expandedType,
          stair: { ...group.userData.stair },
          parts,
          min: box.min.toArray(),
          max: box.max.toArray(),
        };
      }),
  viewFurniture: (
    id: string,
    distance = 0.6,
    lift = 0.12,
    direction: [number, number, number] | null = null,
  ) => {
    const group = furnG?.children.find((value) => value.userData.fid === id);
    if (!active || !group) return false;
    const center = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    const facing = new THREE.Vector3(...(direction || [0, 0, 1]))
      .normalize()
      .applyQuaternion(group.quaternion);
    anim = fly = null;
    orbit.minDistance = Math.min(orbit.minDistance, distance * 0.8);
    orbit.maxPolarAngle = facing.y < -0.2 ? Math.PI * 0.95 : Math.PI * 0.495;
    orbit.target.copy(center);
    camera.position
      .copy(center)
      .addScaledVector(facing, distance)
      .add(new THREE.Vector3(0, lift, 0));
    orbit.update();
    renderDirty = true;
    return true;
  },
  flyToRoom: (id) => active && !anim && flyToRoom(id),
  walking: () => active && opt.mode === 'walk',
});

export function createFurniturePreviewModel(item: LibraryItem, properties: FurniturePatch = {}) {
  if (!glassMat)
    glassMat = new THREE.MeshPhysicalMaterial({
      color: '#b9dce9',
      roughness: 0.08,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
  if (!frameMat)
    frameMat = new THREE.MeshStandardMaterial({
      color: '#595e63',
      metalness: 0.55,
      roughness: 0.4,
    });
  const f = {
    type: item[0],
    name: item[1],
    w: item[2],
    d: item[3],
    color: item[4],
    cx: 6000,
    cy: 5300,
    rot: 0,
    catalogItemId: item[5]?.id,
    ...item[5]?.defaults,
  } as Furniture;
  applyFurnitureProperties(f, properties);
  if (f.type === 'customglb') {
    const root = new THREE.Group();
    return root;
  }
  if (f.type.startsWith('window') || f.type.startsWith('door')) {
    const g = new THREE.Group(),
      w = Math.max(0.4, f.w / 1000),
      d = Math.max(0.06, f.d / 1000);
    const frame = new THREE.MeshStandardMaterial({
      color: f.type.startsWith('door') ? '#8c674d' : '#59616b',
      roughness: 0.6,
    });
    const pane = paneOf(f, w * 1000, placedLeafHeight);
    if (pane) {
      g.add(...glazedLeaf(w, M(placedLeafHeight), 0.04, pane, woodM(f.color || '#f3f1ec')));
      g.children.forEach((part) => (part.position.x -= w / 2));
    } else if (f.type.startsWith('door')) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0 + 2.08, d), frame);
      panel.position.y = 1.04;
      g.add(panel);
    } else {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, Math.min(d, 0.12)), glassMat);
      glass.position.y = 1.35;
      g.add(glass);
      for (const x of [-w / 2, w / 2]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.55, 0.08), frame);
        bar.position.set(x, 1.35, 0);
        g.add(bar);
      }
      for (const y of [0.58, 2.12]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.045, 0.08), frame);
        bar.position.y = y;
        g.add(bar);
      }
    }
    return g;
  }
  return buildFurniture(f);
}
