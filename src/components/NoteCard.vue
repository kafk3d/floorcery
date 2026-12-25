<template>
  <li
    class="group/note relative grid min-w-0 grid-cols-[28px_minmax(0,1fr)] gap-x-2.5 rounded-lg border border-line bg-paper p-2.5 transition-colors hover:border-rule"
    :data-note-id="note.id"
    data-testid="note"
  >
    <span
      class="grid size-7 place-items-center rounded-md ring-1 ring-inset"
      :class="
        note.kind === 'issue' && note.status !== 'outdated'
          ? 'bg-amber-50 text-amber-600 ring-amber-100'
          : 'bg-sheet text-mute ring-line'
      "
      :title="$t(`ui.notes.kind.${note.kind}`)"
    >
      <AppIcon
        :name="kindIcons[note.kind] || 'sticky-note'"
        :size="14"
      />
    </span>
    <div class="min-w-0">
      <div class="flex min-h-7 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 pe-14">
        <span class="text-[12.5px] leading-tight font-medium text-ink">
          {{ $t(`ui.notes.kind.${note.kind}`) }}
        </span>
        <time
          v-if="note.date"
          :datetime="note.date"
          class="font-mono text-[10.5px] leading-tight text-faint tabular-nums"
        >
          {{ formatDate(note.date) }}
        </time>
      </div>
      <button
        v-if="showObject && !(grouped && ['project', 'room'].includes(note.target.kind))"
        type="button"
        data-tooltip-disabled
        data-allow-wrap
        class="mt-0.5 flex max-w-full min-w-0 items-center gap-1 rounded-sm text-start text-[11.5px] leading-tight text-mute decoration-rule underline-offset-2 hover:text-ink hover:underline disabled:pointer-events-none disabled:no-underline"
        :disabled="!object.exists || note.target.kind === 'project'"
        data-testid="note-object"
        @click="$emit('focus', note)"
      >
        <AppIcon
          :name="object.exists ? 'locate' : 'unlinked'"
          :size="11"
          class="shrink-0 text-faint"
        />
        <span class="min-w-0 truncate">{{ objectLabel }}</span>
      </button>
      <div
        v-if="note.wallPhoto"
        class="my-2 grid min-w-0 gap-1 rounded-md bg-sheet px-2 py-1.5 text-[11.5px] leading-snug text-mute ring-1 ring-line ring-inset"
        data-testid="wall-photo-reference"
      >
        <span class="flex min-w-0 items-center gap-1.5 font-medium text-graphite">
          <AppIcon
            name="layers"
            :size="12"
          />
          <span>
            {{ $t('ui.wall.photo.face.' + note.wallPhoto.reference.face) }}
            <template v-if="object.room?.name && (!showObject || grouped)">
              ({{ object.room.name }})
            </template>
          </span>
        </span>
        <span
          v-if="note.wallPhoto.reference.offsetMm != null"
          class="tabular-nums"
        >
          {{
            $t('ui.wall.photo.measurement', {
              offset: note.wallPhoto.reference.offsetMm,
              height: note.wallPhoto.reference.heightMm as number,
            })
          }}
        </span>
        <span
          v-if="object.wallPhotoState === 'changed'"
          class="text-amber-700"
        >
          {{ $t('ui.wall.photo.changed') }}
        </span>
      </div>
      <p
        v-if="note.text"
        dir="auto"
        class="m-0 mt-1 text-[12.5px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-graphite"
        :class="!expanded && 'line-clamp-4'"
        @click="expanded = true"
      >
        {{ note.text }}
      </p>
      <div class="mt-1.5 flex min-w-0 flex-wrap items-center gap-1">
        <span
          class="inline-flex h-5 max-w-full min-w-0 items-center gap-1 rounded-full border px-1.5 text-[10.5px] leading-none text-mute"
          :class="note.source === 'inferred' ? 'border-dashed border-rule italic' : 'border-line'"
          :title="`${$t('ui.notes.source')}: ${$t(`ui.notes.source.${note.source}`)}`"
          data-testid="note-source"
        >
          <AppIcon
            :name="sourceIcons[note.source] || 'info'"
            :size="10"
            class="text-faint"
          />
          <span class="min-w-0 truncate">{{ $t(`ui.notes.source.${note.source}`) }}</span>
        </span>
        <span
          v-if="note.status && note.status !== 'recorded'"
          class="inline-flex h-5 items-center rounded-full px-1.5 text-[10.5px] leading-none"
          :class="statusClass[note.status]"
        >
          {{ $t(`ui.notes.status.${note.status}`) }}
        </span>
        <span
          v-if="!object.exists"
          class="inline-flex h-5 items-center gap-1 rounded-full bg-sheet px-1.5 text-[10.5px] leading-none text-mute ring-1 ring-line ring-inset"
          :title="$t('ui.notes.detached.hint')"
        >
          <AppIcon
            name="unlinked"
            :size="10"
          />
          {{ $t('ui.notes.detached') }}
        </span>
      </div>
      <ul
        v-if="files.length"
        class="m-0 mt-2 grid list-none gap-1.5 p-0"
        :class="
          note.wallPhoto
            ? 'grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(96px,1fr))]'
            : 'grid-cols-[repeat(auto-fill,minmax(52px,1fr))]'
        "
        :aria-label="$t('ui.notes.files')"
      >
        <li
          v-for="file in files"
          :key="file.id"
        >
          <AttachmentTile
            :meta="file"
            :wide="!!note.wallPhoto"
          />
        </li>
      </ul>
      <div
        v-if="confirming"
        class="mt-2 flex min-w-0 flex-wrap items-center gap-1.5 rounded-md bg-red-50 px-2 py-1.5"
        role="group"
        :aria-label="$t('ui.notes.delete.confirm')"
      >
        <p class="m-0 min-w-0 flex-1 text-[12px] leading-snug text-red-700">
          {{ $t('ui.notes.delete.confirm') }}
        </p>
        <button
          ref="confirmButton"
          type="button"
          :class="btnClass"
          class="danger h-7! border-red-200! bg-paper"
          data-testid="note-delete-confirm"
          @click="$emit('remove', note)"
        >
          {{ $t('ui.notes.delete') }}
        </button>
        <button
          type="button"
          :class="btnClass"
          class="h-7!"
          @click="confirming = false"
        >
          {{ $t('ui.plans.cancel') }}
        </button>
      </div>
    </div>
    <span
      v-if="editable && !confirming"
      class="absolute end-1.5 top-1.5 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/note:opacity-100 group-hover/note:opacity-100 pointer-coarse:opacity-100"
    >
      <ToolButton
        icon="pencil"
        variant="icon"
        class="size-7!"
        @click="$emit('edit', note)"
      >
        {{ $t('ui.notes.edit') }}
      </ToolButton>
      <ToolButton
        icon="trash"
        variant="icon"
        class="danger size-7!"
        @click="askDelete"
      >
        {{ $t('ui.notes.delete') }}
      </ToolButton>
    </span>
  </li>
</template>
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { PropType } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import AttachmentTile from './AttachmentTile.vue';
import { btnClass } from './ui.ts';
import { kindIcons, recordFiles, sourceIcons } from '../homeRecord/recordStore.ts';
import { localeState, t } from '../i18n/index.ts';
import type { Attachment, HomeNote } from '../types/project.ts';
import type { TargetView } from '../homeRecord/notes.ts';

type FileView = Attachment | { id: string; name: string; missing: true; type?: undefined };

const props = defineProps({
  note: { type: Object as PropType<HomeNote>, required: true },
  object: { type: Object as PropType<TargetView>, default: () => ({ exists: true }) },
  showObject: { type: Boolean, default: false },
  grouped: { type: Boolean, default: false },
  editable: { type: Boolean, default: true },
});
defineEmits(['edit', 'remove', 'focus']);
const expanded = ref(false),
  confirming = ref(false),
  confirmButton = ref<HTMLButtonElement | null>(null);
const statusClass: Record<string, string> = {
  proposed: 'bg-amber-50 text-amber-700',
  installed: 'bg-sage-50 text-sage-700',
  outdated: 'bg-sheet text-faint line-through',
};
const files = computed<FileView[]>(() =>
  (props.note.attachments || []).map(
    (id) => recordFiles.value.get(id) || { id, name: id, missing: true },
  ),
);
const objectLabel = computed(() => {
  const object = props.object;
  if (!object.exists) return t(`ui.notes.target.${props.note.target.kind}`);
  const name =
    object.kind === 'project'
      ? t('ui.notes.target.project')
      : object.kind === 'wall'
        ? t('ui.notes.target.wall')
        : object.kind === 'room'
          ? object.name || t('ui.notes.target.room')
          : object.name || object.id;
  const room = !props.grouped && object.kind !== 'room' && object.room?.name;
  return room ? `${name} · ${room}` : name;
});
function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(localeState.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
        date,
      );
}
async function askDelete() {
  confirming.value = true;
  await nextTick();
  confirmButton.value?.focus();
}
</script>
