import { h, render } from 'vue';
import SelectMenu from './SelectMenu.vue';

function enhance(select) {
  select.dataset.enhanced = '';
  select.hidden = true;
  const host = document.createElement('span');
  host.dataset.selectHost = '';
  host.className = 'contents';
  select.before(host);
  const options = [...select.options].map((option) => ({
    value: option.value,
    label: option.textContent.trim(),
    disabled: option.disabled,
  }));
  const mount = () =>
    render(
      h(SelectMenu, {
        modelValue: select.value,
        options,
        id: select.id ? `${select.id}Menu` : undefined,
        label: select.getAttribute('aria-label') || '',
        disabled: select.disabled,
        'onUpdate:modelValue': (value) => {
          select.value = value;
          select.dispatchEvent(new Event('input', { bubbles: true }));
          select.dispatchEvent(new Event('change', { bubbles: true }));
          if (select.isConnected) mount();
        },
      }),
      host,
    );
  mount();
}
export function enhanceSelects(root) {
  for (const select of root.querySelectorAll('select[data-enhance]:not([data-enhanced])'))
    enhance(select);
}
export function observeSelects(root) {
  enhanceSelects(root);
  const observer = new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.removedNodes)
        if (node.nodeType === 1)
          for (const host of [
            ...(node.matches('[data-select-host]') ? [node] : []),
            ...node.querySelectorAll('[data-select-host]'),
          ])
            render(null, host);
    enhanceSelects(root);
  });
  observer.observe(root, { childList: true, subtree: true });
  return observer;
}
