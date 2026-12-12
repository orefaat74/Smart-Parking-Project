import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const compose = ['compose', '-p', 'parkside-tests', '-f', 'compose.yaml'];
const env = { ...process.env, APP_PORT: process.env.TEST_PORT || '8082' };
let exitCode = 1;
try {
  execFileSync('docker', [...compose, 'up', '--build', '--scale', 'backend=2', '--wait', '--wait-timeout', '180'], { cwd: root, env, stdio: 'inherit' });
  const container = execFileSync('docker', [...compose, 'ps', '-q', 'database'], { cwd: root, env, encoding: 'utf8' }).trim();
  const result = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test'], {
    cwd: root,
    env: { ...env, BASE_URL: `http://localhost:${env.APP_PORT}`, TEST_DATABASE_CONTAINER: container, TEST_ADMIN_EMAIL: '', TEST_ADMIN_PASSWORD: '' },
    stdio: 'inherit',
  });
  exitCode = result.status ?? 1;
} finally {
  if (exitCode !== 0) spawnSync('docker', [...compose, 'logs', '--no-color'], { cwd: root, env, stdio: 'inherit' });
  // Only this dedicated test project's temporary volume is removed.
  const cleanup = spawnSync('docker', [...compose, 'down', '--volumes'], { cwd: root, env, stdio: 'inherit' });
  if (cleanup.status !== 0) exitCode = 1;
}
process.exitCode = exitCode;
