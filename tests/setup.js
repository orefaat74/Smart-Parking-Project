import { request } from '@playwright/test';

export default async function setup(config) {
  const baseURL = config.projects[0].use.baseURL;
  const context = await request.newContext({ baseURL });
  try {
    let response;
    if (process.env.TEST_ADMIN_EMAIL && process.env.TEST_ADMIN_PASSWORD) {
      response = await context.post('/api/auth/login', { data: { email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD } });
    } else {
      response = await context.post('/api/auth/register', { data: {
        name: 'Integration Administrator',
        email: `test-admin-${Date.now()}@example.test`,
        password: `Admin-test-${Date.now()}!`,
      } });
    }
    if (!response.ok()) throw new Error(`Test account setup failed (${response.status()}): ${await response.text()}`);
    const { user } = await response.json();
    if (user.role === 'admin') {
      process.env.TEST_ADMIN_STATE = JSON.stringify(await context.storageState());
    } else {
      console.log('Admin tests require a fresh test database, or TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD for an existing admin.');
    }
  } finally { await context.dispose(); }
}
