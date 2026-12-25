import type { Project } from '../types/project.ts';
import type { ProjectListener } from '../types/editor.ts';

export type ProjectStore = {
  getState: () => Project;
  readonly revision: number;
  replace: (next: Project) => Project;
  update: (mutator: (draft: Project) => void) => Project;
  batch: <R>(fn: (project: Project) => R) => R;
  subscribe: (listener: ProjectListener) => () => boolean;
};

export function createProjectStore(initialState: Project): ProjectStore {
  if (!initialState || typeof initialState !== 'object' || !Array.isArray(initialState.furniture))
    throw new TypeError('Invalid project');
  let raw: Project = initialState;
  const listeners = new Set<ProjectListener>();
  const proxies = new WeakMap<object, object>();
  let revision = 0,
    depth = 0,
    pending = false;
  const notify = (previous: Project, reason: string): void => {
    revision++;
    if (depth) {
      pending = true;
      return;
    }
    for (const cb of [...listeners]) cb(root, previous, { revision, reason });
  };
  const proxy = <T extends object>(object: T): T => {
    if (!object || typeof object !== 'object') return object;
    if (proxies.has(object)) return proxies.get(object) as T;
    const wrapped = new Proxy(object, {
      get(target, key, receiver) {
        return proxy(Reflect.get(target, key, receiver) as object);
      },
      set(target, key, value, receiver) {
        const old = (target as Record<PropertyKey, unknown>)[key];
        const changed = !Object.is(old, value);
        const ok = Reflect.set(target, key, value, receiver);
        if (ok && changed) notify(root, 'mutation');
        return ok;
      },
      deleteProperty(target, key) {
        const present = Object.hasOwn(target, key);
        const ok = Reflect.deleteProperty(target, key);
        if (present && ok) notify(root, 'mutation');
        return ok;
      },
    });
    proxies.set(object, wrapped);
    return wrapped;
  };
  let root: Project = proxy(raw);
  const valid = (value: Project): boolean =>
    value && typeof value === 'object' && Array.isArray(value.furniture);
  function batch<R>(fn: (project: Project) => R): R {
    depth++;
    try {
      return fn(root);
    } finally {
      depth--;
      if (!depth && pending) {
        pending = false;
        for (const cb of [...listeners]) cb(root, root, { revision, reason: 'batch' });
      }
    }
  }
  return {
    getState: () => root,
    get revision() {
      return revision;
    },
    replace(next: Project): Project {
      if (!valid(next)) throw new TypeError('Invalid project');
      if (Object.is(root, next)) return root;
      const previous = root;
      raw = structuredClone(next);
      root = proxy(raw);
      notify(previous, 'replace');
      return root;
    },
    update(mutator: (draft: Project) => void): Project {
      if (typeof mutator !== 'function') throw new TypeError('Mutator required');
      const next = structuredClone(raw);
      mutator(next);
      return this.replace(next);
    },
    batch,
    subscribe(listener: ProjectListener): () => boolean {
      if (typeof listener !== 'function') throw new TypeError('Listener required');
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
