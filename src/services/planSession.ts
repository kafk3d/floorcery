import { reactive } from 'vue';
import { createPlanLibrary } from './planLibrary.ts';
import type { PlanEntry, PlanLibrary } from './planLibrary.ts';
import { getEditorHost } from './editorHost.ts';
import { t } from '../i18n/index.ts';
import { levelProjects } from '../architecture/core/levels.ts';
import type { Project, Room } from '../types/project.ts';

type EditorHost = {
  getProject: () => Project;
  openProject: (project: Project) => void;
};
type PlanState = {
  enabled: boolean;
  ready: boolean;
  currentId: string | null;
  externalId: string | null;
  plans: PlanEntry[];
  busy: boolean;
  error: string | null;
};

const ownerKey = 'floorcery:legacy-plan:v1';

export const planState: PlanState = reactive<PlanState>({
  enabled: false,
  ready: false,
  currentId: null,
  externalId: null,
  plans: [],
  busy: false,
  error: null,
});
let library: PlanLibrary,
  host: EditorHost,
  timer: ReturnType<typeof setTimeout> | undefined,
  writing: Promise<boolean> = Promise.resolve(true);

export function projectArea(project: Project | null | undefined): number {
  if (!project) return 0;
  return levelProjects(project)
    .flatMap((floor) => floor.project.architecture?.rooms || [])
    .filter(
      (room) =>
        (room as Room & { counted?: boolean }).counted !== false &&
        Array.isArray(room.poly) &&
        room.poly.length > 2,
    )
    .reduce((sum, room) => {
      const twice = room.poly.reduce((acc, point, index) => {
        const next = room.poly[(index + 1) % room.poly.length];
        return acc + point[0] * next[1] - next[0] * point[1];
      }, 0);
      return sum + Math.abs(twice) / 2 / 1e6;
    }, 0);
}
function owner(id?: string | null): string | null | undefined {
  try {
    if (id === undefined) return JSON.parse(localStorage.getItem(ownerKey) as string);
    localStorage.setItem(ownerKey, JSON.stringify(id));
  } catch {
    return null;
  }
}
function notify(key: string): void {
  window.dispatchEvent(new CustomEvent('floorplan:toast', { detail: t(key) }));
}
function refresh(): void {
  planState.plans = library.list();
}
function edited(): void {
  if (!planState.ready) return;
  owner(planState.currentId);
  clearTimeout(timer);
  timer = setTimeout(flushPlan, 700);
}
function changed(event: StorageEvent): void {
  if (event.key === 'floorcery:plans:v1') refresh();
}
export function flushPlan(): Promise<boolean> {
  clearTimeout(timer);
  if (!planState.ready || !planState.currentId) return writing;
  const id = planState.currentId,
    project = host.getProject();
  writing = writing
    .catch(() => true)
    .then(() => library.save(id, project, { area: projectArea(project) }))
    .then(() => {
      refresh();
      return true;
    })
    .catch((error: unknown) => {
      console.error('Plan save failed', error);
      return false;
    });
  return writing;
}
function select(id: string, project: Project): void {
  host.openProject(project);
  planState.currentId = id;
  library.setCurrent(id);
  owner(id);
  refresh();
}
async function boot(): Promise<string> {
  let id = library.current();
  if (!id) {
    const project = host.getProject();
    const plan = await library.create({
      name: t(`ui.layout.name.${project.layoutType}`),
      project,
      template: `layout:${project.layoutType}`,
      area: projectArea(project),
    });
    library.setCurrent(plan.id);
    owner(plan.id);
    return plan.id;
  }
  const holder = owner();
  if (holder === id) return id;
  if (holder && library.get(holder)) await library.save(holder, host.getProject());
  const project = await library.load(id);
  if (project) select(id, project);
  else owner(id);
  return id;
}
export async function startPlans(options: { library?: PlanLibrary } = {}): Promise<void> {
  if (planState.enabled) return;
  planState.enabled = true;
  library = options.library || createPlanLibrary();
  host = (await getEditorHost()) as EditorHost;
  window.addEventListener('floorplan:project-saved', edited);
  window.addEventListener('pagehide', flushPlan);
  window.addEventListener('storage', changed);
  try {
    planState.currentId = await boot();
    planState.ready = true;
    planState.error = null;
  } catch (error) {
    console.error('Plan library unavailable', error);
    planState.error = 'storage';
  }
  refresh();
}
async function run<T>(task: () => Promise<T>): Promise<T> {
  if (!planState.ready) throw Error('Plans are unavailable in this browser');
  if (planState.busy) throw Error('Another plan change is in progress');
  planState.busy = true;
  try {
    return await task();
  } finally {
    planState.busy = false;
  }
}
async function leave(): Promise<void> {
  if (await flushPlan()) return;
  notify('ui.plans.save.failed');
  throw Error('The open plan could not be saved');
}
export function listPlans(): { currentId: string | null; plans: PlanEntry[] } {
  return { currentId: planState.currentId, plans: planState.ready ? library.list() : [] };
}
export function openPlan(id: string): Promise<PlanEntry | null> {
  return run(async () => {
    if (id === planState.currentId) return currentPlan();
    if (!library.get(id)) throw Error(`Unknown plan: ${id}`);
    await leave();
    const project = await library.load(id);
    if (!project) throw Error(`Plan ${id} has no saved project`);
    select(id, project);
    return currentPlan();
  });
}
export function createPlan({
  name,
  project,
  template = null,
  open = true,
}: {
  name: string;
  project: Project;
  template?: string | null;
  open?: boolean;
}): Promise<PlanEntry> {
  return run(async () => {
    if (open) await leave();
    const plan = await library.create({ name, project, template, area: projectArea(project) });
    if (open) select(plan.id, project);
    else refresh();
    return plan;
  });
}
export function renamePlan(id: string, name: string): PlanEntry | null {
  if (!planState.ready || !library.get(id)) throw Error(`Unknown plan: ${id}`);
  const plan = library.rename(id, name);
  refresh();
  return plan;
}
export function duplicatePlan(id: string, name: string): Promise<PlanEntry | null> {
  return run(async () => {
    if (!library.get(id)) throw Error(`Unknown plan: ${id}`);
    if (id === planState.currentId) await leave();
    const plan = await library.duplicate(id, name);
    refresh();
    return plan;
  });
}
export function deletePlan(id: string, fallback: () => Project): Promise<boolean> {
  return run(async () => {
    if (!library.get(id)) throw Error(`Unknown plan: ${id}`);
    const current = id === planState.currentId;
    if (current) {
      clearTimeout(timer);
      await writing;
      const next = library.list().find((plan) => plan.id !== id);
      const project = next && (await library.load(next.id));
      if (next && project) select(next.id, project);
      else {
        const empty = fallback();
        const plan = await library.create({
          name: t('ui.layout.name.empty'),
          project: empty,
          template: 'layout:empty',
          area: projectArea(empty),
        });
        select(plan.id, empty);
      }
    }
    await library.remove(id);
    refresh();
    return true;
  });
}
export function currentPlan(): PlanEntry | null {
  return planState.plans.find((plan) => plan.id === planState.currentId) || null;
}
