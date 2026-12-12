import { test, expect } from '@playwright/test';
import { register, availableSlots, cancelBookings, releaseActive } from './helpers.js';

test('saved vehicle, future booking cancellation, inbox, and account settings work together', async ({ page }) => {
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  await register(page.request, 'features-ui');
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'My vehicles', exact: true }).click();
    await page.getByRole('button', { name: 'Add vehicle', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Vehicle name', { exact: true }).fill('My electric car');
    await dialog.getByLabel('Vehicle plate', { exact: true }).fill('GARAGE 12');
    await dialog.getByRole('combobox', { name: 'Vehicle type', exact: true }).selectOption('electric');
    await dialog.getByRole('button', { name: 'Save vehicle' }).click();
    await expect(page.getByRole('heading', { name: 'My electric car' })).toBeVisible();
    await page.getByRole('button', { name: 'Book ahead', exact: true }).click();
    await expect(page.getByLabel('Vehicle plate', { exact: true })).toHaveValue('GARAGE 12');
    await page.getByRole('button', { name: 'Find available spaces' }).click();
    await page.locator('.booking-space').first().click();
    await page.getByRole('button', { name: 'Review booking' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByText('confirmed', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel booking', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking', exact: true }).click();
    await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(page.getByRole('dialog').getByText('Upcoming parking confirmed', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await page.getByRole('button', { name: 'My account', exact: true }).click();
    await page.getByLabel('Full name', { exact: true }).fill('Updated UI Driver');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByRole('button', { name: 'Updated UI Driver', exact: true })).toBeVisible();
    for (const name of ['My vehicles', 'Book ahead', 'My account', 'My activity']) {
      await page.getByRole('button', { name, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `Overflow on ${name}`).toBe(false);
    }
    expect(errors).toEqual([]);
  } finally { await cancelBookings(page.request).catch(() => {}); await releaseActive(page.request).catch(() => {}); }
});

test('admin interface manages a space and keeps mobile pages within the viewport', async ({ page }) => {
  test.skip(!process.env.TEST_ADMIN_STATE, 'Requires an admin test session.');
  await page.context().addCookies(JSON.parse(process.env.TEST_ADMIN_STATE).cookies);
  const [slot] = await availableSlots(page.request);
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Lot management', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Keep things moving.' })).toBeVisible();
    const space = page.locator('.admin-space').filter({ has: page.getByText(slot.code, { exact: true }) });
    await space.click();
    await page.getByRole('dialog').getByLabel('Open for parking').uncheck();
    await page.getByRole('dialog').getByLabel('Maintenance note').fill('UI maintenance check');
    await page.getByRole('dialog').getByRole('button', { name: 'Save space' }).click();
    await expect(space).toContainText('maintenance');
    await space.click();
    await page.getByRole('dialog').getByLabel('Open for parking').check();
    await page.getByRole('dialog').getByRole('button', { name: 'Save space' }).click();
    await expect(space).toContainText('available');
    for (const tab of ['Active sessions', 'Upcoming bookings', 'Accounts', 'Audit log']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    }
    await page.setViewportSize({ width: 320, height: 800 });
    for (const name of ['Overview', 'Book ahead', 'My activity', 'My vehicles', 'My account', 'Lot management']) {
      await page.getByRole('button', { name, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), `Admin overflow on ${name} at 320px`).toBe(false);
    }
  } finally { await page.request.put(`/api/admin/slots/${slot.id}`, { data: { type: slot.type, enabled: true } }).catch(() => {}); }
});
