<template>
  <div
    class="app grid h-dvh grid-cols-[var(--library-width,260px)_minmax(0,1fr)_var(--inspector-width,300px)] grid-rows-[48px_minmax(0,1fr)_28px] overflow-hidden bg-canvas text-ink select-none max-[1100px]:grid-cols-[44px_minmax(0,1fr)_44px] min-[1101px]:[&.hide-lib]:grid-cols-[52px_minmax(0,1fr)_var(--inspector-width,300px)] min-[1101px]:[&.hide-lib.hide-panel]:grid-cols-[52px_minmax(0,1fr)_52px] min-[1101px]:[&.hide-panel]:grid-cols-[var(--library-width,260px)_minmax(0,1fr)_52px]"
    :data-view="viewState.mode"
    :data-language="viewState.language"
    :class="[
      viewProject && 'grid-cols-[0_minmax(0,1fr)_0]! grid-rows-[auto_minmax(0,1fr)_0]!',
      {
        'style-hand-drawn': editorPreferences.renderStyle === 'handDrawn',
        'hide-lib': !viewProject && sidebarState.hideLib,
        'hide-panel': !viewProject && sidebarState.hidePanel,
      },
    ]"
  >
    <EditorToolbar v-show="!viewProject" />
    <slot
      v-if="viewProject"
      name="viewer-toolbar"
    />
    <FurnitureLibrary v-show="!viewProject" />
    <FloorPlannerView />
    <PropertiesPanel v-show="!viewProject" />
    <EditorStatusBar v-show="!viewProject" />
    <RotateFurnitureDialog />
    <GuidedHelp v-if="!viewProject" />
    <DesignStudio v-if="!viewProject" />
    <UnderlayManager v-if="!viewProject" />
    <EditorTooltips />
    <PrintPreview v-if="!viewProject" />
    <InsightsPanel v-if="!viewProject" />
    <HomeRecordPanel v-if="!viewProject" />
  </div>
</template>

<script setup lang="ts">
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
import { sidebarState } from './stores/sidebarState.ts';
import { initializeViewer, viewState } from './stores/viewState.ts';
import { editorPreferences, applyRenderStyleToDOM } from './services/editorPreferences.ts';
import { onMounted } from 'vue';
import type { PropType } from 'vue';
import type { Project } from './types/project.ts';

const props = defineProps({ viewProject: Object as PropType<Project> });
if (props.viewProject) initializeViewer(props.viewProject);

onMounted(async () => {
  applyRenderStyleToDOM(editorPreferences.renderStyle);
  await import('./editor/planEditor.ts');
});
</script>
