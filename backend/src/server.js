import { app } from './app.js';
import { initializeDatabase, pool } from './db.js';

await initializeDatabase();
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, '0.0.0.0', () => console.log(`Parkside API listening on port ${port}`));

function shutdown(signal) {
  console.log(`${signal}: shutting down.`);
  const timeout = setTimeout(() => process.exit(1), 10000);
  timeout.unref();
  server.close(async () => {
    await pool.end();
    clearTimeout(timeout);
    process.exit(0);
  });
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
