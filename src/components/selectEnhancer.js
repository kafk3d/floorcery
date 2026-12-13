import { h, render } from 'vue';
import SelectMenu from './SelectMenu.vue';
import ColorField from './ColorField.vue';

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
function colorLabel(input) {
  if (input.getAttribute('aria-label')) return input.getAttribute('aria-label');
  const label = input.closest('label');
  if (!label) return '';
  return [...label.childNodes]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.textContent)
    .join(' ')
    .trim();
}
function enhanceColor(input) {
  input.dataset.enhanced = '';
  input.hidden = true;
  const host = document.createElement('span');
  host.dataset.selectHost = '';
  host.className = 'contents';
  input.before(host);
  const mount = () =>
    render(
      h(ColorField, {
        label: colorLabel(input),
        color: input.value,
        palette: true,
        disabled: input.disabled,
        onSave: (value) => {
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          if (input.isConnected) mount();
        },
      }),
      host,
    );
  mount();
}
export function enhanceSelects(root) {
  for (const select of root.querySelectorAll('select[data-enhance]:not([data-enhanced])'))
    enhance(select);
  for (const input of root.querySelectorAll('input[type="color"]:not([data-enhanced])'))
    enhanceColor(input);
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
