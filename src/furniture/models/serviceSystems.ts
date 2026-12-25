import { z } from 'zod';
import { allFurniture } from '../../architecture/core/levels.ts';
import type { Furniture, Project, ServiceSystem } from '../../types/project.ts';

export const systemKinds = Object.freeze([
  'circuit',
  'water',
  'drainage',
  'heating',
  'data',
  'ventilation',
] as const);
export type SystemKind = (typeof systemKinds)[number];
export const systemConnections: Readonly<Record<string, readonly SystemKind[]>> = Object.freeze({
  socket: ['circuit'],
  switch: ['circuit'],
  sconce: ['circuit'],
  ceilinglight: ['circuit'],
  extractorfan: ['circuit', 'ventilation'],
  dataoutlet: ['data'],
  waterpoint: ['water'],
  drain: ['drainage'],
  radiator: ['heating'],
  waterheater: ['water', 'circuit'],
  aircon: ['circuit'],
  acwall: ['circuit'],
});
export const systemPrefixes = Object.freeze({
  circuit: 'C',
  water: 'W',
  drainage: 'D',
  heating: 'Z',
  data: 'P',
  ventilation: 'V',
});
export const systemIcons = Object.freeze({
  circuit: 'zap',
  water: 'droplet',
  drainage: 'waves',
  heating: 'flame',
  data: 'network',
  ventilation: 'wind',
});
export const systemKindsFor = (item: Partial<Pick<Furniture, 'type'>>): readonly SystemKind[] =>
  systemConnections[item?.type as string] || [];
export const isConnectable = (item: Partial<Pick<Furniture, 'type'>>): boolean =>
  systemKindsFor(item).length > 0;
export const canConnect = (
  item: Partial<Pick<Furniture, 'type'>>,
  system: Pick<ServiceSystem, 'kind'> | null | undefined,
): boolean => systemKindsFor(item).includes(system?.kind as SystemKind);
export const systemIdPattern = /^[a-zA-Z0-9:_-]{1,120}$/;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^<>`\\]*$/, 'Text cannot contain markup characters.');
export const systemFields = {
  name: text(80).min(1).describe('What the system serves, for example "Kitchen sockets".'),
  label: text(24)
    .optional()
    .describe(
      'Short reference written on the board or valve: breaker or fuse number (C12), manifold port (W3), zone (Z1) or patch-panel port (P14).',
    ),
  location: text(160)
    .optional()
    .describe('Where it starts, for example "Consumer unit in hallway cupboard".'),
  notes: text(1000).optional(),
  rating: z
    .number()
    .int()
    .min(1)
    .max(125)
    .optional()
    .describe('Circuits only: breaker or fuse rating in amperes, for example 16.'),
  protection: text(40)
    .optional()
    .describe('Circuits only: the RCD or RCBO protecting it, for example "RCD 1" or "RCBO 30 mA".'),
};
const circuitOnly = (
  value: { kind: string; rating?: number; protection?: string },
  context: z.RefinementCtx,
): void => {
  if (value.kind === 'circuit') return;
  for (const key of ['rating', 'protection'] as const)
    if (value[key] !== undefined)
      context.addIssue({
        code: 'custom',
        path: [key],
        message: `${key} applies to circuits only.`,
      });
};
export const systemSchema = z
  .object({
    id: z.string().regex(systemIdPattern),
    kind: z.enum(systemKinds),
    ...systemFields,
  })
  .passthrough()
  .superRefine(circuitOnly);
export const systemsSchema = z.array(systemSchema).max(500);

export function checkSystems(project: Project): void {
  const systems = project.systems || [];
  const byId = new Map<string, ServiceSystem>();
  for (const system of systems) {
    if (byId.has(system.id)) throw new Error(`System IDs must be unique: ${system.id}`);
    byId.set(system.id, system);
  }
  for (const item of allFurniture(project) as Furniture[]) {
    if (item.system === undefined) continue;
    const system = byId.get(item.system);
    if (!system)
      throw new Error(`Object ${item.id} is connected to unknown system ${item.system}.`);
    if (!canConnect(item, system))
      throw new Error(
        `Object ${item.id} (${item.type}) cannot connect to a ${system.kind} system. ${connectHint(item)}`,
      );
  }
}
export function connectHint(item: Partial<Pick<Furniture, 'type'>>): string {
  const kinds = systemKindsFor(item);
  return kinds.length
    ? `A ${item.type} connects to: ${kinds.join(', ')}.`
    : `A ${item.type} has no service connections.`;
}
export function sanitizeSystems<T extends Partial<Project>>(project: T): T {
  if (project.systems !== undefined) {
    const parsed = Array.isArray(project.systems)
      ? project.systems.filter((system) => systemSchema.safeParse(system).success)
      : [];
    const seen = new Set<string>();
    project.systems = parsed.filter((system) => !seen.has(system.id) && seen.add(system.id));
    if (!project.systems.length) delete project.systems;
  }
  const byId = new Map((project.systems || []).map((system) => [system.id, system] as const));
  for (const item of allFurniture(project as Project) as Furniture[])
    if ('system' in item && !canConnect(item, byId.get(item.system as string))) delete item.system;
  return project;
}
export function nextSystemLabel(systems: readonly ServiceSystem[] = [], kind: SystemKind): string {
  const prefix = systemPrefixes[kind] || 'S';
  const used = new Set(
    systems
      .filter((system) => system.kind === kind)
      .map((system) => String(system.label || '').toUpperCase()),
  );
  let index = 1;
  while (used.has(`${prefix}${index}`)) index++;
  return `${prefix}${index}`;
}
export function systemTag(
  system: Pick<ServiceSystem, 'label' | 'name'> | null | undefined,
): string {
  if (!system) return '';
  const value = system.label || system.name || '';
  return value.length > 12 ? `${value.slice(0, 11)}…` : value;
}
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function compareSystems(a: ServiceSystem, b: ServiceSystem): number {
  return (
    systemKinds.indexOf(a.kind) - systemKinds.indexOf(b.kind) ||
    natural.compare(a.label || '￿', b.label || '￿') ||
    natural.compare(a.name, b.name)
  );
}
export function systemNote(
  system: Pick<ServiceSystem, 'location' | 'rating' | 'protection'>,
): string {
  return [
    system.location,
    Number.isFinite(system.rating) && `${system.rating}\u00a0A`,
    system.protection,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function systemTitle(system: Pick<ServiceSystem, 'label' | 'name'>): string {
  return [system.label, system.name].filter(Boolean).join(' · ');
}
export function connectedPoints(project: Project, systemId: string): Furniture[] {
  return (allFurniture(project) as Furniture[]).filter((item) => item.system === systemId);
}
