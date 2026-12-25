<template>
  <Teleport to="body">
    <div
      v-if="open && label"
      :id="tooltipId"
      ref="floating"
      role="tooltip"
      :style="floatingStyles"
      data-layer="tooltip"
      class="pointer-events-none z-[80] max-w-[min(240px,calc(100vw-16px))] rounded-md bg-ink px-2 py-1 text-center text-[12px] leading-snug font-medium text-balance text-paper shadow-float"
    >
      {{ label }}
    </div>
  </Teleport>
</template>
<script setup lang="ts">
import type { Placement } from '@floating-ui/vue';
import { nextTick, onMounted, onUnmounted, ref, shallowRef, useId, watch } from 'vue';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue';
import { localeState } from '../i18n/index.ts';

const reference = shallowRef<HTMLElement | null>(null),
  floating = ref<HTMLElement | null>(null),
  open = ref(false),
  label = ref(''),
  placement = ref<Placement>('bottom');
const tooltipId = useId();
let timer: ReturnType<typeof setTimeout> | undefined;
const { floatingStyles } = useFloating(reference, floating, {
  placement,
  strategy: 'fixed',
  middleware: [offset(8), flip(), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate,
});
function truncated(node: HTMLElement): boolean {
  return [node, ...node.querySelectorAll<HTMLElement>('span, b')].some(
    (element) => element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0,
  );
}
function trigger(target: EventTarget | null): HTMLElement | null {
  const button =
    target instanceof Element ? target.closest<HTMLElement>('button,[role="tab"]') : null;
  return button &&
    !button.hasAttribute('data-tooltip-disabled') &&
    (button.hasAttribute('data-icon') || button.querySelector('svg') || truncated(button))
    ? button
    : null;
}
function close(): void {
  clearTimeout(timer);
  open.value = false;
  const node = reference.value;
  if (node) {
    const ids = (node.getAttribute('aria-describedby') || '')
      .split(' ')
      .filter((id: string) => id && id !== tooltipId);
    if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
    else node.removeAttribute('aria-describedby');
  }
  reference.value = null;
}
function refreshLabel(): void {
  const node = reference.value;
  if (!node?.isConnected) {
    close();
    return;
  }
  label.value =
    node.getAttribute('aria-label') ||
    (node.textContent as string).replace(/\s+/g, ' ').trim() ||
    node.getAttribute('title') ||
    '';
}
const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();
function visibleText(node: Node): string {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let text = '';
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (!parent || parent.closest('.sr-only')) continue;
    const style = getComputedStyle(parent);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      !parent.getClientRects().length
    )
      continue;
    text += ` ${walker.currentNode.textContent}`;
  }
  return text;
}
function show(node: HTMLElement, delay: number): void {
  if (reference.value === node && open.value) return;
  close();
  reference.value = node;
  timer = setTimeout(() => {
    if (reference.value !== node || !node.isConnected) return;
    refreshLabel();
    if (!truncated(node) && normalize(visibleText(node)) === normalize(label.value)) {
      reference.value = null;
      return;
    }
    placement.value = (node.dataset.tooltipPlacement || 'bottom') as Placement;
    node.removeAttribute('title');
    open.value = !!label.value;
    if (open.value) {
      const ids = new Set((node.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(tooltipId);
      node.setAttribute('aria-describedby', [...ids].join(' '));
    }
  }, delay);
}
function pointerOver(event: PointerEvent): void {
  if (event.pointerType === 'touch') return;
  const node = trigger(event.target);
  if (node && !node.contains(event.relatedTarget as Node | null)) show(node, 450);
}
function pointerOut(event: PointerEvent): void {
  const node = reference.value;
  if (node && !node.contains(event.relatedTarget as Node | null) && !node.matches(':focus-visible'))
    close();
}
function focusIn(event: FocusEvent): void {
  const node = trigger(event.target);
  if (node?.matches(':focus-visible')) show(node, 0);
}
function focusOut(event: FocusEvent): void {
  if (reference.value && !reference.value.contains(event.relatedTarget as Node | null)) close();
}
function releasePointerFocus(event: MouseEvent): void {
  if (!event.detail) return;
  const button =
    event.target instanceof Element ? event.target.closest<HTMLElement>('button') : null;
  if (
    button &&
    button === document.activeElement &&
    button.closest('header, #stage, #fab') &&
    !button.matches('[aria-expanded], [aria-haspopup], [role="tab"]') &&
    !button.closest('[role="dialog"], [data-layer="panel"], [data-layer="popover"]')
  )
    button.blur();
}
function keydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') close();
}
watch(
  () => localeState.locale,
  () =>
    nextTick(() => {
      if (reference.value) refreshLabel();
    }),
);
onMounted(() => {
  document.addEventListener('pointerover', pointerOver);
  document.addEventListener('pointerout', pointerOut);
  document.addEventListener('focusin', focusIn);
  document.addEventListener('focusout', focusOut);
  document.addEventListener('pointerdown', close, true);
  document.addEventListener('keydown', keydown);
  document.addEventListener('click', releasePointerFocus);
});
onUnmounted(() => {
  close();
  document.removeEventListener('pointerover', pointerOver);
  document.removeEventListener('pointerout', pointerOut);
  document.removeEventListener('focusin', focusIn);
  document.removeEventListener('focusout', focusOut);
  document.removeEventListener('pointerdown', close, true);
  document.removeEventListener('keydown', keydown);
  document.removeEventListener('click', releasePointerFocus);
});
</script>
