<template>
  <footer
    class="col-span-full flex items-center gap-4 overflow-hidden border-t border-zinc-200 bg-white px-4 text-xs whitespace-nowrap text-zinc-500 [&_b]:font-medium [&_b]:text-zinc-700"
  >
    <span class="only2d in-[body.m3d]:hidden!">
      X
      <b id="cx">—</b>
    </span>
    <span class="only2d in-[body.m3d]:hidden!">
      Y
      <b id="cy">—</b>
    </span>
    <span class="only2d in-[body.m3d]:hidden!">
      <span data-en="Scale">{{ $t('ui.editor.scale') }}</span>
      <b id="ratio">—</b>
    </span>
    <span
      id="hover"
      class="only2d in-[body.m3d]:hidden!"
    ></span>
    <span class="spacer flex-1"></span>
    <span
      id="tip"
      class="truncate"
    ></span>
  </footer>
</template>
