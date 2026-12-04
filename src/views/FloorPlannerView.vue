<template>
  <main
    id="stage"
    class="relative col-start-2 row-start-2 overflow-hidden bg-zinc-50"
  >
    <Plan2DView />
    <Scene3DView />
    <div
      class="scalebar pointer-events-none absolute bottom-3 left-3 rounded-lg border border-zinc-200 bg-white/95 px-3 py-2 text-xs text-zinc-500 in-[.is3d]:opacity-0"
      id="scalebar"
    >
      <span id="sbText">1 m</span>
      <div
        class="bar mt-1 h-1.5 border border-t-0 border-zinc-700"
        id="sbBar"
      ></div>
    </div>
    <div
      class="modehint pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-zinc-900 px-3 py-1.5 text-xs text-white opacity-0 transition-opacity [&.show]:opacity-95"
      id="modehint"
    ></div>
    <div
      id="fab"
      class="invisible absolute bottom-4 left-1/2 z-10 flex max-w-[calc(100%-24px)] -translate-x-1/2 translate-y-3 items-center gap-1 rounded-xl border border-zinc-200 bg-white/95 p-1.5 opacity-0 shadow-xl transition-all in-[.drawer-panel]:hidden [&.show]:visible [&.show]:translate-y-0 [&.show]:opacity-100"
    ></div>
    <aside
      id="diagnosticsList"
      class="diagnostics-list absolute top-3 right-3 z-20 max-h-[calc(100%-30px)] w-[min(310px,calc(100%-24px))] overflow-auto rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-lg"
      hidden
      :aria-label="$t('ui.editor.space.diagnostics')"
    ></aside>
  </main>
</template>

<script setup>
import Plan2DView from './Plan2DView.vue';
import Scene3DView from './Scene3DView.vue';
</script>
