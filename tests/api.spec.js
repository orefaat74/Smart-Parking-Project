import { test, expect } from '@playwright/test';
import { availableSlots, newAccount, register, releaseActive } from './helpers.js';

test('fresh public API exposes seeded spaces and requires authentication for changes', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(await health.json()).toEqual({ status: 'ok', database: 'connected' });
  const response = await request.get('/api/slots');
  const { slots, summary } = await response.json();
  expect(slots).toHaveLength(24);
  expect(new Set(slots.map((slot) => slot.code)).size).toBe(24);
  expect(slots.filter((slot) => slot.type === 'accessible')).toHaveLength(2);
  expect(slots.filter((slot) => slot.type === 'electric')).toHaveLength(2);
  expect(summary.available + summary.occupied + summary.reserved + summary.maintenance).toBe(24);
  expect(slots.every((slot) => !('vehiclePlate' in slot) && !('userId' in slot))).toBeTruthy();
  expect((await request.post('/api/reservations', { data: { slotId: slots[0].id, vehiclePlate: 'TEST 01' } })).status()).toBe(401);
  expect((await request.get('/api/reservations')).status()).toBe(401);
});

test('account lifecycle validates input, normalizes email, and revokes sessions on logout', async ({ request }) => {
  const account = newAccount('account');
  expect((await request.post('/api/auth/register', { data: { ...account, password: 'short' } })).status()).toBe(400);
  const registered = await request.post('/api/auth/register', { data: { ...account, email: account.email.toUpperCase() } });
  expect(registered.status()).toBe(201);
  expect((await registered.json()).user.email).toBe(account.email);
  expect((await registered.json()).user).not.toHaveProperty('password_hash');
  const cookieHeader = registered.headers()['set-cookie'];
  expect(cookieHeader).toContain('HttpOnly');
  expect(cookieHeader).toContain('SameSite=Lax');
  const oldCookie = cookieHeader.split(';')[0];
  expect((await request.post('/api/auth/register', { data: account })).status()).toBe(409);
  expect((await request.post('/api/auth/logout')).ok()).toBeTruthy();
  expect((await (await request.get('/api/auth/me', { headers: { Cookie: oldCookie } })).json()).user).toBeNull();
  expect((await request.post('/api/auth/login', { data: { ...account, password: 'incorrect-password' } })).status()).toBe(401);
  expect((await request.post('/api/auth/login', { data: account })).ok()).toBeTruthy();
  expect((await (await request.get('/api/auth/me')).json()).user.email).toBe(account.email);
});

test('reservations enforce ownership, one space per user, release, history, and plate validation', async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  try {
    await register(owner, 'owner'); await register(other, 'other');
    const slots = await availableSlots(owner);
    expect((await owner.post('/api/reservations', { data: { slotId: slots[0].id, vehiclePlate: '<script>' } })).status()).toBe(400);
    expect((await owner.post('/api/reservations', { data: { slotId: 2147483647, vehiclePlate: 'ABC 01' } })).status()).toBe(404);
    const reserved = await owner.post('/api/reservations', { data: { slotId: slots[0].id, vehiclePlate: ' abc-123 ' } });
    expect(reserved.status()).toBe(201);
    const { reservation } = await reserved.json();
    expect(reservation.vehiclePlate).toBe('ABC-123');
    expect((await owner.post('/api/reservations', { data: { slotId: slots[1].id, vehiclePlate: 'ABC' } })).status()).toBe(409);
    expect((await other.post('/api/reservations', { data: { slotId: slots[0].id, vehiclePlate: 'OTHER' } })).status()).toBe(409);
    expect((await other.post(`/api/reservations/${reservation.id}/release`)).status()).toBe(404);
    const otherHistory = await (await other.get('/api/reservations')).json();
    expect(otherHistory.reservations).toHaveLength(0);
    const mine = (await (await owner.get('/api/slots')).json()).slots.find((slot) => slot.id === slots[0].id);
    expect(mine).toMatchObject({ status: 'occupied', isMine: true });
    expect((await owner.post(`/api/reservations/${reservation.id}/release`)).ok()).toBeTruthy();
    expect((await owner.post(`/api/reservations/${reservation.id}/release`)).ok()).toBeTruthy();
    const history = await (await owner.get('/api/reservations')).json();
    expect(history.reservations[0].releasedAt).toBeTruthy();
    expect((await availableSlots(other)).some((slot) => slot.id === slots[0].id)).toBeTruthy();
  } finally {
    await releaseActive(owner); await releaseActive(other);
    await owner.dispose(); await other.dispose();
  }
});

test('two drivers racing for one space produce exactly one successful reservation', async ({ playwright, baseURL }) => {
  const drivers = await Promise.all([0, 1].map(() => playwright.request.newContext({ baseURL })));
  try {
    await Promise.all(drivers.map((driver, index) => register(driver, `race-${index}`)));
    const [slot] = await availableSlots(drivers[0]);
    const responses = await Promise.all(drivers.map((driver, index) => driver.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: `RACE ${index}` } })));
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
    const activeCounts = await Promise.all(drivers.map(async (driver) => (await (await driver.get('/api/reservations')).json()).reservations.filter((item) => !item.releasedAt).length));
    expect(activeCounts.reduce((sum, count) => sum + count, 0)).toBe(1);
  } finally {
    await Promise.all(drivers.map(releaseActive));
    await Promise.all(drivers.map((driver) => driver.dispose()));
  }
});

test('one driver racing for two spaces can reserve only one', async ({ request }) => {
  await register(request, 'same-driver');
  try {
    const slots = (await availableSlots(request)).slice(0, 2);
    const responses = await Promise.all(slots.map((slot) => request.post('/api/reservations', { data: { slotId: slot.id, vehiclePlate: 'ONE CAR' } })));
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
  } finally { await releaseActive(request); }
});

test('state-changing endpoints reject cross-origin browser requests and malformed JSON', async ({ request, baseURL }) => {
  const account = newAccount('origin');
  expect((await request.post('/api/auth/register', { data: account, headers: { Origin: 'https://unrelated.example' } })).status()).toBe(403);
  expect((await request.post('/api/auth/register', { data: account, headers: { Origin: baseURL, 'Sec-Fetch-Site': 'cross-site' } })).status()).toBe(403);
  expect((await request.post('/api/auth/register', { data: '{', headers: { 'Content-Type': 'application/json' } })).status()).toBe(400);
});
