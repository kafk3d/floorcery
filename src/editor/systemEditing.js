import {
  canConnect,
  compareSystems,
  isConnectable,
  nextSystemLabel,
  systemKindsFor,
  systemNote,
  systemTag,
  systemTitle,
} from '../furniture/models/serviceSystems.js';
import { serviceSystemTag } from '../furniture/models/servicesSymbols.js';
import { attachedToWall, carryWithWall } from '../furniture/models/serviceWalls.js';
import { projectWalls } from './projectGeometry.js';
import { serviceWalls } from './serviceEditing.js';

const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const clean = (value, max) =>
  String(value ?? '')
    .replace(/[<>`\\]/g, '')
    .trim()
    .slice(0, max);
let draft = null;

export function systemFieldMarkup(project, f, translate) {
  if (!isConnectable(f)) return '';
  const kinds = systemKindsFor(f);
  const systems = (project.systems || [])
    .filter((system) => canConnect(f, system))
    .sort(compareSystems);
  const current = systems.find((system) => system.id === f.system);
  const options = [
    `<option value="">${escape(translate('ui.systems.unconnected'))}</option>`,
    ...systems.map(
      (system) =>
        `<option value="${escape(system.id)}" ${system.id === f.system ? 'selected' : ''}>${escape(systemTitle(system))}</option>`,
    ),
    ...kinds.map(
      (kind) =>
        `<option value="new:${kind}">${escape(translate(`ui.systems.new.${kind}`))}</option>`,
    ),
  ].join('');
  const open = draft?.id === f.id ? draft : null;
  const note = current ? systemNote(current) : '';
  return `<div class="col-span-full grid min-w-0 gap-1.5" data-system-field>
    <label class="full col-span-full">${escape(translate('ui.systems.connected'))}<select id="fSystem" data-enhance aria-label="${escape(translate('ui.systems.connected'))}">${options}</select></label>
    ${
      open
        ? `<div class="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] gap-2 rounded-lg border border-line bg-sheet p-2.5" data-system-draft="${escape(open.kind)}">
      <label>${escape(translate('ui.systems.label'))}<input id="fSystemLabel" value="${escape(open.label)}" maxlength="24" autocomplete="off"></label>
      <label>${escape(translate('ui.systems.name'))}<input id="fSystemName" type="text" maxlength="80" autocomplete="off" placeholder="${escape(translate(`ui.systems.placeholder.${open.kind}`))}"></label>
      <div class="col-span-full flex flex-wrap justify-end gap-1.5"><button type="button" class="btn inline-flex h-8 items-center rounded-lg border border-line bg-paper px-3 text-[13px] text-graphite hover:border-rule" id="fSystemCancel">${escape(translate('ui.systems.cancel'))}</button><button type="button" class="btn primary inline-flex h-8 items-center rounded-lg border border-ink bg-ink px-3 text-[13px] font-medium text-paper hover:bg-graphite" id="fSystemCreate">${escape(translate('ui.systems.create.connect'))}</button></div>
    </div>`
        : note
          ? `<p class="m-0 text-[11.5px] leading-snug text-mute" data-system-note>${escape(note)}</p>`
          : ''
    }
    <button type="button" class="justify-self-start text-[11.5px] text-accent-700 underline-offset-2 hover:underline" id="fSystemManage">${escape(translate('ui.systems.manage'))}</button>
  </div>`;
}
export function bindSystemField(f, { project, translate, mutate, getF, refresh }) {
  const select = document.getElementById('fSystem');
  if (!select) return;
  const create = () => {
    if (!draft || draft.id !== f.id) return;
    const kind = draft.kind;
    const label = clean(document.getElementById('fSystemLabel')?.value, 24);
    const typed = clean(document.getElementById('fSystemName')?.value, 80);
    const name = typed || [translate(`ui.systems.kind.${kind}`), label].filter(Boolean).join(' ');
    const id = `system-${globalThis.crypto.randomUUID()}`;
    draft = null;
    mutate(() => {
      const item = getF(f.id);
      if (!item) return;
      project().systems = [
        ...(project().systems || []),
        { id, kind, name, ...(label ? { label } : {}) },
      ];
      item.system = id;
    });
  };
  select.onchange = () => {
    const value = select.value;
    if (value.startsWith('new:')) {
      const kind = value.slice(4);
      draft = { id: f.id, kind, label: nextSystemLabel(project().systems, kind) };
      refresh();
      document.getElementById('fSystemName')?.focus();
      return;
    }
    draft = null;
    mutate(() => {
      const item = getF(f.id);
      if (!item) return;
      if (value) item.system = value;
      else delete item.system;
    });
  };
  const cancel = document.getElementById('fSystemCancel');
  if (cancel)
    cancel.onclick = () => {
      draft = null;
      refresh();
    };
  const confirm = document.getElementById('fSystemCreate');
  if (confirm) confirm.onclick = create;
  for (const id of ['fSystemLabel', 'fSystemName']) {
    const input = document.getElementById(id);
    if (input)
      input.onkeydown = (event) => {
        if (event.isComposing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          create();
        } else if (event.key === 'Escape') {
          event.stopPropagation();
          draft = null;
          refresh();
        }
      };
  }
  document.getElementById('fSystemManage').onclick = () =>
    window.dispatchEvent(new CustomEvent('floorplan:systems', { detail: { id: f.system } }));
}
export function clearSystemDraft() {
  draft = null;
}
export function systemTagMarkup(project, f, options) {
  if (!f.system) return '';
  const system = project.systems?.find((value) => value.id === f.system);
  return system ? serviceSystemTag(f, systemTag(system), options) : '';
}
export function captureWallServices(project) {
  const active = serviceWalls(project);
  return projectWalls(project)
    .map((wall, index) => ({
      index,
      wall: {
        id: wall.id,
        start: { x: wall.start.x, y: wall.start.y },
        end: { x: wall.end.x, y: wall.end.y },
        thickness: wall.thickness,
      },
      points: attachedToWall(project.furniture, wall.id, active),
    }))
    .filter((entry) => entry.points.length);
}
const samePoint = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
export function carryWallServices(captured, walls) {
  for (const entry of captured) {
    const { index, wall, points } = entry,
      now = walls[index];
    if (!now) continue;
    const start = samePoint(now.start, wall.start),
      end = samePoint(now.end, wall.end);
    entry.moved ||= !start || !end || now.thickness !== wall.thickness;
    if (!entry.moved) continue;
    carryWithWall(points, wall, { ...now, id: wall.id }, !start && end ? 'end' : 'start');
  }
}
