import { expect } from '@playwright/test';

export function newAccount(label = 'driver') {
  return {
    name: 'Test Driver',
    email: `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@example.test`,
    password: 'Parking-test-123!',
  };
}

export async function register(request, label) {
  const account = newAccount(label);
  const response = await request.post('/api/auth/register', { data: account });
  expect(response.status()).toBe(201);
  return { ...account, user: (await response.json()).user };
}

export async function availableSlots(request) {
  const response = await request.get('/api/slots');
  expect(response.ok()).toBeTruthy();
  return (await response.json()).slots.filter((slot) => slot.status === 'available');
}

export async function releaseActive(request) {
  const response = await request.get('/api/reservations');
  if (!response.ok()) return;
  const { reservations } = await response.json();
  for (const reservation of reservations.filter((item) => !item.releasedAt)) {
    await request.post(`/api/reservations/${reservation.id}/release`);
  }
}

export async function cancelBookings(request) {
  const response = await request.get('/api/bookings');
  if (!response.ok()) return;
  for (const booking of (await response.json()).bookings.filter((booking) => booking.status === 'confirmed')) {
    await request.post(`/api/bookings/${booking.id}/cancel`);
  }
}

export function windowFromNow(startMinutes = 60, durationMinutes = 60) {
  return {
    startsAt: new Date(Date.now() + startMinutes * 60000).toISOString(),
    endsAt: new Date(Date.now() + (startMinutes + durationMinutes) * 60000).toISOString(),
  };
}
