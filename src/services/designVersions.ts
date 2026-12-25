import { plainSnapshot } from './designStudio.ts';
import type { Project } from '../types/project.ts';

export type DesignVersionMeta = { id: string; name: string; createdAt: string };
export type DesignVersion = DesignVersionMeta & { project: Project };

const KEY = 'floorplan:design-versions-v3';
export function createDesignVersions(
  storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage,
): {
  list: () => DesignVersionMeta[];
  get: (id: string) => Project | null;
  save: (name: string, project: Project) => DesignVersionMeta;
  remove: (id: string) => DesignVersion[];
} {
  const read = (): DesignVersion[] => {
    try {
      const data = JSON.parse(storage?.getItem(KEY) || '[]');
      return Array.isArray(data) ? data.filter((v) => v?.id && v?.project).slice(-30) : [];
    } catch {
      return [];
    }
  };
  const write = (list: DesignVersion[]): DesignVersion[] => {
    if (!storage) throw Error('Browser storage is unavailable');
    storage.setItem(KEY, JSON.stringify(list));
    return list;
  };
  return {
    list: () => read().map(({ project, ...meta }) => meta),
    get: (id: string): Project | null => {
      const x = read().find((v) => v.id === id);
      return x ? plainSnapshot(x.project) : null;
    },
    save: (name: string, project: Project): DesignVersionMeta => {
      const items = read();
      const record = {
        id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: String(name || 'Untitled design').slice(0, 80),
        createdAt: new Date().toISOString(),
        project: plainSnapshot(project),
      };
      write([...items.slice(-29), record]);
      return { id: record.id, name: record.name, createdAt: record.createdAt };
    },
    remove: (id: string): DesignVersion[] => write(read().filter((v) => v.id !== id)),
  };
}
