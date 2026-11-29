import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountApi } from '../server/accountApi.mjs';

const baseUser = (id, email, role) => ({ id, email, name: email, role, isActive: true, createdAt: new Date(), updatedAt: new Date() });

test('local database retains credentials and reserves audit history for Administrator', async () => {
  const { api, db } = createAccountApi({
    dbPath: ':memory:',
    seedUsers: [baseUser('admin', 'admin@example.test', 'administrator'), baseUser('hr', 'hr@example.test', 'hr_manager')],
    seedCredentials: [
      { email: 'admin@example.test', password: 'test-password-admin' },
      { email: 'hr@example.test', password: 'test-password-hr' },
    ],
  });
  async function call(path, body, cookie) {
    let status;
    let payload;
    const headers = {};
    const req = {
      url: `/api/accounts/${path}`, method: body === undefined ? 'GET' : 'POST',
      headers: { host: 'localhost', origin: 'http://localhost', cookie: cookie || '' },
      async *[Symbol.asyncIterator]() { if (body !== undefined) yield JSON.stringify(body); },
    };
    const res = {
      writeHead(code) { status = code; },
      setHeader(key, value) { headers[key.toLowerCase()] = value; },
      end(text) { payload = JSON.parse(text); },
    };
    await api(req, res, () => { throw new Error('Unexpected next'); });
    return { status, payload, cookie: headers['set-cookie']?.split(';')[0] };
  }
  const originalTests = await call('test-credentials');
  assert.equal(originalTests.status, 200);
  assert.equal(originalTests.payload.accounts.find((account) => account.email === 'hr@example.test').password, 'test-password-hr');
  const adminLogin = await call('login', { email: 'admin@example.test', password: 'test-password-admin', role: 'administrator' });
  assert.equal(adminLogin.status, 200);
  const hrLogin = await call('login', { email: 'hr@example.test', password: 'test-password-hr', role: 'hr_manager' });
  assert.equal(hrLogin.status, 200);
  assert.equal((await call('admin', undefined, hrLogin.cookie)).status, 403);
  assert.equal((await call('register', { email: 'bad@example.test', password: 'password123', role: 'administrator', name: 'Bad' }, hrLogin.cookie)).status, 403);
  assert.equal((await call('change-password', { currentPassword: 'test-password-hr', newPassword: 'test-password-hr' }, hrLogin.cookie)).status, 400);
  assert.equal((await call('change-password', { currentPassword: 'test-password-hr', newPassword: 'updated-test-password' }, hrLogin.cookie)).status, 200);
  assert.equal((await call('login', { email: 'hr@example.test', password: 'test-password-hr', role: 'hr_manager' })).status, 401);
  assert.equal((await call('login', { email: 'hr@example.test', password: 'updated-test-password', role: 'hr_manager' })).status, 200);
  const changedTests = await call('test-credentials');
  const changedHr = changedTests.payload.accounts.find((account) => account.email === 'hr@example.test');
  assert.equal(changedHr.status, 'changed');
  assert.equal(changedHr.password, undefined);

  const registered = await call('register', { email: 'clerk@example.test', password: 'first-password', role: 'declarant', name: 'Clerk' }, hrLogin.cookie);
  assert.equal(registered.status, 201);
  assert.equal(registered.payload.user.password, undefined);
  const clerkLogin = await call('login', { email: 'clerk@example.test', password: 'first-password', role: 'declarant' });
  assert.equal(clerkLogin.status, 200);
  assert.equal((await call('change-password', { currentPassword: 'wrong', newPassword: 'second-password' }, clerkLogin.cookie)).status, 403);
  assert.equal((await call('change-password', { currentPassword: 'first-password', newPassword: 'second-password' }, clerkLogin.cookie)).status, 200);
  assert.equal((await call('login', { email: 'clerk@example.test', password: 'first-password', role: 'declarant' })).status, 401);
  assert.equal((await call('login', { email: 'clerk@example.test', password: 'second-password', role: 'declarant' })).status, 200);
  const audit = await call('admin', undefined, adminLogin.cookie);
  assert.equal(audit.status, 200);
  assert.ok(audit.payload.history.some((entry) => entry.action === 'password_changed' && entry.target_email === 'clerk@example.test'));
  assert.ok(!JSON.stringify(audit.payload).includes('second-password'));
  db.close();
});
