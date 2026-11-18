import { expect, test } from '@playwright/test';

test('sample week switches with the keyboard on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/autopost');
  const week = page.getByRole('region', { name: 'Schedule' });
  await expect(week.getByText('Breakfast pancakes')).toBeVisible();
  const day = week.getByRole('button', { name: 'Tuesday' });
  await day.focus();
  await page.keyboard.press('Enter');
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await expect(week.getByText('Morning on the lake')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('support keeps the draft after a failure and acknowledges only a successful retry', async ({ page }) => {
  await page.goto('/support');
  const message = 'A local browser test for support.';
  await page.getByRole('textbox', { name: 'Your reply email' }).fill('browser-test@example.com');
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(message);
  let attempts = 0;
  await page.route('**/api/contact', async route => {
    attempts++;
    expect(route.request().postDataJSON()).toMatchObject({ product: 'autopost', message });
    await route.fulfill({ status: attempts === 1 ? 503 : 200, json: attempts === 1 ? { error: 'Unavailable' } : { success: true } });
  });
  const send = page.getByRole('button', { name: 'Send message' });
  await send.click();
  await expect(page.getByRole('alert').filter({ hasText: 'try again' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(message);
  await send.click();
  await expect(page.getByRole('heading', { name: 'Message received' })).toBeFocused();
  await expect(page.getByText('browser-test@example.com', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Write another message' }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply email' })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeEmpty();
  expect(attempts).toBe(2);
});
