import type { Furniture } from '../../types/project.ts';
import type { PropertyField, SelectField } from '../../types/fields.ts';
import type { Translate } from '../../types/editor.ts';

export type ServiceType =
  | 'socket'
  | 'switch'
  | 'dataoutlet'
  | 'sconce'
  | 'ceilinglight'
  | 'extractorfan'
  | 'waterpoint'
  | 'drain';
export type ServiceTrade = 'electrical' | 'ventilation' | 'plumbing';
export type ServiceMounting = {
  elev: number;
  h: number;
  trade: ServiceTrade;
  wall?: true;
  ceiling?: true;
};
export type ServiceStandard = 'eu' | 'uk' | 'us';
export type SocketLayout = 'horizontal' | 'vertical' | 'grid';
export type SwitchKind = 'oneWay' | 'twoWay' | 'dimmer';
export type OutletKind = 'data' | 'tv' | 'combo';
export type LightKind = 'surface' | 'downlight' | 'pendant';
export type DrainKind = 'floor' | 'wall';
export type WaterKind = 'cold' | 'hot';
export type MountKind = 'ceiling' | 'wall';
export type ServiceFinish = 'white' | 'black' | 'anthracite' | 'steel' | 'chrome' | 'brass';
export type ServiceFinishChoice = ServiceFinish | 'custom';
export type ServiceFinishStyle = {
  color: string;
  metalness: number;
  roughness: number;
  insert: string;
};
export type ServiceSize = { w: number; h: number };
export type ServiceCell = { x: number; y: number; width: number };
export type ServiceSpecInput = Partial<
  Pick<
    Furniture,
    | 'type'
    | 'w'
    | 'color'
    | 'finish'
    | 'standard'
    | 'socketLayout'
    | 'gangs'
    | 'usb'
    | 'switchKind'
    | 'outletKind'
    | 'lightKind'
    | 'drainKind'
    | 'water'
    | 'mount'
    | 'diameter'
  >
>;
export type ServiceItemInput = ServiceSpecInput &
  Partial<Pick<Furniture, 'id' | 'cx' | 'cy' | 'rot' | 'd' | 'elev' | 'h' | 'wallId'>>;
export type ServicePoint = ServiceItemInput & Pick<Furniture, 'type'>;
export type ServiceSpec = {
  type: string | undefined;
  finish: ServiceFinishChoice;
  standard: ServiceStandard;
  gangs: number;
  socketLayout: SocketLayout;
  usb: boolean;
  switchKind: SwitchKind;
  outletKind: OutletKind;
  lightKind: LightKind;
  drainKind: DrainKind;
  water: WaterKind;
  mount: MountKind;
  diameter: number;
};
export type ServiceGroupPart =
  | { key: string; name: string; params?: { count: number }; text?: undefined }
  | { key?: undefined; text: string; name: string; params?: undefined };
export type ServiceGroup = {
  key: string;
  labelKey: string | null;
  parts: ServiceGroupPart[];
  name: string;
};
export type ServicePatch = Partial<Omit<Furniture, 'id'>> & { mountingHeight?: number };
type EnglishProperty =
  | 'socketLayout'
  | 'standard'
  | 'switchKind'
  | 'outletKind'
  | 'lightKind'
  | 'mount'
  | 'water'
  | 'drainKind'
  | 'finish';

export const serviceMounting: Readonly<Record<ServiceType, ServiceMounting>> = Object.freeze({
  socket: { elev: 260, h: 80, trade: 'electrical', wall: true },
  switch: { elev: 1010, h: 80, trade: 'electrical', wall: true },
  dataoutlet: { elev: 260, h: 80, trade: 'electrical', wall: true },
  sconce: { elev: 1725, h: 150, trade: 'electrical', wall: true },
  ceilinglight: { elev: 2650, h: 150, trade: 'electrical', ceiling: true },
  extractorfan: { elev: 2700, h: 100, trade: 'ventilation', ceiling: true },
  waterpoint: { elev: 470, h: 60, trade: 'plumbing', wall: true },
  drain: { elev: 0, h: 20, trade: 'plumbing' },
});
export const serviceTypes = Object.freeze(Object.keys(serviceMounting));
export const isServicePoint = <T extends ServiceSpecInput>(
  item: T,
): item is T & { type: ServiceType } => Object.hasOwn(serviceMounting, item?.type as string);

export const serviceFinishes: Readonly<Record<ServiceFinish, ServiceFinishStyle>> = Object.freeze({
  white: { color: '#f3f2ee', metalness: 0, roughness: 0.34, insert: '#f3f2ee' },
  black: { color: '#1f2022', metalness: 0, roughness: 0.4, insert: '#2b2c30' },
  anthracite: { color: '#3c3f43', metalness: 0.15, roughness: 0.45, insert: '#2a2c2f' },
  steel: { color: '#c3c7ca', metalness: 0.7, roughness: 0.38, insert: '#2a2c2f' },
  chrome: { color: '#dde1e4', metalness: 0.8, roughness: 0.16, insert: '#2a2c2f' },
  brass: { color: '#c9a466', metalness: 0.7, roughness: 0.3, insert: '#2a2c2f' },
});
export const serviceOptions: Readonly<{
  finish: readonly ServiceFinishChoice[];
  standard: readonly ServiceStandard[];
  socketLayout: readonly SocketLayout[];
  switchKind: readonly SwitchKind[];
  outletKind: readonly OutletKind[];
  lightKind: readonly LightKind[];
  drainKind: readonly DrainKind[];
  water: readonly WaterKind[];
  mount: readonly MountKind[];
}> = Object.freeze({
  finish: [...Object.keys(serviceFinishes), 'custom'] as ServiceFinishChoice[],
  standard: ['eu', 'uk', 'us'],
  socketLayout: ['horizontal', 'vertical', 'grid'],
  switchKind: ['oneWay', 'twoWay', 'dimmer'],
  outletKind: ['data', 'tv', 'combo'],
  lightKind: ['surface', 'downlight', 'pendant'],
  drainKind: ['floor', 'wall'],
  water: ['cold', 'hot'],
  mount: ['ceiling', 'wall'],
});
export const serviceCentreHeights: Readonly<Omit<Record<ServiceType, number>, 'ceilinglight'>> =
  Object.freeze({
    socket: 300,
    switch: 1050,
    dataoutlet: 300,
    sconce: 1800,
    waterpoint: 500,
    drain: 500,
    extractorfan: 2100,
  });
const lightSizes: Record<LightKind, ServiceSize> = {
  surface: { w: 300, h: 90 },
  downlight: { w: 90, h: 12 },
  pendant: { w: 320, h: 800 },
};
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
const catalogColor = '#f4f3ef';
const pick = <T extends string>(value: string | undefined, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

export function serviceSpec(f: ServiceSpecInput): ServiceSpec {
  const type = f?.type;
  const plumbing = serviceMounting[type as ServiceType]?.trade === 'plumbing';
  const customColor =
    typeof f?.color === 'string' && f.color.toLowerCase() !== catalogColor && !plumbing;
  const finish = pick(
    f?.finish,
    serviceOptions.finish,
    customColor ? 'custom' : plumbing ? 'chrome' : 'white',
  );
  const standard = pick(f?.standard, serviceOptions.standard, 'eu');
  const pitch = standard === 'eu' ? 71 : standard === 'uk' ? 60 : 46;
  const base = standard === 'eu' ? 80 : standard === 'uk' ? 86 : 70;
  const socketLayout = pick(f?.socketLayout, serviceOptions.socketLayout, 'horizontal');
  const gangs = Number.isInteger(f?.gangs)
    ? clamp(f.gangs as number, 1, type === 'socket' ? 4 : 3)
    : type === 'socket'
      ? clamp(Math.round(((Number(f?.w) || base) - base) / pitch) + 1, 1, 3)
      : 1;
  return {
    type,
    finish,
    standard,
    gangs,
    socketLayout,
    usb: f?.usb === true,
    switchKind: pick(f?.switchKind, serviceOptions.switchKind, 'oneWay'),
    outletKind: pick(f?.outletKind, serviceOptions.outletKind, 'combo'),
    lightKind: pick(f?.lightKind, serviceOptions.lightKind, 'surface'),
    drainKind: pick(f?.drainKind, serviceOptions.drainKind, 'floor'),
    water: pick(f?.water, serviceOptions.water, 'cold'),
    mount: pick(f?.mount, serviceOptions.mount, 'ceiling'),
    diameter: Number.isInteger(f?.diameter) ? clamp(f.diameter as number, 20, 200) : 50,
  };
}
export function serviceFinish(f: ServiceSpecInput): ServiceFinishStyle {
  const spec = serviceSpec(f);
  if (spec.finish !== 'custom') return serviceFinishes[spec.finish];
  return {
    color: /^#[0-9a-f]{6}$/i.test(f?.color || '') ? (f.color as string) : catalogColor,
    metalness: 0,
    roughness: 0.38,
    insert: '#2a2c2f',
  };
}
export function isCeilingMounted(f: ServiceSpecInput): boolean {
  if (f?.type === 'ceilinglight') return true;
  if (f?.type === 'extractorfan') return serviceSpec(f).mount !== 'wall';
  return false;
}
export function isWallMounted(f: ServiceSpecInput): boolean {
  if (!isServicePoint(f)) return false;
  if (f.type === 'drain') return serviceSpec(f).drainKind === 'wall';
  if (f.type === 'extractorfan') return serviceSpec(f).mount === 'wall';
  return f.type !== 'ceilinglight';
}
function socketGrid(gangs: number, layout: SocketLayout): { columns: number; rows: number } {
  const columns = layout === 'vertical' ? 1 : layout === 'grid' ? Math.min(gangs, 2) : gangs;
  return { columns, rows: Math.ceil(gangs / columns) };
}
export function socketCells(
  spec: Pick<ServiceSpec, 'gangs' | 'socketLayout' | 'standard'>,
  width: number,
  height: number,
): ServiceCell[] {
  const { columns, rows } = socketGrid(spec.gangs, spec.socketLayout);
  const xPitch = Math.min(width / columns, spec.standard === 'eu' ? 0.071 : Infinity);
  const yPitch = Math.min(height / rows, { eu: 0.071, uk: 0.06, us: 0.114 }[spec.standard]);
  return Array.from({ length: spec.gangs }, (_, index) => ({
    x: ((index % columns) - (columns - 1) / 2) * xPitch,
    y: ((rows - 1) / 2 - Math.floor(index / columns)) * yPitch,
    width: xPitch,
  }));
}
export function servicePlateSize(
  type: string,
  standard: ServiceStandard,
  gangs: number,
  layout: SocketLayout = 'horizontal',
): ServiceSize | null {
  if (type === 'socket') {
    const { columns, rows } = socketGrid(gangs, layout);
    if (standard === 'us') return { w: 70 + 46 * (columns - 1), h: 114 * rows };
    if (standard === 'uk') return { w: 86 + 60 * (columns - 1), h: 86 + 60 * (rows - 1) };
    return { w: 80 + 71 * (columns - 1), h: 80 + 71 * (rows - 1) };
  }
  if (type === 'switch') {
    if (standard === 'us') return { w: 70 + 46 * (gangs - 1), h: 114 };
    return standard === 'uk' ? { w: 86, h: 86 } : { w: 80, h: 80 };
  }
  return null;
}
export function centreHeight(f: ServiceItemInput): number {
  return Math.round(
    (Number(f.elev) || 0) + (Number(f.h) || serviceMounting[f.type as ServiceType]?.h || 0) / 2,
  );
}
export function mountServicePoint<T extends ServicePoint>(item: T, ceilingHeight: number): T {
  if (!isCeilingMounted(item) || !Number.isFinite(ceilingHeight)) return item;
  item.elev = Math.max(
    0,
    Math.round(ceilingHeight - (Number(item.h) || serviceMounting[item.type as ServiceType].h)),
  );
  return item;
}
const dotted = (value: string): string =>
  value.replace(/[A-Z]/g, (letter) => '.' + letter.toLowerCase());
const select = (key: string, value: string, options: readonly string[]): SelectField => ({
  key,
  type: 'select',
  value,
  options: options.map((option) => ({
    value: option,
    label: `ui.service.${dotted(key)}.${dotted(option)}`,
  })),
  label: `ui.property.${dotted(key)}`,
});
export function servicePropertyFields(f: ServiceSpecInput): PropertyField[] {
  if (!isServicePoint(f)) return [];
  const spec = serviceSpec(f),
    fields: PropertyField[] = [];
  if (f.type === 'socket' || f.type === 'switch')
    fields.push(select('standard', spec.standard, serviceOptions.standard), {
      key: 'gangs',
      type: 'number',
      min: 1,
      max: f.type === 'socket' ? 4 : 3,
      step: 1,
      value: spec.gangs,
      label: 'ui.property.gangs',
    });
  if (f.type === 'socket')
    fields.push(select('socketLayout', spec.socketLayout, serviceOptions.socketLayout), {
      key: 'usb',
      type: 'boolean',
      value: spec.usb,
      label: 'ui.property.usb',
    });
  if (f.type === 'switch')
    fields.push(select('switchKind', spec.switchKind, serviceOptions.switchKind));
  if (f.type === 'dataoutlet')
    fields.push(select('outletKind', spec.outletKind, serviceOptions.outletKind));
  if (f.type === 'ceilinglight')
    fields.push(select('lightKind', spec.lightKind, serviceOptions.lightKind));
  if (f.type === 'extractorfan') fields.push(select('mount', spec.mount, serviceOptions.mount));
  if (f.type === 'waterpoint') fields.push(select('water', spec.water, serviceOptions.water));
  if (f.type === 'drain')
    fields.push(select('drainKind', spec.drainKind, serviceOptions.drainKind), {
      key: 'diameter',
      type: 'number',
      min: 20,
      max: 200,
      step: 5,
      value: spec.diameter,
      label: 'ui.property.diameter',
      hidden: spec.drainKind !== 'wall',
    });
  fields.push(select('finish', spec.finish, serviceOptions.finish));
  if (isWallMounted(f))
    fields.push({
      key: 'mountingHeight',
      type: 'number',
      min: 0,
      max: 6000,
      step: 10,
      value: centreHeight(f),
      label: 'ui.property.mounting.height',
    });
  return fields;
}
export function applyServiceProperties(
  f: Furniture,
  patch: ServicePatch,
  { ceilingHeight = 2800 }: { ceilingHeight?: number } = {},
): Furniture {
  const { mountingHeight, ...rest } = patch;
  const before = serviceSpec(f),
    centre = centreHeight(f),
    top = (Number(f.elev) || 0) + (Number(f.h) || 0),
    wallBefore = isWallMounted(f);
  Object.assign(f, rest);
  const spec = serviceSpec(f);
  const resized = !('w' in patch) && !('h' in patch);
  if (
    resized &&
    (f.type === 'socket' || f.type === 'switch') &&
    (before.standard !== spec.standard ||
      before.gangs !== spec.gangs ||
      before.socketLayout !== spec.socketLayout)
  ) {
    if (f.type === 'socket' && !Number.isInteger(f.gangs)) f.gangs = spec.gangs;
    const size = servicePlateSize(f.type, spec.standard, spec.gangs, spec.socketLayout)!;
    f.w = size.w;
    f.h = size.h;
    if (!('elev' in patch)) f.elev = Math.max(0, Math.floor(centre - size.h / 2));
  }
  if (resized && f.type === 'ceilinglight' && before.lightKind !== spec.lightKind) {
    const size = lightSizes[spec.lightKind];
    f.w = f.d = size.w;
    f.h = size.h;
    if (!('elev' in patch)) f.elev = Math.max(0, Math.round(top - size.h));
  }
  if (f.type === 'drain' && before.drainKind !== spec.drainKind && resized) {
    if (spec.drainKind === 'wall') {
      f.w = f.h = spec.diameter + 40;
      f.d = 60;
      if (!('elev' in patch)) f.elev = Math.round(serviceCentreHeights.drain - f.h / 2);
    } else {
      f.w = f.d = 110;
      f.h = serviceMounting.drain.h;
      if (!('elev' in patch)) f.elev = 0;
      delete f.wallId;
    }
  }
  if (f.type === 'drain' && spec.drainKind === 'wall' && 'diameter' in patch && resized) {
    const centreNow = centreHeight(f);
    f.w = f.h = spec.diameter + 40;
    if (!('elev' in patch)) f.elev = Math.max(0, Math.round(centreNow - f.h / 2));
  }
  if (f.type === 'extractorfan' && before.mount !== spec.mount) {
    if (resized) [f.h, f.d] = spec.mount === 'wall' ? [f.d, 40] : [f.d * 2.5, f.h as number];
    if (spec.mount !== 'wall') delete f.wallId;
    if (!('elev' in patch))
      if (spec.mount === 'wall')
        f.elev = Math.round(serviceCentreHeights.extractorfan - (Number(f.h) || 0) / 2);
      else mountServicePoint(f, ceilingHeight);
  }
  if (Number.isFinite(mountingHeight) && isWallMounted(f))
    f.elev = Math.max(0, Math.floor((mountingHeight as number) - (Number(f.h) || 0) / 2));
  if (wallBefore && !isWallMounted(f)) delete f.wallId;
  return f;
}
const typeLabels: Readonly<Partial<Record<ServiceType, readonly [string, string]>>> = {
  socket: ['ui.catalog.services.socket', 'Socket'],
  switch: ['ui.catalog.services.switch', 'Light switch'],
  dataoutlet: ['ui.catalog.services.data.outlet', 'Data and TV outlet'],
  sconce: ['ui.catalog.services.wall.light', 'Wall light'],
  ceilinglight: ['ui.catalog.services.ceiling.light', 'Ceiling light point'],
  extractorfan: ['ui.catalog.services.extractor.fan', 'Extractor fan'],
  waterpoint: ['ui.catalog.services.water.point', 'Water supply point'],
  drain: ['ui.catalog.services.drain', 'Drain point'],
};
const english: Readonly<Record<EnglishProperty, Readonly<Record<string, string>>>> = {
  socketLayout: { vertical: 'vertical', grid: 'grid' },
  standard: { uk: 'UK BS 1363', us: 'US NEMA 5-15' },
  switchKind: { twoWay: 'two-way', dimmer: 'dimmer' },
  outletKind: { data: 'data (RJ45)', tv: 'TV (coax)' },
  lightKind: { downlight: 'recessed downlight', pendant: 'pendant' },
  mount: { wall: 'wall-mounted' },
  water: { hot: 'hot water' },
  drainKind: { wall: 'wall waste' },
  finish: {
    white: 'white',
    black: 'black',
    anthracite: 'anthracite',
    steel: 'brushed steel',
    chrome: 'chrome',
    brass: 'brass',
    custom: 'custom colour',
  },
};
export function serviceGroup(f: ServicePoint): ServiceGroup {
  const spec = serviceSpec(f),
    tokens: string[] = [],
    parts: ServiceGroupPart[] = [];
  const part = (token: string, key: string, name: string, params?: { count: number }): void => {
    tokens.push(token);
    parts.push({ key, name, ...(params ? { params } : {}) });
  };
  const option = (property: EnglishProperty, value: string): void =>
    part(value, `ui.service.${dotted(property)}.${dotted(value)}`, english[property][value]);
  if ((f.type === 'socket' || f.type === 'switch') && spec.gangs > 1)
    part(`${spec.gangs}-gang`, 'ui.service.gangs', `${spec.gangs}-gang`, { count: spec.gangs });
  if ((f.type === 'socket' || f.type === 'switch') && spec.standard !== 'eu')
    option('standard', spec.standard);
  if (f.type === 'socket' && spec.gangs > 1 && spec.socketLayout !== 'horizontal')
    option('socketLayout', spec.socketLayout);
  if (f.type === 'socket' && spec.usb) part('usb', 'ui.service.usb', 'with USB');
  if (f.type === 'switch' && spec.switchKind !== 'oneWay') option('switchKind', spec.switchKind);
  if (f.type === 'dataoutlet' && spec.outletKind !== 'combo') option('outletKind', spec.outletKind);
  if (f.type === 'ceilinglight' && spec.lightKind !== 'surface')
    option('lightKind', spec.lightKind);
  if (f.type === 'extractorfan' && spec.mount === 'wall') option('mount', 'wall');
  if (f.type === 'waterpoint' && spec.water === 'hot') option('water', 'hot');
  if (f.type === 'drain' && spec.drainKind === 'wall') {
    option('drainKind', 'wall');
    tokens.push(`d${spec.diameter}`);
    parts.push({ text: `Ø${spec.diameter}`, name: `Ø${spec.diameter}` });
  }
  const plumbing = serviceMounting[f.type as ServiceType]?.trade === 'plumbing';
  if (spec.finish !== (plumbing ? 'chrome' : 'white')) option('finish', spec.finish);
  const [labelKey, name] = typeLabels[f.type as ServiceType] || [null, f.type];
  return {
    key: [`services:${f.type}`, ...tokens].join(':'),
    labelKey,
    parts,
    name: [name, ...parts.map((value) => value.name)].join(' · '),
  };
}
export function serviceGroupLabel(group: ServiceGroup, translate: Translate): string {
  return [
    group.labelKey ? translate(group.labelKey) : group.name,
    ...group.parts.map((value) => (value.key ? translate(value.key, value.params) : value.text)),
  ].join(' · ');
}
