<template>
  <div
    ref="root"
    class="grid grid-cols-[minmax(0,1fr)] gap-3"
    data-testid="systems"
  >
    <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.systems.intro') }}</p>
    <form
      v-if="adding"
      class="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-line bg-sheet p-3"
      data-testid="system-form"
      @submit.prevent="create"
      @keydown.esc.stop="adding = false"
    >
      <label>
        {{ $t('ui.systems.kind') }}
        <SelectMenu
          v-model="draft.kind"
          data-testid="system-kind"
          :options="kindOptions"
          @update:model-value="draft.label = nextLabel($event)"
        />
      </label>
      <div class="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] gap-2">
        <label>
          {{ $t('ui.systems.label') }}
          <input
            v-model="draft.label"
            class="font-mono"
            maxlength="24"
            autocomplete="off"
            data-testid="system-label"
          />
        </label>
        <label>
          {{ $t('ui.systems.name') }}
          <input
            ref="nameInput"
            v-model="draft.name"
            maxlength="80"
            autocomplete="off"
            :placeholder="$t(`ui.systems.placeholder.${draft.kind}`)"
            data-testid="system-name"
          />
        </label>
      </div>
      <label>
        {{ $t('ui.systems.location') }}
        <input
          v-model="draft.location"
          maxlength="160"
          autocomplete="off"
          :placeholder="$t('ui.systems.location.placeholder')"
        />
      </label>
      <div class="flex flex-wrap justify-end gap-1.5">
        <button
          type="button"
          @click="adding = false"
        >
          {{ $t('ui.systems.cancel') }}
        </button>
        <button
          type="submit"
          class="primary border-ink! bg-ink! font-medium text-paper hover:bg-graphite!"
          :disabled="pending"
          data-testid="system-create"
        >
          {{ $t('ui.systems.create') }}
        </button>
      </div>
    </form>
    <button
      v-else
      type="button"
      class="inline-flex items-center justify-center gap-1.5"
      data-testid="system-add"
      @click="startAdd()"
    >
      <AppIcon
        name="plus"
        :size="14"
      />
      {{ $t('ui.systems.add') }}
    </button>
    <div
      v-if="!summary.systems.length && !adding"
      class="grid justify-items-center gap-2 rounded-lg border border-dashed border-line px-4 py-5 text-center"
    >
      <span
        class="grid size-9 place-items-center rounded-full bg-sheet text-mute ring-1 ring-line ring-inset"
      >
        <AppIcon
          name="cable"
          :size="17"
        />
      </span>
      <p class="m-0 text-[13px] font-medium text-ink">{{ $t('ui.systems.empty') }}</p>
      <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.systems.empty.help') }}</p>
    </div>
    <section
      v-for="group in groups"
      :key="group.kind"
      class="grid gap-1"
      :data-system-kind="group.kind"
    >
      <h3 class="m-0 flex items-center gap-1.5 text-[12px] font-medium text-mute">
        <AppIcon
          :name="systemIcons[group.kind]"
          :size="14"
        />
        <span class="min-w-0 flex-1 truncate">{{ $t(`ui.systems.group.${group.kind}`) }}</span>
        <span class="font-mono text-[11px] text-faint tabular-nums">{{ group.items.length }}</span>
      </h3>
      <ul class="m-0 grid list-none gap-px rounded-lg border border-line bg-line p-0">
        <li
          v-for="system in group.items"
          :key="system.id"
          class="group/system relative flex min-w-0 items-center gap-2 px-2.5 py-2 first:rounded-t-lg last:rounded-b-lg"
          :class="highlighted === system.id ? 'bg-accent-50' : 'bg-paper'"
          :aria-current="highlighted === system.id ? 'true' : undefined"
          :data-system="system.id"
        >
          <template v-if="confirming === system.id">
            <p class="m-0 min-w-0 flex-1 text-[12px] leading-snug text-graphite">
              {{
                system.pointCount
                  ? $t('ui.systems.delete.confirm.points', {
                      name: title(system),
                      count: system.pointCount,
                    })
                  : $t('ui.systems.delete.confirm', { name: title(system) })
              }}
            </p>
            <button
              type="button"
              class="danger h-7! shrink-0 border-red-200! text-red-600 hover:bg-red-50!"
              data-testid="system-delete-confirm"
              @click="remove(system)"
            >
              {{ $t('ui.systems.delete') }}
            </button>
            <ToolButton
              icon="x"
              variant="icon"
              :class="iconButton"
              @click="confirming = null"
            >
              {{ $t('ui.systems.cancel') }}
            </ToolButton>
          </template>
          <form
            v-else-if="editing === system.id"
            class="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-2 py-1"
            @submit.prevent="save(system)"
            @keydown.esc.stop="editing = null"
          >
            <div class="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] gap-2">
              <label>
                {{ $t('ui.systems.label') }}
                <input
                  v-model="edit.label"
                  class="font-mono"
                  maxlength="24"
                  autocomplete="off"
                />
              </label>
              <label>
                {{ $t('ui.systems.name') }}
                <input
                  v-model="edit.name"
                  maxlength="80"
                  autocomplete="off"
                  required
                  data-testid="system-edit-name"
                />
              </label>
            </div>
            <label>
              {{ $t('ui.systems.location') }}
              <input
                v-model="edit.location"
                maxlength="160"
                autocomplete="off"
                :placeholder="$t('ui.systems.location.placeholder')"
              />
            </label>
            <div
              v-if="system.kind === 'circuit'"
              class="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] gap-2"
            >
              <label>
                {{ $t('ui.systems.rating.label') }}
                <input
                  v-model.number="edit.rating"
                  type="number"
                  min="1"
                  max="125"
                  step="1"
                  class="font-mono"
                />
              </label>
              <label>
                {{ $t('ui.systems.protection') }}
                <input
                  v-model="edit.protection"
                  maxlength="40"
                  autocomplete="off"
                  :placeholder="$t('ui.systems.protection.placeholder')"
                />
              </label>
            </div>
            <label>
              {{ $t('ui.systems.notes') }}
              <input
                v-model="edit.notes"
                maxlength="1000"
                autocomplete="off"
              />
            </label>
            <div class="flex flex-wrap justify-end gap-1.5">
              <button
                type="button"
                @click="editing = null"
              >
                {{ $t('ui.systems.cancel') }}
              </button>
              <button
                type="submit"
                class="primary border-ink! bg-ink! font-medium text-paper hover:bg-graphite!"
                :disabled="pending"
                data-testid="system-save"
              >
                {{ $t('ui.systems.save') }}
              </button>
            </div>
          </form>
          <template v-else>
            <button
              type="button"
              class="flex h-auto! min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md border-0! bg-transparent! px-0! py-0! text-start whitespace-normal!"
              :aria-label="`${$t('ui.systems.show')}: ${title(system)}`"
              :data-system-open="system.id"
              @click="highlight(system)"
            >
              <span class="flex w-full min-w-0 items-center gap-2">
                <span
                  v-if="system.label"
                  class="shrink-0 rounded-md bg-ink/[0.06] px-1.5 py-px font-mono text-[11px] font-medium text-ink"
                >
                  {{ system.label }}
                </span>
                <span class="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
                  {{ system.name }}
                </span>
                <span
                  class="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-ink/[0.06] px-1.5 font-mono text-[11px] text-graphite tabular-nums"
                  :title="$t('ui.systems.points', { count: system.pointCount })"
                  :data-system-count="system.id"
                >
                  {{ system.pointCount }}
                </span>
              </span>
              <span
                v-if="details(system)"
                class="block w-full truncate text-[11.5px] text-mute"
              >
                {{ details(system) }}
              </span>
            </button>
            <span
              class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within/system:opacity-100 group-hover/system:opacity-100 pointer-coarse:opacity-100"
            >
              <ToolButton
                icon="pencil"
                variant="icon"
                :class="iconButton"
                @click="startEdit(system)"
              >
                {{ $t('ui.systems.edit') }}
              </ToolButton>
              <ToolButton
                icon="trash"
                variant="icon"
                :class="[iconButton, 'danger']"
                :data-system-delete="system.id"
                @click="confirming = system.id"
              >
                {{ $t('ui.systems.delete') }}
              </ToolButton>
            </span>
          </template>
        </li>
      </ul>
    </section>
    <button
      v-if="summary.unconnectedCount"
      type="button"
      class="inline-flex items-center justify-start! gap-2 border-dashed! text-mute"
      data-testid="systems-unconnected"
      @click="highlightUnconnected"
    >
      <AppIcon
        name="unplug"
        :size="14"
      />
      <span class="min-w-0 truncate">
        {{ $t('ui.systems.unconnected.count', { count: summary.unconnectedCount }) }}
      </span>
    </button>
    <p
      v-if="message"
      class="m-0 text-xs text-red-700"
      role="alert"
    >
      {{ message }}
    </p>
    <p class="m-0 text-[11px] leading-relaxed text-mute">{{ $t('ui.systems.note') }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import SelectMenu from './SelectMenu.vue';
import ToolButton from './ToolButton.vue';
import { getEditorHost } from '../services/editorHost.ts';
import { describeSystems } from '../editor/systemOperations.ts';
import {
  nextSystemLabel,
  systemIcons,
  systemKinds,
  systemNote,
  systemTitle,
} from '../furniture/models/serviceSystems.ts';
import { t, translateName } from '../i18n/index.ts';
import type { PropType } from 'vue';
import type { BatchOperation, OperationOf } from '../editor/editorApi.ts';
import type { EditorHost } from '../services/editorHost.ts';
import type { ViewInset } from '../types/editor.ts';
import type { Project, ServiceSystem } from '../types/project.ts';
import type { SystemKind } from '../furniture/models/serviceSystems.ts';

type SystemView = ReturnType<typeof describeSystems>['systems'][number];
const props = defineProps({ focusId: { type: String as PropType<string | null>, default: null } });
const iconButton = 'size-7! border-transparent! bg-transparent! px-0! hover:bg-ink/[0.05]!';
let host: EditorHost | undefined;
let mounted = false;
const root = ref<HTMLElement | null>(null),
  nameInput = ref<HTMLInputElement | null>(null),
  project = ref<Project>({ furniture: [], rooms: {} }),
  pending = ref(false),
  adding = ref(false),
  editing = ref<string | null>(null),
  confirming = ref<string | null>(null),
  highlighted = ref<string | null>(null),
  message = ref('');
const draft = reactive<{ kind: SystemKind; label: string; name: string; location: string }>({
  kind: 'circuit',
  label: '',
  name: '',
  location: '',
});
const edit = reactive<{
  label: string;
  name: string;
  location: string;
  rating: number | string;
  protection: string;
  notes: string;
}>({
  label: '',
  name: '',
  location: '',
  rating: '',
  protection: '',
  notes: '',
});
const summary = computed(() => describeSystems(project.value));
const groups = computed(() =>
  systemKinds
    .map((kind) => ({ kind, items: summary.value.systems.filter((s) => s.kind === kind) }))
    .filter((group) => group.items.length),
);
const kindOptions = computed(() =>
  systemKinds.map((kind) => ({ value: kind, label: t(`ui.systems.kind.${kind}`) })),
);
const title = (system: Pick<ServiceSystem, 'label' | 'name'>): string => systemTitle(system);
const nextLabel = (kind: SystemKind): string => nextSystemLabel(project.value.systems, kind);
function details(system: SystemView): string {
  const rooms = [...new Set(system.points.map((point) => point.room?.name).filter(Boolean))].map(
    (name) => translateName(name),
  );
  return [systemNote(system), rooms.join(', ')].filter(Boolean).join(' · ');
}
function refresh(): void {
  if (host) project.value = host.getProject();
}
async function apply(label: string, operations: BatchOperation[]): Promise<boolean> {
  if (!host || pending.value) return false;
  pending.value = true;
  message.value = '';
  try {
    await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label,
      operations,
    });
    return true;
  } catch {
    message.value = t('ui.systems.error');
    return false;
  } finally {
    pending.value = false;
    refresh();
  }
}
const optional = (value: unknown): string | undefined =>
  String(value ?? '')
    .replace(/[<>`\\]/g, '')
    .trim() || undefined;
async function startAdd(kind: SystemKind = 'circuit'): Promise<void> {
  Object.assign(draft, { kind, label: nextLabel(kind), name: '', location: '' });
  adding.value = true;
  await nextTick();
  nameInput.value?.focus();
}
async function create(): Promise<void> {
  const name =
    optional(draft.name) ||
    [t(`ui.systems.kind.${draft.kind}`), optional(draft.label)].filter(Boolean).join(' ');
  const done = await apply('Add system', [
    {
      type: 'addSystem',
      system: {
        kind: draft.kind,
        name,
        label: optional(draft.label),
        location: optional(draft.location),
      },
    },
  ]);
  if (done) adding.value = false;
}
function startEdit(system: ServiceSystem): void {
  Object.assign(edit, {
    label: system.label || '',
    name: system.name,
    location: system.location || '',
    rating: system.rating ?? '',
    protection: system.protection || '',
    notes: system.notes || '',
  });
  confirming.value = null;
  editing.value = system.id;
}
async function save(system: ServiceSystem): Promise<void> {
  const clear = (value: unknown): string | null => optional(value) ?? null;
  const patch: OperationOf<'updateSystem'>['patch'] = {
    name: optional(edit.name) || system.name,
    label: clear(edit.label),
    location: clear(edit.location),
    notes: clear(edit.notes),
  };
  if (system.kind === 'circuit') {
    patch.rating = Number.isInteger(edit.rating) ? (edit.rating as number) : null;
    patch.protection = clear(edit.protection);
  }
  if (await apply('Edit system', [{ type: 'updateSystem', id: system.id, patch }]))
    editing.value = null;
}
async function remove(system: ServiceSystem): Promise<void> {
  confirming.value = null;
  await apply('Delete system', [{ type: 'removeSystem', id: system.id }]);
}
function coveredInset(): ViewInset | undefined {
  const stage = document.getElementById('stage'),
    panel = root.value?.closest('.studio-panel');
  if (!stage || !panel) return undefined;
  const area = stage.getBoundingClientRect(),
    rect = panel.getBoundingClientRect();
  return rect.left > area.left + area.width / 2
    ? { top: 0, right: Math.max(0, area.right - rect.left + 8), bottom: 0, left: 0 }
    : { top: 0, right: 0, bottom: Math.max(0, area.bottom - rect.top + 8), left: 0 };
}
async function focusPoints(ids: string[]): Promise<void> {
  if (!host || !ids.length) return;
  await host.focus({
    furnitureIds: ids,
    select: false,
    rings: true,
    duration: 4000,
    inset: coveredInset(),
  });
}
function highlight(system: SystemView): void {
  highlighted.value = system.id;
  focusPoints(system.points.map((point) => point.id));
}
function highlightUnconnected(): void {
  highlighted.value = null;
  focusPoints(
    Object.values(summary.value.unconnected)
      .flat()
      .map((point) => point.id),
  );
}
watch(
  () => props.focusId,
  async (id) => {
    if (!id) return;
    await nextTick();
    const system = summary.value.systems.find((value) => value.id === id);
    if (!system) return;
    highlighted.value = id;
    root.value?.querySelector(`[data-system="${CSS.escape(id)}"]`)?.scrollIntoView({
      block: 'nearest',
    });
  },
  { immediate: true },
);
onMounted(async () => {
  mounted = true;
  host = await getEditorHost();
  if (!mounted) return;
  refresh();
  window.addEventListener('floorplan:project-change', refresh);
});
onUnmounted(() => {
  mounted = false;
  window.removeEventListener('floorplan:project-change', refresh);
});
</script>
