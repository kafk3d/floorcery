import { h, render } from 'vue';
import SelectMenu from './SelectMenu.vue';
import ColorField from './ColorField.vue';

function enhance(select: HTMLSelectElement): void {
  select.dataset.enhanced = '';
  select.hidden = true;
  const host = document.createElement('span');
  host.dataset.selectHost = '';
  host.className = 'contents';
  select.before(host);
  const options = [...select.options].map((option) => ({
    value: option.value,
    label: (option.textContent as string).trim(),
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
        'onUpdate:modelValue': (value: string) => {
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
function colorLabel(input: HTMLInputElement): string {
  if (input.getAttribute('aria-label')) return input.getAttribute('aria-label') as string;
  const label = input.closest('label');
  if (!label) return '';
  return [...label.childNodes]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.textContent)
    .join(' ')
    .trim();
}
function enhanceColor(input: HTMLInputElement): void {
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
        onSave: (value: string) => {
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
export function enhanceSelects(root: ParentNode): void {
  for (const select of root.querySelectorAll<HTMLSelectElement>(
    'select[data-enhance]:not([data-enhanced])',
  ))
    enhance(select);
  for (const input of root.querySelectorAll<HTMLInputElement>(
    'input[type="color"]:not([data-enhanced])',
  ))
    enhanceColor(input);
}
export function observeSelects(root: ParentNode & Node): MutationObserver {
  enhanceSelects(root);
  const observer = new MutationObserver((records: MutationRecord[]) => {
    for (const record of records)
      for (const node of record.removedNodes)
        if (node.nodeType === 1)
          for (const host of [
            ...((node as Element).matches('[data-select-host]') ? [node as Element] : []),
            ...(node as Element).querySelectorAll('[data-select-host]'),
          ])
            render(null, host);
    enhanceSelects(root);
  });
  observer.observe(root, { childList: true, subtree: true });
  return observer;
}
