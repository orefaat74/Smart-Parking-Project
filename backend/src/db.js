import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';

export const pool = new pg.Pool({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'parking',
  user: process.env.PGUSER || 'parking',
  password: process.env.PGPASSWORD || 'parking_local_dev',
  max: 12,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

pool.on('error', (error) => console.error('Idle database connection error:', error.message));

export async function initializeDatabase() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      // Serialize initialization when multiple backend containers start together.
      await client.query('SELECT pg_advisory_xact_lock(73142, 1)');
      await client.query(sql);
      await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      const directory = new URL('./migrations/', import.meta.url);
      const migrations = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
      for (const name of migrations) {
        const applied = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
        if (applied.rowCount) continue;
        await client.query(await readFile(new URL(name, directory), 'utf8'));
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name]);
        console.log(`Applied database migration: ${name}`);
      }
      await client.query('COMMIT');
      console.log('Database ready: schema initialized and 24 parking spaces seeded.');
      return;
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => {});
      if (attempt === 30 || !['ECONNREFUSED', '57P03', 'ENOTFOUND', 'EAI_AGAIN'].includes(error.code)) {
        throw error;
      }
      console.log(`Waiting for database (${attempt}/30)...`);
    } finally {
      client?.release();
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

export async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
