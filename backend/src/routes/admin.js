import { Router } from 'express';
import { pool, transaction } from '../db.js';
import { fail, parseId, requireAdmin, audit } from '../http.js';
import { validate, slotUpdateSchema, roleSchema, reasonSchema } from '../validation.js';
import { parkingTransaction, readSlots, reservationSelect, bookingSelect, releaseParking } from '../parking.js';

export const adminRoutes = Router();
adminRoutes.use(requireAdmin);

adminRoutes.get('/overview', async (request, response) => {
  const [parking, active, bookings, daily, users, events] = await Promise.all([
    readSlots(request.user.id),
    pool.query(`${reservationSelect.replace('FROM reservations r', ', u.name AS "driverName", u.email AS "driverEmail" FROM reservations r')}
      JOIN users u ON u.id = r.user_id WHERE r.released_at IS NULL ORDER BY r.reserved_at`),
    pool.query(`${bookingSelect.replace('FROM bookings b', ', u.name AS "driverName" FROM bookings b')}
      JOIN users u ON u.id = b.user_id WHERE b.status = 'confirmed' AND b.ends_at > NOW() ORDER BY b.starts_at LIMIT 100`),
    pool.query(`SELECT TO_CHAR(day, 'YYYY-MM-DD') AS date, COUNT(r.id)::int AS arrivals
      FROM GENERATE_SERIES((CURRENT_DATE - 6)::timestamp, CURRENT_DATE::timestamp, INTERVAL '1 day') day
      LEFT JOIN reservations r ON r.reserved_at >= day AND r.reserved_at < day + INTERVAL '1 day'
      GROUP BY day ORDER BY day`),
    pool.query('SELECT COUNT(*)::int AS total FROM users'),
    pool.query(`SELECT a.id, a.action, a.details, a.created_at AS "createdAt", u.name AS "actorName"
      FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 30`),
  ]);
  response.json({ ...parking, active: active.rows, bookings: bookings.rows, daily: daily.rows, users: users.rows[0].total, events: events.rows });
});

adminRoutes.put('/slots/:id', async (request, response) => {
  const id = parseId(request.params.id);
  const data = validate(slotUpdateSchema, request.body);
  const slot = await parkingTransaction(async (client) => {
    const current = (await client.query('SELECT * FROM parking_slots WHERE id = $1', [id])).rows[0];
    if (!current) throw fail(404, 'SLOT_NOT_FOUND', 'That space was not found.');
    if ((!data.enabled || data.type !== current.type) && (data.enabled !== current.enabled || data.type !== current.type)) {
      const busy = await client.query(`SELECT 1 FROM reservations WHERE slot_id = $1 AND released_at IS NULL
        UNION ALL SELECT 1 FROM bookings WHERE slot_id = $1 AND status = 'confirmed' AND ends_at > NOW() LIMIT 1`, [id]);
      if (busy.rowCount) throw fail(409, 'SPACE_IN_USE', 'Release the active session or wait for upcoming bookings before closing or changing this space.');
    }
    const result = await client.query(`UPDATE parking_slots SET type = $2, enabled = $3, maintenance_note = $4
      WHERE id = $1 RETURNING id, code, zone, type, enabled, maintenance_note AS "maintenanceNote"`,
    [id, data.type, data.enabled, data.enabled ? '' : data.maintenanceNote]);
    await audit(client, request.user.id, 'space.updated', `${current.code}: ${data.enabled ? 'open' : 'maintenance'}; type ${data.type}${data.maintenanceNote ? `; ${data.maintenanceNote}` : ''}`);
    return result.rows[0];
  });
  response.json({ slot });
});

adminRoutes.post('/reservations/:id/release', async (request, response) => {
  const id = parseId(request.params.id);
  const data = validate(reasonSchema, request.body);
  const reservation = await parkingTransaction(async (client) => {
    const result = await client.query('SELECT user_id FROM reservations WHERE id = $1 AND released_at IS NULL', [id]);
    if (!result.rowCount) throw fail(404, 'RESERVATION_NOT_FOUND', 'That active session was not found.');
    const reservation = await releaseParking(client, id, result.rows[0].user_id, 'admin', data.reason);
    await audit(client, request.user.id, 'session.released', `${reservation.slotCode}, reservation #${id}: ${data.reason}`);
    return reservation;
  });
  response.json({ reservation });
});

adminRoutes.get('/users', async (_request, response) => {
  const result = await pool.query(`SELECT u.id, u.name, u.email, u.role, u.created_at AS "createdAt",
    (SELECT COUNT(*)::int FROM reservations WHERE user_id = u.id) AS visits
    FROM users u ORDER BY u.id LIMIT 500`);
  response.json({ users: result.rows });
});

adminRoutes.put('/users/:id/role', async (request, response) => {
  const id = parseId(request.params.id);
  const data = validate(roleSchema, request.body);
  const user = await transaction(async (client) => {
    // Serialize admin changes with first-account registration.
    await client.query('SELECT pg_advisory_xact_lock(73142, 3)');
    const current = (await client.query('SELECT id, role FROM users WHERE id = $1', [id])).rows[0];
    if (!current) throw fail(404, 'USER_NOT_FOUND', 'That account was not found.');
    if (current.role === 'admin' && data.role === 'driver') {
      const count = await client.query("SELECT COUNT(*)::int AS total FROM users WHERE role = 'admin'");
      if (count.rows[0].total <= 1) throw fail(409, 'LAST_ADMIN', 'Keep at least one administrator. Promote another account first.');
    }
    const result = await client.query('UPDATE users SET role = $2 WHERE id = $1 RETURNING id, name, email, role', [id, data.role]);
    await audit(client, request.user.id, 'account.role_changed', `Account #${id}: ${data.role}`);
    return result.rows[0];
  });
  response.json({ user });
});
