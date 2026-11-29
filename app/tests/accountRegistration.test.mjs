import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAccountApi } from '../server/accountApi.mjs';

async function call(api, path, body, cookie) {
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

test('registered account survives database restart and requires the assigned role and password', async () => {
  const dbPath = join(tmpdir(), `erp-accounts-${randomUUID()}.sqlite`);
  const seedUsers = [{ id: 'admin', email: 'admin@example.test', name: 'Admin', role: 'administrator', isActive: true, createdAt: new Date(), updatedAt: new Date() }];
  const seedCredentials = [{ email: 'admin@example.test', password: 'admin-password' }];
  let first;
  let second;
  try {
    first = createAccountApi({ dbPath, seedUsers, seedCredentials });
    const login = await call(first.api, 'login', { email: 'admin@example.test', password: 'admin-password', role: 'administrator' });
    assert.equal(login.status, 200);
    const registration = await call(first.api, 'register', { email: 'new.cashier@example.test', name: 'New Cashier', role: 'cashier', userType: 'clerk', department: 'Finance', password: 'testPassword123' }, login.cookie);
    assert.equal(registration.status, 201);
    assert.equal(registration.payload.user.role, 'cashier');
    first.db.close(); first = null;

    second = createAccountApi({ dbPath, seedUsers, seedCredentials });
    assert.equal((await call(second.api, 'login', { email: 'new.cashier@example.test', password: 'testPassword123', role: 'finance_manager' })).status, 401);
    assert.equal((await call(second.api, 'login', { email: 'new.cashier@example.test', password: 'incorrect', role: 'cashier' })).status, 401);
    assert.equal((await call(second.api, 'login', { email: 'new.cashier@example.test', password: 'testPassword123', role: 'cashier' })).status, 200);
  } finally {
    first?.db.close();
    second?.db.close();
    for (const suffix of ['', '-wal', '-shm']) if (existsSync(dbPath + suffix)) unlinkSync(dbPath + suffix);
  }
});
