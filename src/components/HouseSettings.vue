<template>
  <Teleport to="body">
    <dialog
      id="houseDialog"
      aria-labelledby="houseDialogTitle"
      class="w-[min(520px,calc(100%-32px))] rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-800 shadow-2xl backdrop:bg-zinc-950/45 [&_h3]:mb-3 [&_h3]:text-lg [&_h3]:font-semibold [&_p]:my-3"
    >
      <form method="dialog">
        <h3 id="houseDialogTitle">{{ tr('ui.editor.house.dimensions.blank.layout') }}</h3>
        <p>
          {{
            tr(
              'ui.editor.set.length.and.width.based.on.floor.area.excluding.exterior.wall.thickness.units.meters',
            )
          }}
        </p>
        <div
          class="form grid grid-cols-2 gap-3 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-zinc-200 [&_input]:bg-white [&_input]:px-2.5 [&_input]:py-2 [&_input]:text-sm [&_input]:text-zinc-800 pointer-coarse:[&_input]:text-base [&_input[type=color]]:h-9 [&_input[type=color]]:p-1 [&_label]:flex [&_label]:min-w-0 [&_label]:flex-col [&_label]:gap-1 [&_label]:text-xs [&_label]:text-zinc-500 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-zinc-200 [&_select]:bg-white [&_select]:px-2 [&_select]:py-2 [&_select]:text-sm [&_select]:text-zinc-800"
        >
          <label>
            {{ tr('ui.editor.house.width.m') }}
            <input
              id="houseWidth"
              type="number"
              min="1"
              max="50"
              step="0.01"
              required
            />
          </label>
          <label>
            {{ tr('ui.editor.house.depth.m') }}
            <input
              id="houseDepth"
              type="number"
              min="1"
              max="50"
              step="0.01"
              required
            />
          </label>
        </div>
        <p id="houseArea"></p>
        <p class="muted text-xs leading-relaxed text-zinc-500">
          {{
            tr(
              'ui.editor.applying.dimensions.scales.walls.floors.and.openings.and.adjusts.furniture.positions.furniture.sizes.rema',
            )
          }}
        </p>
        <p class="muted text-xs leading-relaxed text-zinc-500">
          {{
            tr(
              'ui.editor.creating.a.blank.layout.replaces.the.current.design.retaining.four.exterior.walls.and.empty.floor.undo.is',
            )
          }}
        </p>
        <div class="actions mt-3 flex flex-wrap items-center gap-2 [&_.btn]:border-zinc-200">
          <button
            class="btn primary inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 max-xl:px-2 pointer-coarse:min-h-11 [&.danger]:text-red-600 [&.is-active]:bg-studio-50 [&.is-active]:text-studio-700 [&.on]:border-studio-100 [&.on]:bg-studio-50 [&.on]:text-studio-700 [&.primary]:border-zinc-900 [&.primary]:bg-zinc-900 [&.primary]:text-white [&.primary]:hover:bg-zinc-700"
            type="button"
            id="resizeHouse"
          >
            {{ tr('ui.editor.apply.dimensions') }}
          </button>
          <button
            class="btn inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 max-xl:px-2 pointer-coarse:min-h-11 [&.danger]:text-red-600 [&.is-active]:bg-studio-50 [&.is-active]:text-studio-700 [&.on]:border-studio-100 [&.on]:bg-studio-50 [&.on]:text-studio-700 [&.primary]:border-zinc-900 [&.primary]:bg-zinc-900 [&.primary]:text-white [&.primary]:hover:bg-zinc-700"
            type="button"
            id="newEmptyHouse"
          >
            {{ tr('ui.editor.new.blank.layout') }}
          </button>
          <button
            class="btn inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent px-2.5 py-2 text-sm font-medium whitespace-nowrap text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 max-xl:px-2 pointer-coarse:min-h-11 [&.danger]:text-red-600 [&.is-active]:bg-studio-50 [&.is-active]:text-studio-700 [&.on]:border-studio-100 [&.on]:bg-studio-50 [&.on]:text-studio-700 [&.primary]:border-zinc-900 [&.primary]:bg-zinc-900 [&.primary]:text-white [&.primary]:hover:bg-zinc-700"
            value="cancel"
          >
            {{ tr('ui.cancel') }}
          </button>
        </div>
      </form>
    </dialog>
  </Teleport>
</template>
<script setup>
import { computed } from 'vue';
import { localeState, t } from '../i18n/index.js';
const isEn = computed(() => localeState.locale === 'en');
const isZh = computed(() => (localeState.locale || '').startsWith('zh'));
const tr = (text, params) => t(text, params);
</script>
