import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, makeSession, hashToken, readSessionToken } from '../src/security.js';
import { registrationSchema, reservationSchema, validate } from '../src/validation.js';

test('passwords use unique salts and reject incorrect passwords and malformed hashes', async () => {
  const first = await hashPassword('Parking-pass-123');
  const second = await hashPassword('Parking-pass-123');
  assert.notEqual(first, second);
  assert.equal(await verifyPassword('Parking-pass-123', first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
  assert.equal(await verifyPassword('Parking-pass-123', 'broken'), false);
});

test('session cookies contain a random token while persistence uses its hash', () => {
  const first = makeSession();
  const second = makeSession();
  assert.notEqual(first.token, second.token);
  assert.notEqual(first.hash, first.token);
  assert.equal(first.hash, hashToken(first.token));
  assert.equal(readSessionToken({ headers: { cookie: `theme=light; parkside_session=${first.token}` } }), first.token);
  assert.equal(readSessionToken({ headers: { cookie: 'parkside_session=invalid' } }), null);
});

test('registration normalizes email and rejects short passwords', () => {
  const user = validate(registrationSchema, { name: '  Ada Driver ', email: ' ADA@EXAMPLE.COM ', password: 'password-123' });
  assert.equal(user.email, 'ada@example.com');
  assert.equal(user.name, 'Ada Driver');
  assert.throws(() => validate(registrationSchema, { ...user, password: 'short' }), { status: 400 });
});

test('vehicle plates are normalized and invalid reservations are rejected', () => {
  assert.deepEqual(validate(reservationSchema, { slotId: 2, vehiclePlate: ' abc-123 ' }), { slotId: 2, vehiclePlate: 'ABC-123' });
  for (const body of [{ slotId: -1, vehiclePlate: 'ABC' }, { slotId: 1, vehiclePlate: '<script>' }, { slotId: '1', vehiclePlate: 'ABC' }]) {
    assert.throws(() => validate(reservationSchema, body), { status: 400 });
  }
});
