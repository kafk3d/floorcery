import type { Pair, Site } from '../types/project.ts';

export type CameraView = {
  position: Pair;
  yawDeg: number;
  pitchDeg: number;
  eyeMm: number;
  hfovDeg: number;
};
export type CaptureLabelReport = {
  labels: number;
  areaDropped: number;
  shrunk: number;
  skipped: number;
  overlaps: number;
  drawn?: number;
} | null;
export type RenderShotOptions = {
  view?: CameraView | null;
  preview: { width: number; height: number };
  reference: { width: number; height: number };
};
export type ObservedObject = {
  id: string;
  share: number;
  bbox: number[];
  partial: boolean;
  sampledHex: string;
};
export type RenderShotResult = {
  mode: 'current' | 'auto';
  preview: string;
  reference: string;
  masks: string;
  observed: ObservedObject[];
  visibleIds: string[];
  camera: {
    positionMm: number[];
    eyeMm: number;
    vfovDeg: number;
    hfovDeg: number;
    yawDeg: number;
    pitchDeg: number;
  };
};
export type MeasuredObject = {
  id: string;
  share: number;
  bbox: [number, number, number, number];
  partial: boolean;
  facing: number | null;
  distance: number | null;
};
export type MeasuredView = {
  size: number[];
  classes: Record<string, number>;
  objects: MeasuredObject[];
};
export type ServiceModelSummary = {
  id: string;
  type: string;
  service: Record<string, unknown>;
  meshes: number;
  min: number[];
  max: number[];
};
export type StairModelSummary = {
  id: string;
  type: string;
  stair: Record<string, unknown>;
  parts: Record<string, number>;
  min: number[];
  max: number[];
};
export type SceneController = {
  enter: (options?: { animate?: boolean; split?: boolean }) => Promise<void>;
  exit: (options?: { animate?: boolean }) => Promise<void>;
  relang: () => void;
  setSunStudy: (next?: {
    active: boolean;
    date: string;
    minutes: number;
    site: Site | null;
  }) => void;
  sync: () => void;
  shot: () => Promise<void>;
  shotHD: () => Promise<void>;
  groundAt: (x: number, y: number) => { x: number; y: number; s: number } | null;
  capture: () => Promise<string>;
  frameCapture: (options?: { roomId?: string | null }) => boolean;
  captureLabelReport: () => CaptureLabelReport;
  renderShot: (options: RenderShotOptions) => Promise<RenderShotResult>;
  measureViews: (views: CameraView[], options?: { aspect?: number }) => Promise<MeasuredView[]>;
  active: () => boolean;
  cameraMatrices: () => { view: number[]; projection: number[] };
  animating: () => boolean;
  editing: () => boolean;
  serviceModels: () => ServiceModelSummary[];
  syncSoon: () => void;
  setSplit: (on: boolean) => void;
  furnitureBuilds: () => number;
  walkTo: (
    x: number,
    y: number,
    toward?: { x: number; y: number; height?: number },
  ) => { y: number; level: string | null };
  walker: () => { x: number; y: number };
  walkDoors: () => { id?: string; leaves: { open: boolean; amount: number }[] }[];
  lights: () => { id: string; lit: boolean }[];
  standingHeight: () => number;
  balustrades: () => unknown[];
  levelGroups: () => { id: string; y: number; meshes: number }[];
  stairModels: () => StairModelSummary[];
  viewFurniture: (
    id: string,
    distance?: number,
    lift?: number,
    direction?: [number, number, number] | null,
  ) => boolean;
  flyToRoom: (id: string) => false | void;
  walking: () => boolean;
};

export let sceneController: SceneController | null = null;
export function registerScene(controller: SceneController): void {
  sceneController = controller;
}
let loading: Promise<unknown> | null | undefined;
export async function ensureScene(): Promise<SceneController | null> {
  if (sceneController) return sceneController;
  loading ||= import('../scenes/threeScene.ts').catch((error) => {
    loading = null;
    throw error;
  });
  await loading;
  return sceneController;
}
