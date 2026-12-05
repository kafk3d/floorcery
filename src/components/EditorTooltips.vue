<template>
  <Teleport to="body">
    <div
      v-if="open && label"
      :id="tooltipId"
      ref="floating"
      role="tooltip"
      :style="floatingStyles"
      class="pointer-events-none z-[200000] max-w-[min(280px,calc(100vw-16px))] rounded-md bg-ink px-2 py-1 text-center text-xs leading-relaxed font-medium text-paper shadow-float"
    >
      {{ label }}
    </div>
  </Teleport>
</template>
<script setup>
import { nextTick, onMounted, onUnmounted, ref, shallowRef, useId, watch } from 'vue';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue';
import { localeState } from '../i18n/index.js';

const reference = shallowRef(null),
  floating = ref(null),
  open = ref(false),
  label = ref(''),
  placement = ref('bottom');
const tooltipId = useId();
let timer;
const { floatingStyles } = useFloating(reference, floating, {
  placement,
  strategy: 'fixed',
  middleware: [offset(8), flip(), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate,
});
function trigger(target) {
  const button = target instanceof Element ? target.closest('button,[role="tab"]') : null;
  return button &&
    !button.hasAttribute('data-tooltip-disabled') &&
    (button.hasAttribute('data-icon') || button.querySelector('svg'))
    ? button
    : null;
}
function close() {
  clearTimeout(timer);
  open.value = false;
  const node = reference.value;
  if (node) {
    const ids = (node.getAttribute('aria-describedby') || '')
      .split(' ')
      .filter((id) => id && id !== tooltipId);
    if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
    else node.removeAttribute('aria-describedby');
  }
  reference.value = null;
}
function refreshLabel() {
  const node = reference.value;
  if (!node?.isConnected) {
    close();
    return;
  }
  label.value =
    node.getAttribute('aria-label') ||
    node.textContent.replace(/\s+/g, ' ').trim() ||
    node.getAttribute('title') ||
    '';
}
const normalize = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
function visibleText(node) {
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
function show(node, delay) {
  if (reference.value === node && open.value) return;
  close();
  reference.value = node;
  timer = setTimeout(() => {
    if (reference.value !== node || !node.isConnected) return;
    refreshLabel();
    if (normalize(visibleText(node)) === normalize(label.value)) {
      reference.value = null;
      return;
    }
    placement.value = node.dataset.tooltipPlacement || 'bottom';
    node.removeAttribute('title');
    open.value = !!label.value;
    if (open.value) {
      const ids = new Set((node.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(tooltipId);
      node.setAttribute('aria-describedby', [...ids].join(' '));
    }
  }, delay);
}
function pointerOver(event) {
  if (event.pointerType === 'touch') return;
  const node = trigger(event.target);
  if (node && !node.contains(event.relatedTarget)) show(node, 350);
}
function pointerOut(event) {
  const node = reference.value;
  if (node && !node.contains(event.relatedTarget) && !node.matches(':focus-visible')) close();
}
function focusIn(event) {
  const node = trigger(event.target);
  if (node?.matches(':focus-visible')) show(node, 0);
}
function focusOut(event) {
  if (reference.value && !reference.value.contains(event.relatedTarget)) close();
}
function keydown(event) {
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
});
onUnmounted(() => {
  close();
  document.removeEventListener('pointerover', pointerOver);
  document.removeEventListener('pointerout', pointerOut);
  document.removeEventListener('focusin', focusIn);
  document.removeEventListener('focusout', focusOut);
  document.removeEventListener('pointerdown', close, true);
  document.removeEventListener('keydown', keydown);
});
</script>
