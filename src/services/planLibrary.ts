import { deleteDocument, readDocument, writeDocument } from './projectStorage.ts';
import type { Project } from '../types/project.ts';

export type PlanEntry = {
  id: string;
  name: string;
  template: string | null;
  area: number | null;
  createdAt: string;
  updatedAt: string;
};
export type PlanStorage = {
  read: (key: string) => Promise<Project | null | undefined>;
  write: (key: string, value: Project) => Promise<unknown>;
  remove: (key: string) => Promise<unknown>;
};
type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;
export type PlanLibraryOptions = {
  storage?: PlanStorage;
  local?: KeyValueStore;
  session?: KeyValueStore;
  now?: () => string;
  makeId?: () => string;
};
export type PlanLibrary = {
  list: () => PlanEntry[];
  get: (id: string) => PlanEntry | null;
  current: () => string | null;
  setCurrent: (id: string | null) => void;
  create: (input: {
    name: string;
    project: Project;
    template?: string | null;
    area?: number | null;
  }) => Promise<PlanEntry>;
  save: (
    id: string,
    project: Project,
    options?: { area?: number | null },
  ) => Promise<PlanEntry | null>;
  load: (id: string) => Promise<Project | null>;
  rename: (id: string, name: string) => PlanEntry | null;
  duplicate: (id: string, name: string) => Promise<PlanEntry | null>;
  remove: (id: string) => Promise<boolean>;
};

const indexKey = 'floorcery:plans:v1',
  currentKey = 'floorcery:current-plan:v1';
const documentKey = (id: string): string => `plan:${id}`;
const clean = (name: string | null | undefined, fallback: string): string =>
  String(name ?? '')
    .trim()
    .slice(0, 80) || fallback;

export function createPlanLibrary({
  storage = { read: readDocument, write: writeDocument, remove: deleteDocument },
  local = globalThis.localStorage,
  session = globalThis.sessionStorage,
  now = () => new Date().toISOString(),
  makeId = () => crypto.randomUUID(),
}: PlanLibraryOptions = {}): PlanLibrary {
  const read = <T>(store: KeyValueStore | undefined, key: string, fallback: T): T => {
    try {
      return JSON.parse(store?.getItem(key) as string) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const write = (store: KeyValueStore | undefined, key: string, value: unknown): void => {
    try {
      store?.setItem(key, JSON.stringify(value));
    } catch {}
  };
  const plans = (): PlanEntry[] =>
    read<PlanEntry[]>(local, indexKey, []).filter((plan) => plan && typeof plan.id === 'string');
  const update = (change: (list: PlanEntry[]) => PlanEntry[]): PlanEntry[] => {
    const next = change(plans());
    write(local, indexKey, next);
    return next;
  };
  const find = (id: string | null | undefined): PlanEntry | undefined =>
    plans().find((plan) => plan.id === id);
  return {
    list: () => plans().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    get: (id) => find(id) || null,
    current: () => {
      const id =
        read<string | null>(session, currentKey, null) ??
        read<string | null>(local, currentKey, null);
      return find(id) ? id : null;
    },
    setCurrent: (id) => {
      write(session, currentKey, id);
      write(local, currentKey, id);
    },
    async create({ name, project, template = null, area = null }) {
      const stamp = now();
      const plan: PlanEntry = {
        id: makeId(),
        name: clean(name, 'Plan'),
        template,
        area,
        createdAt: stamp,
        updatedAt: stamp,
      };
      await storage.write(documentKey(plan.id), project);
      update((list) => [...list, plan]);
      return plan;
    },
    async save(id, project, { area } = {}) {
      if (!find(id)) return null;
      await storage.write(documentKey(id), project);
      let saved: PlanEntry | null = null;
      update((list) =>
        list.map((plan) =>
          plan.id === id
            ? (saved = { ...plan, updatedAt: now(), ...(area != null ? { area } : {}) })
            : plan,
        ),
      );
      return saved;
    },
    async load(id) {
      return find(id) ? ((await storage.read(documentKey(id))) ?? null) : null;
    },
    rename(id, name) {
      let renamed: PlanEntry | null = null;
      update((list) =>
        list.map((plan) =>
          plan.id === id
            ? (renamed = { ...plan, name: clean(name, plan.name), updatedAt: now() })
            : plan,
        ),
      );
      return renamed;
    },
    async duplicate(id, name) {
      const plan = find(id),
        project = plan && (await storage.read(documentKey(id)));
      if (!project) return null;
      return this.create({ name, project, template: plan!.template, area: plan!.area });
    },
    async remove(id) {
      if (!find(id)) return false;
      update((list) => list.filter((plan) => plan.id !== id));
      await storage.remove(documentKey(id));
      if (read<string | null>(session, currentKey, null) === id) write(session, currentKey, null);
      if (read<string | null>(local, currentKey, null) === id) write(local, currentKey, null);
      return true;
    },
  };
}
