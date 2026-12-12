import { Router } from 'express';
import { pool, transaction } from '../db.js';
import { fail, parseId, requireUser, notify } from '../http.js';
import { hashPassword, verifyPassword, hashToken, readSessionToken } from '../security.js';
import { validate, vehicleSchema, profileSchema, passwordChangeSchema } from '../validation.js';

export const accountRoutes = Router();
accountRoutes.use(['/vehicles', '/vehicles/:id', '/account', '/account/password', '/notifications', '/notifications/read'], requireUser);

const vehicleSelect = `SELECT id, plate, label, type, is_default AS "isDefault" FROM vehicles`;

accountRoutes.get('/vehicles', async (request, response) => {
  const result = await pool.query(`${vehicleSelect} WHERE user_id = $1 ORDER BY is_default DESC, created_at`, [request.user.id]);
  response.json({ vehicles: result.rows });
});

async function vehicleWrite(request, update = false) {
  const data = validate(vehicleSchema, request.body);
  const id = update ? parseId(request.params.id) : null;
  try {
    return await transaction(async (client) => {
      await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [request.user.id]);
      const existing = await client.query('SELECT id, is_default FROM vehicles WHERE user_id = $1 ORDER BY id', [request.user.id]);
      const current = existing.rows.find((item) => item.id === id);
      if (update && !current) throw fail(404, 'VEHICLE_NOT_FOUND', 'That vehicle was not found.');
      if (!update && existing.rowCount >= 5) throw fail(409, 'VEHICLE_LIMIT', 'You can save up to five vehicles.');
      const isDefault = data.isDefault || !existing.rowCount || !!current?.is_default;
      if (isDefault) await client.query('UPDATE vehicles SET is_default = FALSE WHERE user_id = $1', [request.user.id]);
      let vehicleId = id;
      if (update) await client.query('UPDATE vehicles SET plate = $3, label = $4, type = $5, is_default = $6 WHERE id = $1 AND user_id = $2', [id, request.user.id, data.plate, data.label, data.type, isDefault]);
      else vehicleId = (await client.query('INSERT INTO vehicles(user_id, plate, label, type, is_default) VALUES ($1,$2,$3,$4,$5) RETURNING id', [request.user.id, data.plate, data.label, data.type, isDefault])).rows[0].id;
      return (await client.query(`${vehicleSelect} WHERE id = $1`, [vehicleId])).rows[0];
    });
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'VEHICLE_EXISTS', 'You already saved a vehicle with that plate.');
    throw error;
  }
}

accountRoutes.post('/vehicles', async (request, response) => response.status(201).json({ vehicle: await vehicleWrite(request) }));
accountRoutes.put('/vehicles/:id', async (request, response) => response.json({ vehicle: await vehicleWrite(request, true) }));
accountRoutes.delete('/vehicles/:id', async (request, response) => {
  const id = parseId(request.params.id);
  await transaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [request.user.id]);
    const deleted = await client.query('DELETE FROM vehicles WHERE id = $1 AND user_id = $2 RETURNING is_default', [id, request.user.id]);
    if (!deleted.rowCount) throw fail(404, 'VEHICLE_NOT_FOUND', 'That vehicle was not found.');
    if (deleted.rows[0].is_default) await client.query(`UPDATE vehicles SET is_default = TRUE
      WHERE id = (SELECT MIN(id) FROM vehicles WHERE user_id = $1)`, [request.user.id]);
  });
  response.json({ message: 'Vehicle removed. Existing reservations retain their original plate.' });
});

accountRoutes.put('/account', async (request, response) => {
  const data = validate(profileSchema, request.body);
  try {
    const user = await transaction(async (client) => {
      const current = (await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [request.user.id])).rows[0];
      if (data.email !== current.email && (!data.currentPassword || !await verifyPassword(data.currentPassword, current.password_hash))) {
        throw fail(400, 'PASSWORD_REQUIRED', 'Enter your current password to change your email address.');
      }
      return (await client.query('UPDATE users SET name = $2, email = $3 WHERE id = $1 RETURNING id, name, email, role', [request.user.id, data.name, data.email])).rows[0];
    });
    response.json({ user });
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'EMAIL_EXISTS', 'That email address belongs to another account.');
    throw error;
  }
});

accountRoutes.post('/account/password', async (request, response) => {
  const data = validate(passwordChangeSchema, request.body);
  const newHash = await hashPassword(data.password);
  await transaction(async (client) => {
    const current = (await client.query('SELECT password_hash FROM users WHERE id = $1 FOR UPDATE', [request.user.id])).rows[0];
    if (!await verifyPassword(data.currentPassword, current.password_hash)) throw fail(400, 'INCORRECT_PASSWORD', 'Your current password is incorrect.');
    if (data.currentPassword === data.password) throw fail(400, 'SAME_PASSWORD', 'Choose a different password.');
    await client.query('UPDATE users SET password_hash = $2 WHERE id = $1', [request.user.id, newHash]);
    await client.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [request.user.id, hashToken(readSessionToken(request))]);
    await notify(client, request.user.id, 'Password updated', 'Your password was changed and all other devices were signed out.');
  });
  response.json({ message: 'Password updated. All other devices have been signed out.' });
});

accountRoutes.get('/notifications', async (request, response) => {
  const [result, unread] = await Promise.all([
    pool.query(`SELECT id, title, message, read_at AS "readAt", created_at AS "createdAt"
      FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`, [request.user.id]),
    pool.query('SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL', [request.user.id]),
  ]);
  response.json({ notifications: result.rows, unread: unread.rows[0].count });
});

accountRoutes.post('/notifications/read', async (request, response) => {
  await pool.query('UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL', [request.user.id]);
  response.json({ message: 'All notifications marked as read.' });
});
