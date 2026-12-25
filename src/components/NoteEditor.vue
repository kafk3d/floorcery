<template>
  <form
    ref="form"
    class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5 rounded-lg border border-line bg-sheet/70 p-2.5"
    :aria-label="note ? $t('ui.notes.edit') : $t('ui.notes.add')"
    data-testid="note-editor"
    @submit.prevent="save"
    @keydown.esc.stop="cancel"
  >
    <div
      v-if="!wallPhoto"
      :class="fieldClass"
    >
      <span :class="labelTextClass">{{ $t('ui.notes.kind') }}</span>
      <SelectMenu
        v-model="draft.kind"
        :label="$t('ui.notes.kind')"
        :options="kindOptions"
        data-testid="note-kind"
      />
    </div>
    <template v-if="wallPhoto && !note">
      <h4 class="m-0 text-sm font-semibold text-ink">{{ $t('ui.notes.kind.wallphoto') }}</h4>
      <WallPhotoFields
        v-model="reference"
        :geometry="geometry"
      />
    </template>
    <label :class="fieldClass">
      <span :class="labelTextClass">{{ $t('ui.notes.text') }}</span>
      <textarea
        ref="textInput"
        v-model="draft.text"
        rows="3"
        :maxlength="limit"
        :placeholder="
          $t(wallPhoto ? 'ui.notes.placeholder.photo' : `ui.notes.placeholder.${draft.kind}`)
        "
        class="min-h-[76px] w-full resize-y rounded-lg border border-line bg-paper px-2.5 py-2 text-[13px] leading-relaxed text-ink transition-colors outline-none placeholder:text-faint hover:border-rule focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15 pointer-coarse:text-base"
        data-testid="note-text"
        dir="auto"
        @keydown.enter.meta.prevent="save"
        @keydown.enter.ctrl.prevent="save"
      ></textarea>
    </label>
    <div class="grid grid-cols-2 gap-2">
      <div :class="fieldClass">
        <span :class="labelTextClass">{{ $t('ui.notes.source') }}</span>
        <SelectMenu
          v-model="draft.source"
          :label="$t('ui.notes.source')"
          :options="sourceOptions"
          data-testid="note-source-select"
        />
      </div>
      <div :class="fieldClass">
        <span :class="labelTextClass">{{ $t('ui.notes.status') }}</span>
        <SelectMenu
          v-model="draft.status"
          :label="$t('ui.notes.status')"
          :options="statusOptions"
        />
      </div>
    </div>
    <label :class="fieldClass">
      <span :class="labelTextClass">
        {{ $t(wallPhoto ? 'ui.wall.photo.date' : 'ui.notes.date') }}
      </span>
      <input
        v-model="draft.date"
        type="date"
        :required="wallPhoto"
        :class="inputClass"
        data-testid="note-date"
      />
    </label>
    <ul
      v-if="files.length"
      class="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-2 p-0 pt-1"
      :aria-label="$t('ui.notes.files')"
    >
      <li
        v-for="file in files"
        :key="file.meta.id"
      >
        <AttachmentTile
          :meta="file.meta"
          removable
          @remove="detach(file)"
        />
      </li>
    </ul>
    <div class="flex min-w-0 flex-wrap items-center gap-1.5">
      <ToolButton
        icon="paperclip"
        variant="outline"
        class="h-7! max-w-full min-w-0 shrink! px-2.5!"
        :disabled="busy || files.length >= maxFiles"
        data-testid="note-attach"
        @click="pick"
      >
        {{ $t(wallPhoto ? 'ui.notes.add.photo' : 'ui.notes.attach') }}
      </ToolButton>
      <span
        v-if="busy"
        class="inline-flex items-center gap-1 text-[11.5px] text-mute"
        role="status"
      >
        <AppIcon
          name="loader"
          :size="12"
          class="animate-spin"
        />
        {{ $t('ui.notes.attach.busy') }}
      </span>
    </div>
    <p
      v-if="error"
      role="alert"
      class="m-0 flex items-start gap-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-[12px] leading-snug text-red-700"
    >
      <AppIcon
        name="alert-circle"
        :size="13"
        class="mt-px shrink-0"
      />
      <span class="min-w-0">{{ error }}</span>
    </p>
    <div class="flex items-center justify-end gap-1.5 border-t border-line pt-2.5">
      <button
        type="button"
        :class="btnClass"
        class="h-7!"
        @click="cancel"
      >
        {{ $t('ui.plans.cancel') }}
      </button>
      <button
        type="submit"
        :class="btnClass"
        class="primary h-7!"
        :disabled="busy || saving"
        data-testid="note-save"
      >
        {{ $t('ui.notes.save') }}
      </button>
    </div>
    <input
      ref="fileInput"
      type="file"
      hidden
      multiple
      :accept="imageTypes + (wallPhoto ? '' : ',application/pdf,.pdf')"
      data-testid="note-file-input"
      @change="picked"
    />
  </form>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import type { PropType } from 'vue';
import AppIcon from './AppIcon.vue';
import ToolButton from './ToolButton.vue';
import SelectMenu from './SelectMenu.vue';
import AttachmentTile from './AttachmentTile.vue';
import WallPhotoFields from './WallPhotoFields.vue';
import { btnClass, inputClass } from './ui.ts';
import {
  attachmentTypes,
  noteKinds,
  noteLimits,
  noteSources,
  noteStatuses,
} from '../homeRecord/notes.ts';
import type { AttachmentOperation, NoteError, NoteOperation } from '../homeRecord/notes.ts';
import {
  AttachmentError,
  forgetAttachment,
  hasAttachment,
  prepareAttachment,
  storeAttachment,
} from '../homeRecord/attachmentStore.ts';
import { wallPhotoGeometry, wallPhotoReferenceSchema } from '../homeRecord/wallPhotos.ts';
import type { WallPhotoReference } from '../homeRecord/wallPhotos.ts';
import { recordFiles, recordProject, runNoteBatch } from '../homeRecord/recordStore.ts';
import { t } from '../i18n/index.ts';
import type { Attachment, HomeNote, NoteTarget } from '../types/project.ts';

type FileView = Attachment | { id: string; name: string; missing: true; type?: undefined };
type FileDraft = { meta: FileView; staged: boolean };

const props = defineProps({
  note: { type: Object as PropType<HomeNote>, default: null },
  target: { type: Object as PropType<NoteTarget>, default: null },
  kind: { type: String, default: 'note' },
  pickOnOpen: { type: Boolean, default: false },
});
const emit = defineEmits(['done']);
const fieldClass = 'flex min-w-0 flex-col gap-1';
const labelTextClass = 'text-[11.5px] leading-tight text-mute';
const limit = noteLimits.text,
  maxFiles = noteLimits.attachmentsPerNote;
const form = ref<HTMLFormElement | null>(null),
  textInput = ref<HTMLTextAreaElement | null>(null),
  fileInput = ref<HTMLInputElement | null>(null),
  busy = ref(false),
  saving = ref(false),
  error = ref('');
const draft = reactive({
  kind: props.note?.kind || props.kind,
  source: props.note?.source || 'occupant',
  text: props.note?.text || '',
  date: props.note?.date || '',
  status: props.note?.status || '',
});
const wallPhoto = computed(() => draft.kind === 'wallphoto');
const geometry = computed(() =>
  wallPhoto.value && props.target && recordProject.value
    ? wallPhotoGeometry(
        recordProject.value,
        (props.target as Extract<NoteTarget, { kind: 'wall' }>).id,
      )
    : null,
);
const geometryAtOpen = geometry.value;
const reference = ref<{ face: string; offset: string; height: string }>({
  face: '',
  offset: '',
  height: '',
});
const imageTypes = [
  ...attachmentTypes.filter((value) => value.startsWith('image/')),
  '.heic',
  '.heif',
].join(',');
const files = ref<FileDraft[]>(
  (props.note?.attachments || []).map((id) => ({
    meta: recordFiles.value.get(id) || { id, name: id, missing: true },
    staged: false,
  })),
);
const kindOptions = computed(() =>
  noteKinds
    .filter((value) => value !== 'wallphoto')
    .map((value) => ({ value, label: t(`ui.notes.kind.${value}`) })),
);
const sourceOptions = computed(() =>
  noteSources.map((value) => ({ value, label: t(`ui.notes.source.${value}`) })),
);
const statusOptions = computed(() => [
  { value: '', label: t('ui.notes.status.none') },
  ...noteStatuses.map((value) => ({ value, label: t(`ui.notes.status.${value}`) })),
]);
const message = (failure: unknown): string =>
  failure instanceof AttachmentError ? t(failure.key, failure.params) : t('ui.notes.error.save');
function pick() {
  fileInput.value?.click();
}
async function picked(event: Event): Promise<void> {
  const chosen = [...((event.target as HTMLInputElement).files || [])];
  (event.target as HTMLInputElement).value = '';
  if (!chosen.length) return;
  busy.value = true;
  error.value = '';
  try {
    for (const file of chosen) {
      if (files.value.length >= maxFiles) {
        error.value = t('ui.notes.error.count', { count: maxFiles });
        break;
      }
      const { meta, buffer } = await prepareAttachment(file);
      if (wallPhoto.value && !meta.type.startsWith('image/')) {
        error.value = t('ui.wall.photo.error');
        continue;
      }
      const known =
        meta.sha256 &&
        [...recordFiles.value.values()].find((value) => value.sha256 === meta.sha256);
      if (known) {
        if (!(await hasAttachment(known.id))) await storeAttachment(known, buffer);
        if (!files.value.some((value) => value.meta.id === known.id))
          files.value.push({ meta: known, staged: false });
        continue;
      }
      await storeAttachment(meta, buffer);
      files.value.push({ meta, staged: true });
    }
    if (
      draft.kind === 'note' &&
      !draft.text &&
      files.value.some((file) => file.meta.type?.startsWith('image/'))
    )
      draft.kind = 'photo';
  } catch (failure) {
    error.value = message(failure);
  } finally {
    busy.value = false;
  }
}
function detach(file: FileDraft): void {
  files.value = files.value.filter((value) => value !== file);
  if (file.staged) forgetAttachment(file.meta.id);
}
async function save(): Promise<void> {
  if (busy.value || saving.value) return;
  error.value = '';
  let wallReference: WallPhotoReference | undefined;
  if (wallPhoto.value) {
    if (
      !draft.date ||
      !files.value.length ||
      files.value.some(({ meta }) => !meta.type?.startsWith('image/'))
    ) {
      error.value = t('ui.wall.photo.error');
      return;
    }
    if (!props.note) {
      if (JSON.stringify(geometry.value) !== JSON.stringify(geometryAtOpen)) {
        error.value = t('ui.wall.photo.changed');
        return;
      }
      const { face, offset, height } = reference.value;
      const result = wallPhotoReferenceSchema.safeParse({
        face,
        ...(offset !== '' && { offsetMm: Number(offset) }),
        ...(height !== '' && { heightMm: Number(height) }),
      });
      if (!result.success || !geometry.value) {
        error.value = t('ui.wall.photo.error');
        return;
      }
      wallReference = result.data;
    }
  }
  if (!draft.text.trim() && !files.value.length) {
    error.value = t('ui.notes.error.empty');
    textInput.value?.focus();
    return;
  }
  const attachments = files.value.map((file) => file.meta.id);
  const operations: (NoteOperation | AttachmentOperation)[] = files.value
    .filter((file) => file.staged)
    .map((file): AttachmentOperation => ({
      type: 'addAttachment',
      attachment: file.meta as Attachment,
    }));
  if (props.note)
    operations.push({
      type: 'updateNote',
      id: props.note.id,
      patch: {
        kind: draft.kind,
        source: draft.source,
        text: draft.text,
        date: draft.date || null,
        status: draft.status || null,
        attachments,
      },
    });
  else
    operations.push({
      type: 'addNote',
      target: props.target || { kind: 'project' },
      kind: draft.kind,
      source: draft.source,
      text: draft.text,
      ...(draft.date ? { date: draft.date } : {}),
      ...(draft.status ? { status: draft.status } : {}),
      attachments,
      ...(wallReference && { wallPhoto: wallReference }),
    });
  saving.value = true;
  try {
    await runNoteBatch(props.note ? 'Edit note' : 'Add note', operations);
    for (const file of files.value) file.staged = false;
    emit('done', true);
  } catch (failure) {
    console.warn('Could not save note', failure);
    error.value =
      (failure as NoteError | null | undefined)?.code === 'BUSY'
        ? t('ui.notes.error.busy')
        : (failure as NoteError | null | undefined)?.code === 'INVALID_WALL_PHOTO'
          ? t('ui.wall.photo.error')
          : message(failure);
  } finally {
    saving.value = false;
  }
}
function discardStaged(): void {
  for (const file of files.value) if (file.staged) forgetAttachment(file.meta.id);
  files.value = files.value.filter((file) => !file.staged);
}
function cancel(): void {
  discardStaged();
  emit('done', false);
}
onBeforeUnmount(discardStaged);
onMounted(async () => {
  await nextTick();
  if (props.pickOnOpen) pick();
  else if (wallPhoto.value && !props.note)
    form.value?.querySelector('button')?.focus({ preventScroll: true });
  else textInput.value?.focus({ preventScroll: true });
  form.value?.scrollIntoView({ block: 'nearest' });
});
</script>
