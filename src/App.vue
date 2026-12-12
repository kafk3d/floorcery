<template>
  <div
    class="app grid h-dvh grid-cols-[var(--library-width,260px)_minmax(0,1fr)_var(--inspector-width,300px)] grid-rows-[48px_minmax(0,1fr)_28px] overflow-hidden bg-canvas text-ink select-none max-[1100px]:grid-cols-[44px_minmax(0,1fr)_44px] min-[1101px]:[&.hide-lib]:grid-cols-[52px_minmax(0,1fr)_var(--inspector-width,300px)] min-[1101px]:[&.hide-lib.hide-panel]:grid-cols-[52px_minmax(0,1fr)_52px] min-[1101px]:[&.hide-panel]:grid-cols-[var(--library-width,260px)_minmax(0,1fr)_52px]"
    :data-view="viewState.mode"
    :data-language="viewState.language"
    :class="{
      'style-hand-drawn': editorPreferences.renderStyle === 'handDrawn',
      'hide-lib': sidebarState.hideLib,
      'hide-panel': sidebarState.hidePanel,
      'grid-rows-[48px_minmax(0,1fr)_auto_28px]!': $slots['canvas-footer'],
    }"
  >
    <EditorToolbar />
    <FurnitureLibrary />
    <FloorPlannerView />
    <PropertiesPanel />
    <div
      v-if="$slots['canvas-footer']"
      class="col-span-full row-start-3 min-w-0"
    >
      <slot name="canvas-footer" />
    </div>
    <EditorStatusBar :class="$slots['canvas-footer'] ? 'row-start-4' : 'row-start-3'" />
    <RotateFurnitureDialog />
    <GuidedHelp />
    <DesignStudio />
    <UnderlayManager />
    <EditorTooltips />
    <PrintPreview />
    <InsightsPanel />
    <HomeRecordPanel />
  </div>
</template>

<script setup>
import EditorToolbar from './components/EditorToolbar.vue';
import FurnitureLibrary from './components/FurnitureLibrary.vue';
import PropertiesPanel from './components/PropertiesPanel.vue';
import EditorStatusBar from './components/EditorStatusBar.vue';
import RotateFurnitureDialog from './components/RotateFurnitureDialog.vue';
import GuidedHelp from './components/GuidedHelp.vue';
import DesignStudio from './components/DesignStudio.vue';
import FloorPlannerView from './views/FloorPlannerView.vue';
import UnderlayManager from './components/UnderlayManager.vue';
import EditorTooltips from './components/EditorTooltips.vue';
import PrintPreview from './components/PrintPreview.vue';
import InsightsPanel from './components/InsightsPanel.vue';
import HomeRecordPanel from './components/HomeRecordPanel.vue';
import { sidebarState } from './stores/sidebarState.js';
import { viewState } from './stores/viewState.js';
import { editorPreferences, applyRenderStyleToDOM } from './services/editorPreferences.js';
import { onMounted } from 'vue';

onMounted(async () => {
  applyRenderStyleToDOM(editorPreferences.renderStyle);
  await import('./editor/planEditor.js');
});
</script>
