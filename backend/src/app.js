import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { pool, transaction } from './db.js';
import { cookieName, hashPassword, verifyPassword, makeSession, hashToken, readSessionToken, sessionCookieOptions } from './security.js';
import { registrationSchema, loginSchema, validate } from './validation.js';
import { fail, notify, audit } from './http.js';
import { parkingRoutes } from './routes/parking.js';
import { accountRoutes } from './routes/account.js';
import { adminRoutes } from './routes/admin.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '16kb' }));
app.use('/api', (_request, response, next) => { response.set('Cache-Control', 'no-store'); next(); });

app.get('/api/live', (_request, response) => response.json({ status: 'ok' }));
app.get('/api/health', async (_request, response) => {
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch { response.status(503).json({ status: 'unavailable', database: 'disconnected' }); }
});

app.use('/api', (request, _response, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
  if (request.get('sec-fetch-site') === 'cross-site') throw fail(403, 'INVALID_ORIGIN', 'This request must come from the parking application.');
  const origin = request.get('origin');
  if (origin) {
    let sameOrigin = false;
    try {
      const parsed = new URL(origin);
      sameOrigin = parsed.host === request.get('host') && parsed.protocol === `${request.protocol}:`;
    } catch { /* Reject malformed origins below. */ }
    if (!sameOrigin) throw fail(403, 'INVALID_ORIGIN', 'This request must come from the parking application.');
  }
  next();
});

const limitMessage = { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few minutes and try again.' } };
app.use('/api', rateLimit({ windowMs: 60000, limit: 1000, standardHeaders: 'draft-8', legacyHeaders: false, message: limitMessage }));
const authLimiter = rateLimit({ windowMs: 15 * 60000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, message: limitMessage });

app.use('/api', async (request, _response, next) => {
  request.user = null;
  const token = readSessionToken(request);
  if (token) {
    const result = await pool.query(`SELECT u.id, u.name, u.email, u.role FROM users u
      JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > NOW()`, [hashToken(token)]);
    request.user = result.rows[0] || null;
  }
  next();
});

async function createSession(client, userId, request, response) {
  const session = makeSession();
  const hours = Math.max(1, Math.min(720, Number(process.env.SESSION_TTL_HOURS) || 168));
  const expires = new Date(Date.now() + hours * 3600000);
  const oldToken = readSessionToken(request);
  if (oldToken) await client.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(oldToken)]);
  await client.query('DELETE FROM sessions WHERE expires_at <= NOW()');
  await client.query('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [session.hash, userId, expires]);
  return () => response.cookie(cookieName, session.token, { ...sessionCookieOptions(), expires });
}

app.get('/api/auth/me', (request, response) => response.json({ user: request.user }));
app.post('/api/auth/register', authLimiter, async (request, response) => {
  const data = validate(registrationSchema, request.body);
  const passwordHash = await hashPassword(data.password);
  try {
    const { user, setCookie } = await transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(73142, 3)');
      const count = await client.query('SELECT COUNT(*)::int AS total FROM users');
      const role = count.rows[0].total === 0 ? 'admin' : 'driver';
      const result = await client.query(`INSERT INTO users(name, email, password_hash, role)
        VALUES ($1,$2,$3,$4) RETURNING id, name, email, role`, [data.name, data.email, passwordHash, role]);
      const user = result.rows[0];
      await notify(client, user.id, 'Welcome to Parkside', role === 'admin'
        ? 'You created the first account and are the lot administrator. Use Lot management to manage spaces and account roles.'
        : 'Save a vehicle, find your space, or plan your next visit. Your parking starts here.');
      if (role === 'admin') await audit(client, user.id, 'admin.created', 'First account automatically assigned administrator access.');
      return { user, setCookie: await createSession(client, user.id, request, response) };
    });
    setCookie(); response.status(201).json({ user });
  } catch (error) {
    if (error.code === '23505') throw fail(409, 'EMAIL_EXISTS', 'An account with that email already exists. Try signing in.');
    throw error;
  }
});

const dummyHash = await hashPassword('unused-account-password');
app.post('/api/auth/login', authLimiter, async (request, response) => {
  const data = validate(loginSchema, request.body);
  const result = await pool.query('SELECT id, name, email, role, password_hash FROM users WHERE email = $1', [data.email]);
  const user = result.rows[0];
  const valid = await verifyPassword(data.password, user?.password_hash || dummyHash);
  if (!user || !valid) throw fail(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
  const setCookie = await transaction((client) => createSession(client, user.id, request, response));
  setCookie(); response.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post('/api/auth/logout', async (request, response) => {
  const token = readSessionToken(request);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  response.clearCookie(cookieName, sessionCookieOptions());
  response.json({ message: 'Signed out.' });
});

app.use('/api/account/password', authLimiter);
app.use('/api', parkingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', accountRoutes);
app.use('/api', (_request, _response, next) => next(fail(404, 'NOT_FOUND', 'That API endpoint does not exist.')));
app.use((error, _request, response, _next) => {
  if (error.type === 'entity.parse.failed') return response.status(400).json({ error: { code: 'INVALID_JSON', message: 'Send a valid JSON request body.' } });
  if (error.type === 'entity.too.large') return response.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'The request is too large.' } });
  const status = error.status || 500;
  if (status >= 500) console.error('Request failed:', error.message);
  response.status(status).json({ error: { code: status >= 500 ? 'SERVER_ERROR' : error.code || 'REQUEST_ERROR', message: status >= 500 ? 'Something went wrong. Please try again shortly.' : error.message } });
});
