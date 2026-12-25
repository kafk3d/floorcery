import type { Page } from '@playwright/test';

export async function newPlan(page: Page, templateId: string, name?: string): Promise<void> {
  await page.locator('#planSwitcher').click();
  await page.getByTestId('new-plan').click();
  const dialog = page.getByRole('dialog', { name: 'New plan' });
  await dialog.locator(`[data-template="${templateId}"]`).click();
  if (name) await dialog.getByLabel('Plan name').fill(name);
  await dialog.getByTestId('create-plan').click();
  await dialog.waitFor({ state: 'detached' });
}
