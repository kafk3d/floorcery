import { deleteDocument, readDocument, writeDocument } from './projectStorage.js';

const indexKey = 'floorcery:plans:v1',
  currentKey = 'floorcery:current-plan:v1';
const documentKey = (id) => `plan:${id}`;
const clean = (name, fallback) =>
  String(name ?? '')
    .trim()
    .slice(0, 80) || fallback;

export function createPlanLibrary({
  storage = { read: readDocument, write: writeDocument, remove: deleteDocument },
  local = globalThis.localStorage,
  session = globalThis.sessionStorage,
  now = () => new Date().toISOString(),
  makeId = () => crypto.randomUUID(),
} = {}) {
  const read = (store, key, fallback) => {
    try {
      return JSON.parse(store?.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const write = (store, key, value) => {
    try {
      store?.setItem(key, JSON.stringify(value));
    } catch {}
  };
  const plans = () =>
    read(local, indexKey, []).filter((plan) => plan && typeof plan.id === 'string');
  const update = (change) => {
    const next = change(plans());
    write(local, indexKey, next);
    return next;
  };
  const find = (id) => plans().find((plan) => plan.id === id);
  return {
    list: () => plans().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    get: (id) => find(id) || null,
    current: () => {
      const id = read(session, currentKey, null) ?? read(local, currentKey, null);
      return find(id) ? id : null;
    },
    setCurrent: (id) => {
      write(session, currentKey, id);
      write(local, currentKey, id);
    },
    async create({ name, project, template = null, area = null }) {
      const stamp = now();
      const plan = {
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
      let saved = null;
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
      let renamed = null;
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
      return this.create({ name, project, template: plan.template, area: plan.area });
    },
    async remove(id) {
      if (!find(id)) return false;
      update((list) => list.filter((plan) => plan.id !== id));
      await storage.remove(documentKey(id));
      if (read(session, currentKey, null) === id) write(session, currentKey, null);
      if (read(local, currentKey, null) === id) write(local, currentKey, null);
      return true;
    },
  };
}
