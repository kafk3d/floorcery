<template>
  <footer
    class="col-span-full flex items-center gap-4 overflow-hidden border-t border-line bg-paper px-3 font-mono text-[11px] whitespace-nowrap text-faint tabular-nums [&_b]:font-normal [&_b]:text-graphite"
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
      class="only2d font-sans in-[body.m3d]:hidden!"
    ></span>
    <span class="spacer flex-1"></span>
    <span
      id="tip"
      class="truncate font-sans text-[11.5px] text-mute"
    ></span>
  </footer>
</template>
