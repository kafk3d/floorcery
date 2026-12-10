export async function choose(combobox, value) {
  await combobox.click();
  const list = combobox.page().locator(`[id="${await combobox.getAttribute('aria-controls')}"]`);
  await list.locator(`[role="option"][data-value="${value}"]`).click();
}
