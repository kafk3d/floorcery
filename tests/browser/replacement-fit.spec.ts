import { expect, test } from '@playwright/test';

test('the dishwasher example updates as measured and a real fit check saves as a planned note', async ({
  page,
}) => {
  await page.goto('/?fit=example');
  const panel = page.getByTestId('replacement-fit');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('fit-result-0')).toContainText('Too little space');
  await expect(panel.getByTestId('fit-result-1')).toContainText('Measure or check');
  await panel.getByTestId('fit-opening-front').fill('630');
  await expect(panel.getByTestId('fit-result-1')).toContainText('Entered dimensions fit');
  await expect(panel.getByTestId('fit-result-0')).toContainText('Too little space');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download fit check' }).click();
  expect((await download).suggestedFilename()).toBe('floorcery-fit-check.txt');
  await panel.getByRole('button', { name: 'Check my space' }).click();
  await expect(panel.getByTestId('fit-opening-width')).toHaveValue('');
  await panel.getByTestId('fit-opening-width').fill('598');
  await panel.getByTestId('fit-option-0-width').fill('595');
  await panel.getByTestId('fit-model-0').fill('Kitchen model 020');
  await panel.getByTestId('fit-manual-0').fill('Installation guide, page 6');
  await panel.getByTestId('fit-save').click();
  await expect(panel.getByRole('status')).toContainText('Saved as a planned note');
  await expect(panel.getByTestId('fit-save')).toBeDisabled();
  await page.locator('#homeRecordToggle').click();
  await expect(
    page.getByText('Installation guide, page 6', { exact: false }).first(),
  ).toBeVisible();
});
