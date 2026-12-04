<template>
  <div
    class="agent-control relative"
    @keydown.esc="open = false"
  >
    <button
      class="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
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
      <span class="agent-button-label max-[1100px]:hidden">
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
      class="absolute top-full right-0 z-50 mt-3 w-72 rounded-xl border border-zinc-200 bg-white p-4 shadow-xl"
      :aria-label="$t('ui.editor.agent.connection')"
    >
      <div class="mb-2 flex items-center justify-between">
        <strong class="text-sm">{{ $t('ui.editor.work.with.an.agent') }}</strong>
        <button
          class="border-0 bg-transparent text-zinc-500"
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
        class="m-0 mb-4 text-sm leading-relaxed text-zinc-500"
      >
        {{
          $t(
            'ui.editor.let.a.local.agent.arrange.this.project.changes.appear.live.and.can.be.undone',
          )
        }}
      </p>
      <p
        v-else
        class="m-0 mb-4 text-sm leading-relaxed text-zinc-500"
      >
        {{ $t('ui.agent.hosted') }}
      </p>
      <template v-if="agentConnection.status === 'connected'">
        <p class="rounded-lg bg-zinc-50 p-2 text-xs break-all text-zinc-500">
          {{ $t('ui.editor.session.id', { id: agentConnection.sessionId }) }}
        </p>
        <p
          v-if="agentConnection.lastAction"
          class="text-xs text-zinc-500"
        >
          {{
            $t('ui.editor.last.activity.action', {
              action: $t(actionLabels[agentConnection.lastAction]),
            })
          }}
        </p>
        <button
          class="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm"
          @click="disconnectAgent"
        >
          {{ $t('ui.editor.disconnect') }}
        </button>
      </template>
      <button
        v-else-if="localAgentAvailable"
        class="w-full rounded-lg border-0 bg-studio-600 px-3 py-2 text-sm font-medium text-white hover:bg-studio-700 disabled:opacity-50"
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
        class="block rounded-lg bg-studio-600 px-3 py-2 text-center text-sm font-medium text-white no-underline hover:bg-studio-700"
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
import { ref } from 'vue';
import AppIcon from './AppIcon.vue';
import {
  agentConnection,
  connectAgent,
  disconnectAgent,
  localAgentAvailable,
} from '../services/agentConnection.js';
const open = ref(false);
const actionLabels = {
  get_project: 'ui.editor.read.project',
  search_catalog: 'ui.editor.search.catalog',
  apply_batch: 'ui.editor.apply.edits',
  diagnostics: 'ui.editor.check.layout',
  undo_agent_batch: 'ui.editor.undo.agent.edits',
  capture_view: 'ui.editor.capture.view',
  set_view: 'ui.editor.switch.view',
};
</script>
