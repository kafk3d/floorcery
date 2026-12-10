<template>
  <footer
    class="col-span-full flex min-w-0 items-center gap-4 overflow-hidden border-t border-line bg-paper px-3 font-mono text-[11px] whitespace-nowrap text-faint tabular-nums max-sm:gap-3 max-sm:px-2 [&_b]:font-normal [&_b]:text-graphite"
  >
    <div
      id="statusHost"
      class="flex min-w-0 shrink-0 items-center font-sans empty:hidden"
    ></div>
    <span class="only2d in-[body.m3d]:hidden! max-sm:hidden">
      X
      <b id="cx">—</b>
    </span>
    <span class="only2d in-[body.m3d]:hidden! max-sm:hidden">
      Y
      <b id="cy">—</b>
    </span>
    <span class="only2d in-[body.m3d]:hidden!">
      <span
        data-en="Scale"
        class="me-1"
      >
        {{ $t('ui.editor.scale') }}
      </span>
      <b id="ratio">—</b>
    </span>
    <span
      id="hover"
      class="only2d font-sans in-[body.m3d]:hidden!"
    ></span>
    <span class="spacer flex-1"></span>
    <span
      id="tip"
      class="min-w-0 truncate font-sans text-[11.5px] text-mute"
    ></span>
  </footer>
</template>
