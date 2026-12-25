<template>
  <section
    v-if="homeRecordState.target !== false && recordProject"
    class="border-b border-line p-4"
    data-icon="notebook"
    data-notes-section
    data-testid="notes-section"
  >
    <h3 :class="headingClass">
      {{ projectMode ? $t('ui.notes.title') : $t('ui.notes.section') }}
      <small
        v-if="projectMode ? summary.notes : notes.length"
        :class="countClass"
      >
        {{
          projectMode
            ? $t('ui.notes.summary', { notes: summary.notes, files: summary.files })
            : notes.length
        }}
      </small>
    </h3>
    <p
      v-if="projectMode"
      class="m-0 mb-3 text-xs leading-relaxed text-mute"
    >
      {{ $t('ui.notes.intro') }}
    </p>
    <ul
      v-if="notes.length"
      class="m-0 mb-3 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0"
    >
      <template
        v-for="note in notes"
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
          :object="recordResolver(note.target, note.wallPhoto)"
          @edit="editing = note.id"
          @remove="remove"
        />
      </template>
    </ul>
    <p
      v-else-if="!projectMode && editing !== 'new'"
      class="m-0 mb-3 text-xs leading-relaxed text-mute"
    >
      {{ $t('ui.notes.empty.object') }}
    </p>
    <NoteEditor
      v-if="editing === 'new'"
      :key="targetKey"
      :target="target"
      :kind="newKind"
      :pick-on-open="newKind === 'photo'"
      class="mb-3"
      @done="editing = null"
    />
    <div
      v-else
      class="flex min-w-0 flex-wrap items-center gap-1.5"
    >
      <ToolButton
        icon="plus"
        variant="outline"
        class="max-w-full min-w-0 shrink!"
        data-testid="add-note"
        @click="start('note')"
      >
        {{ projectMode ? $t('ui.notes.add.home') : $t('ui.notes.add') }}
      </ToolButton>
      <ToolButton
        icon="camera"
        variant="outline"
        class="max-w-full min-w-0 shrink!"
        data-testid="add-photo"
        @click="start(target.kind === 'wall' ? 'wallphoto' : 'photo')"
      >
        {{ $t(target.kind === 'wall' ? 'ui.wall.photo.add' : 'ui.notes.add.photo') }}
      </ToolButton>
    </div>
    <div
      v-if="projectMode && (summary.notes > notes.length || summary.detached)"
      class="mt-3 grid gap-1 border-t border-line pt-3"
    >
      <ToolButton
        v-if="summary.notes > notes.length"
        icon="search"
        variant="ghost"
        class="-ms-2 max-w-[calc(100%+8px)] justify-start"
        data-testid="open-home-record"
        @click="openRecord()"
      >
        {{ $t('ui.notes.search.all', { count: summary.notes }) }}
      </ToolButton>
      <ToolButton
        v-if="summary.detached"
        icon="unlinked"
        variant="ghost"
        class="-ms-2 max-w-[calc(100%+8px)] justify-start"
        @click="openRecord('detached')"
      >
        {{ $t('ui.notes.detached.count', { count: summary.detached }) }}
      </ToolButton>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import ToolButton from './ToolButton.vue';
import NoteCard from './NoteCard.vue';
import NoteEditor from './NoteEditor.vue';
import { homeRecordState } from '../stores/homeRecordState.ts';
import {
  recordProject,
  recordResolver,
  runNoteBatch,
  startRecord,
} from '../homeRecord/recordStore.ts';
import { noteSummary, sameTarget, targetKey as keyOf } from '../homeRecord/notes.ts';
import type { HomeNote, NoteTarget } from '../types/project.ts';

const headingClass =
  'mb-3 flex flex-wrap items-baseline gap-x-2 font-mono text-[10.5px] font-normal tracking-wide text-faint uppercase';
const countClass = 'font-sans text-[11px] tracking-normal text-faint normal-case';
const editing = ref<string | null>(null),
  newKind = ref<string>('note');
const projectMode = computed(() => !homeRecordState.target);
const target = computed<NoteTarget>(() => homeRecordState.target || { kind: 'project' });
const targetKey = computed(() => keyOf(target.value));
const notes = computed<HomeNote[]>(() =>
  (recordProject.value?.notes || [])
    .filter((note) => sameTarget(note.target, target.value))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
);
const summary = computed(() =>
  recordProject.value ? noteSummary(recordProject.value) : { notes: 0, files: 0, detached: 0 },
);
function start(kind: string): void {
  newKind.value = kind;
  editing.value = 'new';
}
function remove(note: HomeNote): void {
  runNoteBatch('Delete note', [{ type: 'removeNote', id: note.id }]).catch((error) =>
    console.warn('Could not delete note', error),
  );
}
function openRecord(filter = '') {
  homeRecordState.filter = filter;
  homeRecordState.open = true;
}
watch(targetKey, () => {
  editing.value = null;
});
onMounted(startRecord);
</script>
