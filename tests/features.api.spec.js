import { test, expect } from '@playwright/test';
import { register, availableSlots, releaseActive, cancelBookings, windowFromNow } from './helpers.js';
import { execFileSync } from 'node:child_process';

test('vehicle garage enforces ownership, normalizes plates, and keeps one default', async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  try {
    await register(owner, 'garage-owner'); await register(other, 'garage-other');
    const first = await owner.post('/api/vehicles', { data: { label: 'Daily drive', plate: ' abc 11 ', type: 'electric' } });
    expect(first.status()).toBe(201);
    const { vehicle } = await first.json();
    expect(vehicle).toMatchObject({ plate: 'ABC 11', isDefault: true });
    expect((await owner.post('/api/vehicles', { data: { label: 'Duplicate', plate: 'abc 11' } })).status()).toBe(409);
    const second = await owner.post('/api/vehicles', { data: { label: 'Weekend car', plate: 'WEEK 22', isDefault: true } });
    const secondVehicle = (await second.json()).vehicle;
    expect((await other.delete(`/api/vehicles/${vehicle.id}`)).status()).toBe(404);
    expect((await other.put(`/api/vehicles/${vehicle.id}`, { data: { label: 'Hijack', plate: 'BAD 123' } })).status()).toBe(404);
    const { vehicles } = await (await owner.get('/api/vehicles')).json();
    expect(vehicles.filter((vehicle) => vehicle.isDefault)).toHaveLength(1);
    expect(vehicles.find((vehicle) => vehicle.isDefault).id).toBe(secondVehicle.id);
    expect((await owner.delete(`/api/vehicles/${secondVehicle.id}`)).ok()).toBeTruthy();
    expect((await (await owner.get('/api/vehicles')).json()).vehicles[0].isDefault).toBe(true);
  } finally { await owner.dispose(); await other.dispose(); }
});

test('overlapping future bookings and parking extensions are blocked, adjacent bookings work', async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  try {
    await register(owner, 'planning-owner'); await register(other, 'planning-other');
    const [slot, secondSlot] = await availableSlots(owner);
    const window = windowFromNow(120, 60);
    const response = await owner.post('/api/bookings', { data: { slotId: slot.id, vehiclePlate: 'PLAN 11', ...window } });
    expect(response.status()).toBe(201);
    const { booking } = await response.json();
    expect((await other.post('/api/bookings', { data: { slotId: slot.id, vehiclePlate: 'OTHER 22', ...window } })).status()).toBe(409);
    expect((await owner.post('/api/bookings', { data: { slotId: secondSlot.id, vehiclePlate: 'PLAN 11', ...window } })).status()).toBe(409);
    const adjacent = { startsAt: window.endsAt, endsAt: new Date(new Date(window.endsAt).getTime() + 3600000).toISOString() };
    expect((await other.post('/api/bookings', { data: { slotId: slot.id, vehiclePlate: 'OTHER 22', ...adjacent } })).status()).toBe(201);
    expect((await other.post(`/api/bookings/${booking.id}/cancel`)).status()).toBe(404);
    expect((await owner.post(`/api/bookings/${booking.id}/check-in`)).status()).toBe(409);
    const available = await (await other.get(`/api/availability?${new URLSearchParams(window)}`)).json();
    expect(available.slots.find((item) => item.id === slot.id).status).toBe('unavailable');
    expect((await other.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'OTHER 22', durationMinutes: 240 } })).status()).toBe(409);
    const parking = await other.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'OTHER 22', durationMinutes: 60 } });
    expect(parking.status()).toBe(201);
    const { reservation } = await parking.json();
    expect((await other.post(`/api/reservations/${reservation.id}/extend`, { data: { durationMinutes: 120 } })).status()).toBe(409);
    expect((await owner.post(`/api/reservations/${reservation.id}/extend`, { data: { durationMinutes: 30 } })).status()).toBe(404);
    await other.post(`/api/reservations/${reservation.id}/release`);
    await owner.post(`/api/bookings/${booking.id}/cancel`);
    expect((await owner.post(`/api/bookings/${booking.id}/check-in`)).status()).toBe(409);
  } finally {
    await releaseActive(owner); await releaseActive(other); await cancelBookings(owner); await cancelBookings(other);
    await owner.dispose(); await other.dispose();
  }
});

test('concurrent booking requests for the same interval have one winner', async ({ playwright, baseURL }) => {
  const drivers = await Promise.all([0, 1].map(() => playwright.request.newContext({ baseURL })));
  try {
    await Promise.all(drivers.map((driver, index) => register(driver, `booking-race-${index}`)));
    const [slot] = await availableSlots(drivers[0]);
    const window = windowFromNow(300, 60);
    const results = await Promise.all(drivers.map((driver, index) => driver.post('/api/bookings', { data: { slotId: slot.id, vehiclePlate: `BOOK ${index}`, ...window } })));
    expect(results.map((response) => response.status()).sort()).toEqual([201, 409]);
  } finally { await Promise.all(drivers.map(cancelBookings)); await Promise.all(drivers.map((driver) => driver.dispose())); }
});

test('arriving driver checks in once and cannot claim an occupied or cancelled space', async ({ playwright, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_CONTAINER, 'Use npm run test:fresh for controlled arrival-time fixtures.');
  const owner = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  try {
    await register(owner, 'check-in'); await register(other, 'overstay');
    const [slot] = await availableSlots(owner);
    const response = await owner.post('/api/bookings', { data: { slotId: slot.id, vehiclePlate: 'ARRIVE 11', ...windowFromNow(120, 60) } });
    expect(response.status()).toBe(201);
    const { booking } = await response.json();
    const occupied = await other.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'OVERSTAY 1', durationMinutes: 30 } });
    expect(occupied.status()).toBe(201);
    execFileSync('docker', ['exec', process.env.TEST_DATABASE_CONTAINER, 'psql', '-U', process.env.POSTGRES_USER || 'parking', '-d', process.env.POSTGRES_DB || 'parking', '-v', 'ON_ERROR_STOP=1', '-c',
      `UPDATE bookings SET starts_at = NOW() - INTERVAL '5 minutes', ends_at = NOW() + INTERVAL '1 hour' WHERE id = ${booking.id}`], { stdio: 'pipe' });
    expect((await owner.post(`/api/bookings/${booking.id}/check-in`)).status()).toBe(409);
    await releaseActive(other);
    const currentSlots = await (await owner.get('/api/slots')).json();
    expect(currentSlots.slots.find((item) => item.id === slot.id).status).toBe('reserved');
    const checkIn = await owner.post(`/api/bookings/${booking.id}/check-in`);
    expect(checkIn.ok()).toBeTruthy();
    const { reservation } = await checkIn.json();
    const repeated = await owner.post(`/api/bookings/${booking.id}/check-in`);
    expect((await repeated.json()).reservation.id).toBe(reservation.id);
    expect((await owner.post(`/api/bookings/${booking.id}/cancel`)).status()).toBe(409);
    expect((await (await owner.get('/api/reservations?status=active')).json()).total).toBe(1);
  } finally {
    await releaseActive(owner); await releaseActive(other); await cancelBookings(owner); await cancelBookings(other);
    await owner.dispose(); await other.dispose();
  }
});

test('profile and password updates require proof and revoke other sessions', async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const otherDevice = await playwright.request.newContext({ baseURL });
  try {
    const account = await register(owner, 'profile');
    expect((await otherDevice.post('/api/auth/login', { data: account })).ok()).toBeTruthy();
    const email = `updated-${account.email}`;
    expect((await owner.put('/api/account', { data: { name: 'Updated Driver', email } })).status()).toBe(400);
    const update = await owner.put('/api/account', { data: { name: 'Updated Driver', email, currentPassword: account.password } });
    expect(update.ok()).toBeTruthy();
    expect((await update.json()).user.name).toBe('Updated Driver');
    expect((await owner.post('/api/account/password', { data: { currentPassword: 'wrong-password', password: 'new-password-123!' } })).status()).toBe(400);
    expect((await owner.post('/api/account/password', { data: { currentPassword: account.password, password: 'new-password-123!' } })).ok()).toBeTruthy();
    expect((await (await otherDevice.get('/api/auth/me')).json()).user).toBeNull();
    expect((await (await owner.get('/api/auth/me')).json()).user.email).toBe(email);
    const inbox = await (await owner.get('/api/notifications')).json();
    expect(inbox.notifications.some((item) => item.title === 'Password updated')).toBeTruthy();
    expect((await owner.post('/api/notifications/read')).ok()).toBeTruthy();
    expect((await (await owner.get('/api/notifications')).json()).unread).toBe(0);
  } finally { await owner.dispose(); await otherDevice.dispose(); }
});

test('history search, pagination, and CSV export only include the current driver', async ({ request }) => {
  await register(request, 'history');
  try {
    const [slot] = await availableSlots(request);
    const response = await request.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'SEARCH 01', durationMinutes: 30 } });
    const { reservation } = await response.json();
    expect((await request.post(`/api/reservations/${reservation.id}/extend`, { data: { durationMinutes: 60 } })).ok()).toBeTruthy();
    await request.post(`/api/reservations/${reservation.id}/release`);
    const history = await (await request.get('/api/reservations?search=SEARCH&status=completed&limit=1&offset=0')).json();
    expect(history.total).toBe(1); expect(history.reservations).toHaveLength(1);
    expect((await (await request.get('/api/reservations?search=UNKNOWN')).json()).total).toBe(0);
    expect((await request.get('/api/reservations?limit=NaN')).status()).toBe(400);
    const csv = await request.get('/api/reservations/export');
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(await csv.text()).toContain('SEARCH 01');
    expect(await csv.text()).toContain('Completed');
  } finally { await releaseActive(request); }
});

test('administrators can manage maintenance, end sessions with notifications, and assign roles', async ({ playwright, baseURL }) => {
  test.skip(!process.env.TEST_ADMIN_STATE, 'Run against a fresh test database or provide TEST_ADMIN_EMAIL/TEST_ADMIN_PASSWORD.');
  const admin = await playwright.request.newContext({ baseURL, storageState: JSON.parse(process.env.TEST_ADMIN_STATE) });
  const driver = await playwright.request.newContext({ baseURL });
  let slot;
  try {
    const account = await register(driver, 'admin-driver');
    expect((await driver.get('/api/admin/overview')).status()).toBe(403);
    const overview = await admin.get('/api/admin/overview');
    expect(overview.ok()).toBeTruthy(); expect((await overview.json()).daily).toHaveLength(7);
    [slot] = await availableSlots(admin);
    const closed = await admin.put(`/api/admin/slots/${slot.id}`, { data: { type: slot.type, enabled: false, maintenanceNote: 'Test maintenance' } });
    expect(closed.ok()).toBeTruthy();
    expect((await driver.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'ADMIN 01' } })).status()).toBe(409);
    expect((await (await driver.get('/api/slots')).json()).slots.find((item) => item.id === slot.id).status).toBe('maintenance');
    await admin.put(`/api/admin/slots/${slot.id}`, { data: { type: slot.type, enabled: true } });
    const response = await driver.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'ADMIN 01' } });
    expect(response.status()).toBe(201);
    const { reservation } = await response.json();
    expect((await admin.put(`/api/admin/slots/${slot.id}`, { data: { type: slot.type, enabled: false } })).status()).toBe(409);
    const released = await admin.post(`/api/admin/reservations/${reservation.id}/release`, { data: { reason: 'Vehicle departed; tested assistance' } });
    expect(released.ok()).toBeTruthy(); expect((await released.json()).reservation.endReason).toBe('admin');
    expect((await (await driver.get('/api/notifications')).json()).notifications.some((item) => item.title.includes('administrator'))).toBeTruthy();
    expect((await admin.put(`/api/admin/users/${account.user.id}/role`, { data: { role: 'admin' } })).ok()).toBeTruthy();
    expect((await driver.get('/api/admin/overview')).ok()).toBeTruthy();
    await admin.put(`/api/admin/users/${account.user.id}/role`, { data: { role: 'driver' } });
    expect((await driver.get('/api/admin/overview')).status()).toBe(403);
    const self = (await (await admin.get('/api/auth/me')).json()).user;
    expect((await admin.put(`/api/admin/users/${self.id}/role`, { data: { role: 'driver' } })).status()).toBe(409);
    expect((await (await admin.get('/api/admin/overview')).json()).events.some((event) => event.action === 'session.released')).toBeTruthy();
  } finally {
    await releaseActive(driver);
    if (slot) await admin.put(`/api/admin/slots/${slot.id}`, { data: { type: slot.type, enabled: true } });
    await admin.dispose(); await driver.dispose();
  }
});
