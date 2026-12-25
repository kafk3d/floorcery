<template>
  <section
    class="grid gap-2 rounded-lg border border-line bg-sheet p-3"
    data-testid="phase-panel"
  >
    <h3 class="m-0 text-[13px] font-semibold text-ink">{{ $t('ui.phase.title') }}</h3>
    <template v-if="changes">
      <p class="m-0 text-xs text-mute">
        {{ $t('ui.phase.saved', { value1: savedAt }) }}
      </p>
      <p
        class="m-0 text-[12.5px] text-graphite"
        data-testid="phase-summary"
      >
        {{
          $t('ui.phase.summary', {
            removed: changes.totals.removedWalls,
            added: changes.totals.newWalls,
            openings: changes.totals.removedOpenings + changes.totals.newOpenings,
          })
        }}
      </p>
      <div class="flex flex-wrap gap-1.5">
        <button
          type="button"
          :disabled="pending"
          @click="apply([{ type: 'captureBaseline' }])"
        >
          {{ $t('ui.phase.update') }}
        </button>
        <button
          type="button"
          :disabled="pending"
          @click="apply([{ type: 'clearBaseline' }])"
        >
          {{ $t('ui.phase.clear') }}
        </button>
      </div>
    </template>
    <template v-else>
      <p class="m-0 text-xs leading-relaxed text-mute">{{ $t('ui.phase.help') }}</p>
      <button
        type="button"
        class="justify-self-start"
        :disabled="pending"
        @click="apply([{ type: 'captureBaseline' }])"
      >
        {{ $t('ui.phase.capture') }}
      </button>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getEditorHost } from '../services/editorHost.ts';
import type { EditorHost } from '../services/editorHost.ts';
import type { BatchOperation } from '../editor/editorApi.ts';
import { phaseChanges } from '../architecture/core/phases.ts';
import { localeState } from '../i18n/index.ts';
import type { Project } from '../types/project.ts';

let host: EditorHost | undefined;
let mounted = false;
const project = ref<Project | null>(null),
  pending = ref(false);
const changes = computed(() => (project.value?.baseline ? phaseChanges(project.value) : null));
const savedAt = computed(() =>
  changes.value
    ? new Date(changes.value.baseline.capturedAt).toLocaleDateString(localeState.locale)
    : '',
);
function refresh(): void {
  if (host) project.value = host.getProject();
}
async function apply(operations: BatchOperation[]): Promise<void> {
  if (!host || pending.value) return;
  pending.value = true;
  try {
    await host.applyBatch({
      requestId: crypto.randomUUID(),
      expectedRevision: host.getRevision(),
      label: 'Update existing condition',
      operations,
    });
  } finally {
    pending.value = false;
    refresh();
  }
}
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
