import { pool, initializeDatabase, transaction } from './db.js';

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email || !email.includes('@')) {
  console.error('Usage: node src/make-admin.js your-existing-account@example.com');
  process.exitCode = 1;
} else {
  try {
    await initializeDatabase();
    await transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(73142, 3)');
      const result = await client.query("UPDATE users SET role = 'admin' WHERE email = $1 RETURNING id, name", [email]);
      if (!result.rowCount) throw new Error('Account not found. Create that account in the application first.');
      await client.query("INSERT INTO audit_events(actor_id, action, details) VALUES ($1, 'admin.recovered', $2)", [result.rows[0].id, 'Administrator access assigned through the local container command.']);
      console.log(`${result.rows[0].name} now has administrator access. Reload the application.`);
    });
  } catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { await pool.end(); }
}
