import { Router } from 'express';
import { pool } from '../db.js';
import { fail, parseId, requireUser, notify, csvCell } from '../http.js';
import { validate, reservationSchema, extensionSchema, bookingSchema, bookingWindowSchema, historyQuerySchema } from '../validation.js';
import { readSlots, reservationSelect, bookingSelect, parkingTransaction, checkWindow, startParking, releaseParking, validateWindow } from '../parking.js';

export const parkingRoutes = Router();

parkingRoutes.get('/slots', async (request, response) => response.json(await readSlots(request.user?.id)));

parkingRoutes.get('/availability', async (request, response) => {
  const data = validate(bookingWindowSchema, request.query);
  const { start, end } = validateWindow(data.startsAt, data.endsAt);
  const result = await pool.query(`SELECT s.id, s.code, s.zone, s.type,
    CASE WHEN NOT s.enabled THEN 'maintenance'
      WHEN EXISTS(SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status = 'confirmed'
        AND b.ends_at > NOW() AND b.starts_at < $2 AND b.ends_at > $1)
      OR EXISTS(SELECT 1 FROM reservations r WHERE r.slot_id = s.id AND r.released_at IS NULL AND r.expected_end_at > $1)
      THEN 'unavailable' ELSE 'available' END AS status
    FROM parking_slots s ORDER BY s.code`, [start, end]);
  response.json({ slots: result.rows, startsAt: start, endsAt: end });
});

function historyFilter(userId, query) {
  return { params: [userId, `%${query.search}%`, query.status], sql: `r.user_id = $1
    AND (s.code ILIKE $2 OR r.vehicle_plate ILIKE $2)
    AND ($3 = 'all' OR ($3 = 'active' AND r.released_at IS NULL) OR ($3 = 'completed' AND r.released_at IS NOT NULL))` };
}

parkingRoutes.get('/reservations/export', requireUser, async (request, response) => {
  const query = validate(historyQuerySchema, request.query);
  const filter = historyFilter(request.user.id, query);
  const result = await pool.query(`${reservationSelect} WHERE ${filter.sql} ORDER BY r.reserved_at DESC LIMIT 10000`, filter.params);
  const rows = [['Space', 'Zone', 'Vehicle plate', 'Arrival (UTC)', 'Expected departure (UTC)', 'Departure (UTC)', 'Status']];
  for (const item of result.rows) rows.push([item.slotCode, item.zone, item.vehiclePlate, item.reservedAt.toISOString(), item.expectedEndAt.toISOString(), item.releasedAt?.toISOString() || '', item.releasedAt ? 'Completed' : 'Active']);
  response.type('text/csv').attachment('parkside-parking-history.csv').send(`\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`);
});

parkingRoutes.get('/reservations', requireUser, async (request, response) => {
  const query = validate(historyQuerySchema, request.query);
  const filter = historyFilter(request.user.id, query);
  const [result, count] = await Promise.all([
    pool.query(`${reservationSelect} WHERE ${filter.sql}
      ORDER BY (r.released_at IS NULL) DESC, r.reserved_at DESC LIMIT $4 OFFSET $5`, [...filter.params, query.limit, query.offset]),
    pool.query(`SELECT COUNT(*)::int AS total FROM reservations r JOIN parking_slots s ON s.id = r.slot_id WHERE ${filter.sql}`, filter.params),
  ]);
  response.json({ reservations: result.rows, total: count.rows[0].total, limit: query.limit, offset: query.offset });
});

parkingRoutes.post('/reservations', requireUser, async (request, response) => {
  const data = validate(reservationSchema, request.body);
  const reservation = await parkingTransaction((client) => startParking(client, {
    userId: request.user.id, slotId: data.slotId, vehiclePlate: data.vehiclePlate,
    expectedEnd: new Date(Date.now() + (data.durationMinutes || 120) * 60000),
  }));
  response.status(201).json({ reservation });
});

parkingRoutes.post('/reservations/:id/release', requireUser, async (request, response) => {
  const id = parseId(request.params.id);
  const reservation = await parkingTransaction((client) => releaseParking(client, id, request.user.id));
  response.json({ reservation });
});

parkingRoutes.post('/reservations/:id/extend', requireUser, async (request, response) => {
  const id = parseId(request.params.id);
  const data = validate(extensionSchema, request.body || {});
  const reservation = await parkingTransaction(async (client) => {
    const result = await client.query('SELECT * FROM reservations WHERE id = $1 AND user_id = $2 AND released_at IS NULL', [id, request.user.id]);
    const current = result.rows[0];
    if (!current) throw fail(404, 'RESERVATION_NOT_FOUND', 'An active reservation was not found.');
    const end = new Date(Math.max(new Date(current.expected_end_at).getTime(), Date.now()) + data.durationMinutes * 60000);
    if (end.getTime() > Date.now() + 24 * 3600000) throw fail(400, 'EXTENSION_LIMIT', 'You can extend up to 24 hours from now.');
    await checkWindow(client, { slotId: current.slot_id, userId: request.user.id, start: new Date(), end, excludeReservationId: id });
    await client.query('UPDATE reservations SET expected_end_at = $2 WHERE id = $1', [id, end]);
    return (await client.query(`${reservationSelect} WHERE r.id = $1`, [id])).rows[0];
  });
  response.json({ reservation });
});

parkingRoutes.get('/bookings', requireUser, async (request, response) => {
  const result = await pool.query(`${bookingSelect} WHERE b.user_id = $1
    ORDER BY (b.status = 'confirmed' AND b.ends_at > NOW()) DESC, b.starts_at DESC LIMIT 100`, [request.user.id]);
  response.json({ bookings: result.rows });
});

parkingRoutes.post('/bookings', requireUser, async (request, response) => {
  const data = validate(bookingSchema, request.body);
  const { start, end } = validateWindow(data.startsAt, data.endsAt);
  const booking = await parkingTransaction(async (client) => {
    const count = await client.query(`SELECT COUNT(*)::int AS total FROM bookings
      WHERE user_id = $1 AND status = 'confirmed' AND ends_at > NOW()`, [request.user.id]);
    if (count.rows[0].total >= 10) throw fail(409, 'BOOKING_LIMIT', 'You can have up to 10 upcoming bookings.');
    await checkWindow(client, { slotId: data.slotId, userId: request.user.id, start, end });
    const result = await client.query(`INSERT INTO bookings(user_id, slot_id, vehicle_plate, starts_at, ends_at)
      VALUES ($1,$2,$3,$4,$5) RETURNING id`, [request.user.id, data.slotId, data.vehiclePlate, start, end]);
    const booking = (await client.query(`${bookingSelect} WHERE b.id = $1`, [result.rows[0].id])).rows[0];
    await notify(client, request.user.id, 'Upcoming parking confirmed', `${booking.slotCode} is booked for ${data.vehiclePlate}. Check in when your arrival time begins.`);
    return booking;
  });
  response.status(201).json({ booking });
});

parkingRoutes.post('/bookings/:id/cancel', requireUser, async (request, response) => {
  const id = parseId(request.params.id);
  const booking = await parkingTransaction(async (client) => {
    const result = await client.query('SELECT * FROM bookings WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    const booking = result.rows[0];
    if (!booking) throw fail(404, 'BOOKING_NOT_FOUND', 'That booking was not found.');
    if (booking.status === 'checked_in') throw fail(409, 'ALREADY_CHECKED_IN', 'You have checked in. Release the active space instead.');
    await client.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [id]);
    return (await client.query(`${bookingSelect} WHERE b.id = $1`, [id])).rows[0];
  });
  response.json({ booking });
});

parkingRoutes.post('/bookings/:id/check-in', requireUser, async (request, response) => {
  const id = parseId(request.params.id);
  const reservation = await parkingTransaction(async (client) => {
    const result = await client.query('SELECT * FROM bookings WHERE id = $1 AND user_id = $2', [id, request.user.id]);
    const booking = result.rows[0];
    if (!booking) throw fail(404, 'BOOKING_NOT_FOUND', 'That booking was not found.');
    if (booking.status === 'checked_in') return (await client.query(`${reservationSelect} WHERE r.id = $1`, [booking.reservation_id])).rows[0];
    if (booking.status !== 'confirmed' || new Date(booking.ends_at) <= new Date()) throw fail(409, 'BOOKING_INACTIVE', 'This booking is no longer active.');
    if (new Date(booking.starts_at) > new Date()) throw fail(409, 'TOO_EARLY', 'Check-in opens at your scheduled arrival time.');
    const reservation = await startParking(client, {
      userId: request.user.id, slotId: booking.slot_id, vehiclePlate: booking.vehicle_plate,
      expectedEnd: new Date(booking.ends_at), bookingId: id,
    });
    await client.query("UPDATE bookings SET status = 'checked_in', reservation_id = $2 WHERE id = $1", [id, reservation.id]);
    return reservation;
  });
  response.json({ reservation });
});
