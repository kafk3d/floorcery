<template>
  <Teleport
    to="#stage"
    defer
  >
    <aside
      v-show="homeRecordState.open"
      id="homeRecordPanel"
      ref="panel"
      tabindex="-1"
      class="absolute top-3 right-3 flex max-h-[calc(100%-76px)] w-[min(400px,calc(100%-24px))] flex-col overflow-hidden rounded-xl border border-line bg-paper text-ink shadow-float outline-none @max-md/stage:inset-x-0 @max-md/stage:top-auto @max-md/stage:bottom-0 @max-md/stage:max-h-[78%] @max-md/stage:w-auto @max-md/stage:rounded-b-none @max-md/stage:border-x-0 @max-md/stage:border-b-0"
      :class="layer.panel"
      data-layer="panel"
      :aria-label="$t('ui.notes.title')"
      data-testid="home-record-panel"
      @keydown.esc.stop="close"
    >
      <span
        aria-hidden="true"
        class="mx-auto mt-2 hidden h-1 w-9 shrink-0 rounded-full bg-rule @max-md/stage:block"
      ></span>
      <header
        class="flex shrink-0 items-center gap-2.5 border-b border-line py-2.5 ps-3.5 pe-2 @max-md/stage:pt-1.5"
      >
        <span
          class="grid size-8 shrink-0 place-items-center rounded-lg bg-sheet text-graphite ring-1 ring-line ring-inset"
        >
          <AppIcon
            name="notebook"
            :size="16"
          />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="m-0 truncate text-[14px] leading-tight font-semibold tracking-tight">
            {{ $t('ui.notes.title') }}
          </h2>
          <p class="m-0 mt-0.5 truncate text-[12px] leading-tight text-mute">
            {{ $t('ui.notes.summary', { notes: summary.notes, files: summary.files }) }}
          </p>
        </div>
        <ToolButton
          icon="x"
          variant="icon"
          @click="close"
        >
          {{ $t('ui.close') }}
        </ToolButton>
      </header>
      <div
        v-if="summary.notes"
        class="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-1.5 border-b border-line px-3 py-2.5"
      >
        <label class="relative min-w-0">
          <span class="sr-only">{{ $t('ui.notes.search') }}</span>
          <AppIcon
            name="search"
            :size="14"
            class="absolute start-2.5 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            ref="searchInput"
            v-model="query"
            type="search"
            enterkeyhint="search"
            :placeholder="$t('ui.notes.search.placeholder')"
            :class="inputClass"
            class="ps-8! pe-8! [&::-webkit-search-cancel-button]:appearance-none"
            data-testid="notes-search"
          />
          <button
            v-if="query"
            type="button"
            class="absolute end-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink"
            :aria-label="$t('ui.notes.search.clear')"
            data-tooltip-disabled
            @click="clearQuery"
          >
            <AppIcon
              name="x"
              :size="13"
            />
          </button>
        </label>
        <SelectMenu
          v-model="filter"
          variant="compact"
          placement="bottom-end"
          trigger-class="max-w-[150px]"
          :label="$t('ui.notes.filter')"
          :options="filterOptions"
          data-testid="notes-filter"
        />
      </div>
      <div
        ref="scroller"
        class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-x-hidden overflow-y-auto overscroll-contain p-3 [overflow-wrap:anywhere] @max-md/stage:pb-[max(12px,env(safe-area-inset-bottom))]"
        data-testid="home-record-body"
      >
        <section
          v-for="group in groups"
          :key="group.id"
          class="grid grid-cols-[minmax(0,1fr)] gap-2"
        >
          <h3
            v-if="group.label"
            :class="sectionClass"
          >
            <span class="min-w-0 truncate">{{ group.label }}</span>
            <span
              v-if="group.id !== 'results'"
              :class="sectionCountClass"
            >
              {{ group.items.length }}
            </span>
          </h3>
          <ul class="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
            <template
              v-for="{ note, object } in group.items"
              :key="note.id"
            >
              <li
                v-if="editing === note.id"
                class="list-none"
              >
                <NoteEditor
                  :note="note"
                  @done="editing = null"
                />
              </li>
              <NoteCard
                v-else
                :note="note"
                :object="object"
                show-object
                :grouped="!query.trim() && !filter"
                @edit="editing = note.id"
                @remove="remove"
                @focus="show"
              />
            </template>
          </ul>
        </section>
        <div
          v-if="!groups.length"
          class="grid justify-items-center gap-1 px-4 py-6 text-center"
          data-testid="notes-empty"
        >
          <span
            class="mb-2 grid size-10 place-items-center rounded-xl bg-sheet text-mute ring-1 ring-line ring-inset"
          >
            <AppIcon
              :name="summary.notes ? 'search' : 'notebook'"
              :size="20"
            />
          </span>
          <p class="m-0 text-[13.5px] font-medium text-ink">
            {{ summary.notes ? $t('ui.notes.search.none') : $t('ui.notes.empty.title') }}
          </p>
          <p class="m-0 max-w-[280px] text-[12.5px] leading-relaxed text-mute">
            {{ summary.notes ? $t('ui.notes.search.none.hint') : $t('ui.notes.empty.hint') }}
          </p>
        </div>
        <footer
          class="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-2 border-t border-line pt-3"
        >
          <ToolButton
            icon="archive"
            variant="outline"
            class="max-w-full min-w-0"
            data-testid="export-home-archive"
            @click="exportArchive"
          >
            {{ $t('ui.notes.archive.export') }}
          </ToolButton>
          <p class="m-0 flex items-start gap-1.5 text-[11.5px] leading-snug text-faint">
            <AppIcon
              name="info"
              :size="12"
              class="mt-px shrink-0"
            />
            <span class="min-w-0">{{ $t('ui.notes.storage.hint') }}</span>
          </p>
        </footer>
      </div>
    </aside>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import SelectMenu from './SelectMenu.vue';
import NoteCard from './NoteCard.vue';
import NoteEditor from './NoteEditor.vue';
import { inputClass, layer } from './ui.ts';
import { homeRecordState } from '../stores/homeRecordState.ts';
import { claimSurface, releaseSurface, sidebarState } from '../stores/sidebarState.ts';
import { focusNote, recordProject, runNoteBatch, startRecord } from '../homeRecord/recordStore.ts';
import { findNotes, noteKinds, noteSummary } from '../homeRecord/notes.ts';
import { noteGroups } from '../homeRecord/archive.ts';
import { t, translateName } from '../i18n/index.ts';
import type { HomeNote } from '../types/project.ts';
import type { ViewInset } from '../types/editor.ts';

const sectionClass =
  'm-0 flex min-w-0 items-center gap-1.5 px-0.5 text-[11px] leading-none font-medium tracking-wide text-mute uppercase';
const sectionCountClass = 'font-mono text-[10.5px] text-faint tabular-nums';
const panel = ref<HTMLElement | null>(null),
  scroller = ref<HTMLElement | null>(null),
  searchInput = ref<HTMLInputElement | null>(null),
  query = ref(''),
  editing = ref<string | null>(null);
const filter = computed<string>({
  get: () => homeRecordState.filter || '',
  set: (value: string) => (homeRecordState.filter = value),
});
const summary = computed(() =>
  recordProject.value ? noteSummary(recordProject.value) : { notes: 0, files: 0, detached: 0 },
);
const counts = computed(() => {
  const map = new Map<string, number>();
  for (const note of recordProject.value?.notes || [])
    map.set(note.kind, (map.get(note.kind) || 0) + 1);
  return map;
});
const filterOptions = computed(() => [
  { value: '', label: t('ui.notes.filter.all') },
  ...noteKinds
    .filter((kind) => counts.value.has(kind))
    .map((kind) => ({
      value: kind,
      label: `${t(`ui.notes.kind.${kind}`)} · ${counts.value.get(kind)}`,
    })),
  ...(summary.value.detached
    ? [{ value: 'detached', label: `${t('ui.notes.detached')} · ${summary.value.detached}` }]
    : []),
]);
const criteria = computed(() => ({
  ...(filter.value === 'detached' ? { detached: true } : {}),
  ...(filter.value && filter.value !== 'detached' ? { kind: filter.value } : {}),
}));
const groups = computed(() => {
  const project = recordProject.value;
  if (!project?.notes?.length) return [];
  const words = query.value.trim();
  if (words || filter.value) {
    const { notes } = findNotes(
      project,
      { ...(words ? { query: words.slice(0, 200) } : {}), ...criteria.value, limit: 100 },
      { label: translateName },
    );
    return notes.length
      ? [
          {
            id: 'results',
            label: words ? t('ui.notes.results', { count: notes.length }) : '',
            items: notes.map(({ note, object }) => ({ note, object })),
          },
        ]
      : [];
  }
  return noteGroups(project, { label: translateName }).map((group) => ({
    id: group.id,
    label:
      group.kind === 'project'
        ? t('ui.notes.target.project')
        : group.kind === 'detached'
          ? t('ui.notes.detached.group')
          : group.kind === 'other'
            ? t('ui.notes.group.other')
            : group.name,
    items: [...group.items].sort((a, b) =>
      String(b.note.updatedAt).localeCompare(String(a.note.updatedAt)),
    ),
  }));
});
function coveredInset(): ViewInset | undefined {
  const stage = document.getElementById('stage');
  if (!stage || !panel.value) return undefined;
  const area = stage.getBoundingClientRect(),
    rect = panel.value.getBoundingClientRect();
  if (rect.width >= area.width - 40) return undefined;
  return { top: 0, right: Math.max(0, area.right - rect.left + 8), bottom: 0, left: 0 };
}
async function show(note: HomeNote): Promise<void> {
  const inset = coveredInset();
  if (!inset) homeRecordState.open = false;
  await focusNote(note, inset);
}
function remove(note: HomeNote): void {
  runNoteBatch('Delete note', [{ type: 'removeNote', id: note.id }]).catch((error) =>
    console.warn('Could not delete note', error),
  );
}
async function exportArchive(): Promise<void> {
  const { exportHomeArchive } = await import('../homeRecord/homeArchive.ts');
  await exportHomeArchive();
}
function clearQuery(): void {
  query.value = '';
  searchInput.value?.focus();
}
function close(): void {
  const inside = panel.value?.contains(document.activeElement);
  homeRecordState.open = false;
  if (inside) document.getElementById('homeRecordToggle')?.focus();
}
watch(
  () => homeRecordState.open,
  async (open) => {
    if (open) {
      claimSurface('record');
      await startRecord();
      await nextTick();
      (searchInput.value || panel.value)?.focus({ preventScroll: true });
    } else {
      editing.value = null;
      releaseSurface('record');
    }
  },
);
watch(
  () => sidebarState.surface,
  (surface) => {
    if (surface && surface !== 'record' && homeRecordState.open) close();
  },
);
watch([query, filter], () => {
  if (scroller.value) scroller.value.scrollTop = 0;
});
onMounted(startRecord);
</script>
