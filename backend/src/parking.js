import { pool, transaction } from './db.js';
import { fail, notify } from './http.js';

export const reservationSelect = `SELECT r.id, r.user_id AS "userId", r.slot_id AS "slotId",
  r.vehicle_plate AS "vehiclePlate", r.reserved_at AS "reservedAt",
  r.expected_end_at AS "expectedEndAt", r.released_at AS "releasedAt", r.end_reason AS "endReason",
  s.code AS "slotCode", s.zone, s.type
  FROM reservations r JOIN parking_slots s ON s.id = r.slot_id`;

export const bookingSelect = `SELECT b.id, b.slot_id AS "slotId", b.user_id AS "userId",
  b.vehicle_plate AS "vehiclePlate", b.starts_at AS "startsAt", b.ends_at AS "endsAt",
  CASE WHEN b.status = 'confirmed' AND b.ends_at <= NOW() THEN 'expired' ELSE b.status END AS status,
  b.reservation_id AS "reservationId", b.created_at AS "createdAt",
  s.code AS "slotCode", s.zone, s.type
  FROM bookings b JOIN parking_slots s ON s.id = b.slot_id`;

// A single cross-replica database lock orders the small lot's parking mutations.
// It covers checks across bookings, live sessions, extensions, and maintenance.
export function parkingTransaction(callback) {
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(73142, 2)');
    return callback(client);
  });
}

export function validateWindow(startsAt, endsAt, { future = true } = {}) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const duration = (end - start) / 60000;
  if (duration < 30 || duration > 720) throw fail(400, 'INVALID_WINDOW', 'Choose a stay between 30 minutes and 12 hours.');
  if (future && start.getTime() < Date.now() + 60000) throw fail(400, 'INVALID_WINDOW', 'Choose an arrival at least one minute from now.');
  if (start.getTime() > Date.now() + 30 * 86400000) throw fail(400, 'INVALID_WINDOW', 'You can book up to 30 days ahead.');
  return { start, end };
}

export async function checkWindow(client, { slotId, userId, start, end, excludeBookingId = null, excludeReservationId = null }) {
  const slots = await client.query('SELECT * FROM parking_slots WHERE id = $1', [slotId]);
  const slot = slots.rows[0];
  if (!slot) throw fail(404, 'SLOT_NOT_FOUND', 'That parking space does not exist.');
  if (!slot.enabled) throw fail(409, 'SLOT_CLOSED', 'This space is closed for maintenance. Choose another space.');
  const bookings = await client.query(`SELECT id FROM bookings
    WHERE status = 'confirmed' AND ends_at > NOW() AND (slot_id = $1 OR user_id = $2)
      AND starts_at < $4 AND ends_at > $3 AND ($5::integer IS NULL OR id <> $5)`,
  [slotId, userId, start, end, excludeBookingId]);
  if (bookings.rowCount) throw fail(409, 'BOOKING_CONFLICT', 'This space or your account already has a booking during that time. Choose another time or space.');
  const active = await client.query(`SELECT id FROM reservations
    WHERE released_at IS NULL AND (slot_id = $1 OR user_id = $2)
      AND expected_end_at > $3 AND ($4::integer IS NULL OR id <> $4)`,
  [slotId, userId, start, excludeReservationId]);
  if (active.rowCount) throw fail(409, 'PARKING_CONFLICT', 'An active parking session overlaps this time. Choose a later arrival or another space.');
  return slot;
}

export async function startParking(client, { userId, slotId, vehiclePlate, expectedEnd, bookingId = null }) {
  const occupied = await client.query('SELECT id FROM reservations WHERE slot_id = $1 AND released_at IS NULL', [slotId]);
  if (occupied.rowCount) throw fail(409, 'SLOT_OCCUPIED', 'This space is still occupied. Choose another space or contact the lot administrator.');
  const own = await client.query('SELECT id FROM reservations WHERE user_id = $1 AND released_at IS NULL', [userId]);
  if (own.rowCount) throw fail(409, 'ALREADY_PARKED', 'You already have a space. Release it before reserving another.');
  await checkWindow(client, { slotId, userId, start: new Date(), end: expectedEnd, excludeBookingId: bookingId });
  const result = await client.query(`INSERT INTO reservations(user_id, slot_id, vehicle_plate, expected_end_at)
    VALUES ($1, $2, $3, $4) RETURNING id`, [userId, slotId, vehiclePlate, expectedEnd]);
  const reservation = (await client.query(`${reservationSelect} WHERE r.id = $1`, [result.rows[0].id])).rows[0];
  await notify(client, userId, 'Your space is secured', `${reservation.slotCode} is reserved for ${vehiclePlate}. Release your space when you leave.`);
  return reservation;
}

export async function releaseParking(client, id, userId, reason = 'driver', message = '') {
  const result = await client.query(`UPDATE reservations
    SET released_at = COALESCE(released_at, NOW()),
        end_reason = CASE WHEN released_at IS NULL THEN $3 ELSE end_reason END
    WHERE id = $1 AND user_id = $2 RETURNING id`, [id, userId, reason]);
  if (!result.rowCount) throw fail(404, 'RESERVATION_NOT_FOUND', 'That reservation was not found.');
  const reservation = (await client.query(`${reservationSelect} WHERE r.id = $1`, [id])).rows[0];
  if (reason === 'admin') await notify(client, userId, 'Parking session ended by an administrator', `Space ${reservation.slotCode}: ${message}`);
  return reservation;
}

export async function readSlots(userId) {
  const result = await pool.query(`SELECT s.id, s.code, s.zone, s.type, s.enabled,
    s.maintenance_note AS "maintenanceNote",
    CASE WHEN NOT s.enabled THEN 'maintenance'
      WHEN r.id IS NOT NULL THEN 'occupied'
      WHEN b.id IS NOT NULL THEN 'reserved' ELSE 'available' END AS status,
    COALESCE(r.user_id = $1, FALSE) AS "isMine",
    COALESCE(b.user_id = $1, FALSE) AS "isMyBooking",
    r.expected_end_at AS "expectedAvailableAt",
    next_booking.starts_at AS "nextBookingAt"
    FROM parking_slots s
    LEFT JOIN reservations r ON r.slot_id = s.id AND r.released_at IS NULL
    LEFT JOIN bookings b ON b.slot_id = s.id AND b.status = 'confirmed' AND b.starts_at <= NOW() AND b.ends_at > NOW()
    LEFT JOIN LATERAL (SELECT starts_at FROM bookings
      WHERE slot_id = s.id AND status = 'confirmed' AND ends_at > NOW()
      ORDER BY starts_at LIMIT 1) next_booking ON TRUE
    ORDER BY s.code`, [userId || null]);
  const slots = result.rows;
  const count = (status) => slots.filter((slot) => slot.status === status).length;
  return { slots, summary: { total: slots.length, available: count('available'), occupied: count('occupied'), reserved: count('reserved'), maintenance: count('maintenance') }, updatedAt: new Date().toISOString() };
}
