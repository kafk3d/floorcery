import type { Locator } from '@playwright/test';

export async function choose(combobox: Locator, value: string): Promise<void> {
  await combobox.click();
  const list = combobox.page().locator(`[id="${await combobox.getAttribute('aria-controls')}"]`);
  await list.locator(`[role="option"][data-value="${value}"]`).click();
}
