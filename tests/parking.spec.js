import { test, expect } from '@playwright/test';
import { availableSlots, newAccount, register, releaseActive } from './helpers.js';

test('driver can register, filter spaces, reserve, reload, release, and see history', async ({ page }) => {
  const account = newAccount('browser');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Find your spot.' })).toBeVisible();
    await expect(page.getByText('Live availability', { exact: true })).toBeVisible();
    await expect(page.locator('[data-testid^="slot-"]')).toHaveCount(24);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Create account', exact: true }).click();
    await dialog.getByLabel('Full name').fill(account.name);
    await dialog.getByLabel('Email address').fill(account.email);
    await dialog.getByLabel('Password', { exact: true }).fill(account.password);
    await dialog.getByRole('button', { name: 'Create my account' }).click();
    await expect(dialog).not.toBeVisible();

    await page.getByRole('button', { name: 'Zone A', exact: true }).click();
    await expect(page.locator('[data-testid^="slot-"]')).toHaveCount(8);
    await page.getByLabel('Space type', { exact: true }).selectOption('electric');
    await expect(page.getByRole('heading', { name: 'No spaces of this type here' })).toBeVisible();
    await page.getByRole('button', { name: 'Zone B', exact: true }).click();
    await expect(page.locator('[data-testid^="slot-"]')).toHaveCount(2);
    await page.getByLabel('Space type', { exact: true }).selectOption('all');
    await page.getByRole('button', { name: 'All zones', exact: true }).click();
    const [slot] = await availableSlots(page.request);
    await page.getByTestId(`slot-${slot.code}`).click();
    await page.getByLabel('Vehicle plate', { exact: true }).fill('UI 1234');
    await page.getByRole('button', { name: 'Reserve this space' }).click();
    await expect(page.getByRole('heading', { name: 'Your space, secured.' })).toBeVisible();
    await expect(page.getByTestId(`slot-${slot.code}`)).toContainText('YOURS');
    await page.getByRole('button', { name: 'Stay an extra hour' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Extend by one hour' }).click();
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your space, secured.' })).toBeVisible();
    await page.getByRole('button', { name: 'Release my space' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Yes, release space' }).click();
    await expect(page.getByRole('heading', { name: 'Make it your space.' })).toBeVisible();
    await expect(page.getByTestId(`slot-${slot.code}`)).toBeEnabled();
    await page.getByRole('button', { name: 'My activity' }).click();
    await expect(page.getByRole('cell', { name: 'UI 1234', exact: true })).toBeVisible();
    await expect(page.getByRole('table').getByText('Completed', { exact: true })).toBeVisible();
    await page.getByRole('combobox', { name: 'History status' }).selectOption('completed');
    await page.getByRole('textbox', { name: 'Search history' }).fill('UI 1234');
    await expect(page.getByRole('cell', { name: 'UI 1234', exact: true })).toBeVisible();
    const downloaded = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export CSV' }).click();
    expect((await downloaded).suggestedFilename()).toBe('parkside-parking-history.csv');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    expect(errors).toEqual([]);
  } finally { await releaseActive(page.request).catch(() => {}); }
});

test('another browser sees reservations and releases through automatic refresh', async ({ page, playwright, baseURL }) => {
  const driver = await playwright.request.newContext({ baseURL });
  try {
    await register(driver, 'live-driver');
    await page.goto('/');
    await expect(page.getByText('Live availability', { exact: true })).toBeVisible();
    const [slot] = await availableSlots(driver);
    await expect(page.getByTestId(`slot-${slot.code}`)).toBeEnabled();
    const response = await driver.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'LIVE 123' } });
    expect(response.status()).toBe(201);
    const { reservation } = await response.json();
    await expect(page.getByTestId(`slot-${slot.code}`)).toBeDisabled();
    await driver.post(`/api/reservations/${reservation.id}/release`);
    await expect(page.getByTestId(`slot-${slot.code}`)).toBeEnabled();
  } finally { await releaseActive(driver); await driver.dispose(); }
});

test('sign-in dialog supports keyboard dismissal and keeps keyboard focus inside', async ({ page }) => {
  await page.goto('/');
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await signIn.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Email address')).toBeFocused();
  for (let index = 0; index < 12; index += 1) await page.keyboard.press('Tab');
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(signIn).toBeFocused();
});
