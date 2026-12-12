export function fail(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

export function parseId(value) {
  if (!/^\d+$/.test(String(value))) throw fail(400, 'INVALID_ID', 'Enter a valid identifier.');
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    throw fail(400, 'INVALID_ID', 'Enter a valid identifier.');
  }
  return id;
}

export function requireUser(request, _response, next) {
  if (!request.user) throw fail(401, 'AUTH_REQUIRED', 'Sign in to manage your parking.');
  next();
}

export function requireAdmin(request, _response, next) {
  if (!request.user) throw fail(401, 'AUTH_REQUIRED', 'Sign in to continue.');
  if (request.user.role !== 'admin') throw fail(403, 'ADMIN_REQUIRED', 'Administrator access is required.');
  next();
}

export async function notify(client, userId, title, message) {
  await client.query('INSERT INTO notifications(user_id, title, message) VALUES ($1, $2, $3)', [userId, title, message]);
}

export async function audit(client, actorId, action, details) {
  await client.query('INSERT INTO audit_events(actor_id, action, details) VALUES ($1, $2, $3)', [actorId, action, details]);
}

export function csvCell(value) {
  let text = String(value ?? '');
  // A quoted field can still be evaluated as a formula by spreadsheet software.
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
