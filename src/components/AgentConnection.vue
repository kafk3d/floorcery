<template>
  <div
    ref="root"
    class="agent-control relative"
    @keydown.esc="open = false"
  >
    <button
      :class="[
        'inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-paper px-2.5 text-[13px] font-medium text-graphite transition-colors hover:border-rule hover:text-ink',
        agentConnection.status === 'connected' && 'border-studio-100 bg-studio-50 text-studio-700',
      ]"
      :aria-label="
        agentConnection.status === 'connected'
          ? $t('ui.editor.agents.connected')
          : $t('ui.editor.connect.agents')
      "
      :aria-expanded="open"
      aria-controls="agent-popover"
      @click="open = !open"
    >
      <AppIcon
        :name="agentConnection.status === 'connected' ? 'plug' : 'unplug'"
        :size="15"
      />
      <span class="agent-button-label max-xl:hidden">
        {{
          agentConnection.status === 'connected'
            ? $t('ui.editor.agents.connected')
            : $t('ui.editor.connect.agents')
        }}
      </span>
    </button>
    <section
      v-if="open"
      id="agent-popover"
      class="absolute top-full right-0 z-50 mt-2 w-80 rounded-xl border border-line bg-paper p-4 shadow-float"
      :aria-label="$t('ui.editor.agent.connection')"
    >
      <div class="mb-2 flex items-center justify-between">
        <strong class="text-sm">{{ $t('ui.editor.work.with.an.agent') }}</strong>
        <button
          class="border-0 bg-transparent text-mute"
          :aria-label="$t('ui.editor.close.agent.connection')"
          @click="open = false"
        >
          <AppIcon
            name="x"
            :size="16"
          />
        </button>
      </div>
      <p
        v-if="localAgentAvailable"
        class="m-0 mb-4 text-sm leading-relaxed text-mute"
      >
        {{
          $t(
            'ui.editor.let.a.local.agent.arrange.this.project.changes.appear.live.and.can.be.undone',
          )
        }}
      </p>
      <p
        v-else
        class="m-0 mb-4 text-sm leading-relaxed text-mute"
      >
        {{ $t('ui.agent.hosted') }}
      </p>
      <template v-if="agentConnection.status === 'connected'">
        <p class="rounded-lg bg-sheet p-2 text-xs break-all text-mute">
          {{ $t('ui.editor.session.id', { id: agentConnection.sessionId }) }}
        </p>
        <p
          v-if="agentConnection.lastAction"
          class="text-xs text-mute"
        >
          {{
            $t('ui.editor.last.activity.action', {
              action: $t(actionLabels[agentConnection.lastAction] || 'ui.editor.read.project'),
            })
          }}
        </p>
        <button
          class="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm"
          @click="disconnectAgent"
        >
          {{ $t('ui.editor.disconnect') }}
        </button>
      </template>
      <button
        v-else-if="localAgentAvailable"
        class="w-full rounded-lg border-0 bg-ink px-3 py-2 text-[13px] font-medium text-paper transition-colors hover:bg-graphite disabled:opacity-50"
        :disabled="agentConnection.status === 'connecting'"
        @click="connectAgent"
      >
        {{
          agentConnection.status === 'connecting'
            ? $t('ui.editor.connecting')
            : $t('ui.editor.enable.for.this.tab')
        }}
      </button>
      <a
        v-else
        href="/agents/"
        class="block rounded-lg bg-ink px-3 py-2 text-center text-[13px] font-medium text-paper no-underline transition-colors hover:bg-graphite"
      >
        {{ $t('ui.agent.guide') }}
      </a>
      <p
        v-if="agentConnection.message"
        role="status"
        class="mb-0 text-xs text-red-600"
      >
        {{ $t(agentConnection.message) }}
      </p>
    </section>
  </div>
</template>
<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import AppIcon from './AppIcon.vue';
import {
  agentConnection,
  connectAgent,
  disconnectAgent,
  localAgentAvailable,
} from '../services/agentConnection.js';
const open = ref(false),
  root = ref(null);
function outside(event) {
  if (open.value && !root.value?.contains(event.target)) open.value = false;
}
function keyDown(event) {
  if (event.key === 'Escape') open.value = false;
}
onMounted(() => {
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keyDown);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', keyDown);
});
const actionLabels = {
  get_project: 'ui.editor.read.project',
  get_project_schema: 'ui.editor.read.project',
  get_catalog_item: 'ui.catalog.source',
  get_estimate: 'ui.estimate',
  set_floor_plan: 'ui.editor.apply.edits',
  replace_project: 'ui.editor.apply.edits',
  search_catalog: 'ui.editor.search.catalog',
  apply_batch: 'ui.editor.apply.edits',
  diagnostics: 'ui.editor.check.layout',
  undo_agent_batch: 'ui.editor.undo.agent.edits',
  capture_view: 'ui.editor.capture.view',
  set_view: 'ui.editor.switch.view',
};
</script>
