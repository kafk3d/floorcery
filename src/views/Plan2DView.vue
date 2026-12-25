<template>
  <svg
    id="plan"
    class="tool-select block size-full touch-none bg-canvas bg-[radial-gradient(#d6d3cc_0.9px,transparent_0.9px)] bg-size-[20px_20px] transition-opacity duration-300 in-[.is3d]:pointer-events-none in-[.is3d]:opacity-0 [&_[data-handle=size]]:cursor-nwse-resize [&_[data-handle]]:cursor-pointer [&_[data-outline-handle]]:cursor-move [&_[data-zoom-hidden]]:hidden [&.panning]:cursor-grabbing [&.tool-demolish_.wall:hover]:fill-red-400 [&.tool-measure]:cursor-crosshair [&.tool-measureArea]:cursor-crosshair [&.tool-select_.wall:hover]:fill-accent-600 [&.tool-wallDraw]:cursor-crosshair [&.tool-wallMove_.wall]:cursor-move"
    font-family="-apple-system,'PingFang SC','Microsoft YaHei',sans-serif"
  >
    <defs id="defs">
      <filter
        id="handDrawnFilter"
        x="-10%"
        y="-10%"
        width="120%"
        height="120%"
      >
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.04"
          numOctaves="2"
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="1.8"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      <filter
        id="handDrawnShadow"
        x="-25%"
        y="-25%"
        width="150%"
        height="150%"
      >
        <feDropShadow
          dx="8"
          dy="12"
          stdDeviation="8"
          flood-color="#543d2b"
          flood-opacity="0.22"
        />
      </filter>
    </defs>
    <g id="gGrid"></g>
    <g
      id="gUnderlay"
      pointer-events="none"
    ></g>
    <g id="gRooms"></g>
    <g
      id="gVoids"
      pointer-events="none"
    ></g>
    <g
      id="gSun"
      pointer-events="none"
    ></g>
    <image
      v-if="underlayScope === underlay.scope && underlay.visible && underlay.image"
      id="planReference"
      :href="underlay.image"
      :x="underlay.x"
      :y="underlay.y"
      :width="underlay.width"
      :height="underlay.height"
      :opacity="underlay.opacity"
      pointer-events="none"
      preserveAspectRatio="none"
    />
    <g id="gWalls"></g>
    <g id="gOpen"></g>
    <g id="gFurn"></g>
    <g
      id="gPhase"
      pointer-events="none"
    ></g>
    <g
      id="gLabels"
      pointer-events="none"
    ></g>
    <g
      id="gSystemTags"
      pointer-events="none"
    ></g>
    <g
      id="gDims"
      pointer-events="none"
    ></g>
    <g
      id="gMeasure"
      pointer-events="none"
    ></g>
    <g
      id="gAreaDraft"
      pointer-events="none"
    ></g>
    <g
      id="gWallDraft"
      pointer-events="none"
    ></g>
    <g
      id="gSnapGuides"
      pointer-events="none"
    ></g>
    <g
      id="gCollision"
      pointer-events="none"
    ></g>
    <g
      id="gDiagnostics"
      pointer-events="none"
    ></g>
    <g
      id="gNotes"
      pointer-events="none"
    ></g>
    <g id="gSel"></g>
    <g
      id="gFocus"
      pointer-events="none"
    ></g>
    <g id="gFloorOutline"></g>
  </svg>
</template>
<script setup lang="ts">
import { underlay, underlayScope } from '../services/underlayState.ts';
</script>
