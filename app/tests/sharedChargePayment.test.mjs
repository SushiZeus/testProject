import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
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
    end(text) { payload = ArrayBuffer.isView(text) ? Buffer.from(text.buffer, text.byteOffset, text.byteLength) : JSON.parse(text); },
  };
  await api(req, res, () => { throw new Error('Unexpected next'); });
  return { status, payload, cookie: headers['set-cookie']?.split(';')[0] };
}

test('contact payment is shared with staff but scoped away from another client', async () => {
  const users = [
    { id: 'contact', email: 'contact@example.test', name: 'Contact', role: 'contact_person', clientId: 'client-1', isActive: true },
    { id: 'other', email: 'other@example.test', name: 'Other', role: 'contact_person', clientId: 'client-2', isActive: true },
    { id: 'clerk', email: 'clerk@example.test', name: 'Clerk', role: 'operation_clerk', isActive: true },
  ];
  const { api, db } = createAccountApi({ dbPath: ':memory:', seedUsers: users, seedCredentials: users.map((user) => ({ email: user.email, password: 'test-password' })) });
  try {
    const contact = await call(api, 'login', { email: users[0].email, password: 'test-password', role: users[0].role });
    const other = await call(api, 'login', { email: users[1].email, password: 'test-password', role: users[1].role });
    const clerk = await call(api, 'login', { email: users[2].email, password: 'test-password', role: users[2].role });
    const proofDataUrl = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 payment proof').toString('base64')}`;
    const confirmed = await call(api, 'client-charge-payments', {
      fileId: 'file-1', fileNumber: 'IMP-AIR-2026-0003', clientId: 'client-1', contactPersonId: 'contact',
      chargeType: 'SWISSPORT', amount: 98_000, proofName: 'payment.pdf', proofDataUrl,
    }, contact.cookie);
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.payload.payment.amount, 98_000);
    assert.ok(confirmed.payload.payment.proofUrl.startsWith('/api/accounts/client-charge-proof/'));
    const staffView = await call(api, 'client-charge-payments', undefined, clerk.cookie);
    assert.equal(staffView.payload.payments.length, 1);
    assert.equal(staffView.payload.payments[0].charge_type, 'SWISSPORT');
    const proofId = confirmed.payload.payment.id;
    const staffProof = await call(api, `client-charge-proof/${proofId}`, undefined, clerk.cookie);
    assert.equal(staffProof.status, 200);
    assert.equal(staffProof.payload.toString(), '%PDF-1.4 payment proof');
    assert.equal((await call(api, `client-charge-proof/${proofId}`, undefined, other.cookie)).status, 404);
    assert.equal((await call(api, 'client-charge-payments', undefined, other.cookie)).payload.payments.length, 0);
    assert.equal((await call(api, 'client-charge-payments', {
      fileId: 'file-1', fileNumber: 'IMP-AIR-2026-0003', clientId: 'client-2', contactPersonId: 'contact',
      chargeType: 'SWISSPORT', amount: 98_000, proofName: 'payment.pdf', proofDataUrl,
    }, contact.cookie)).status, 400);
    assert.ok(!JSON.stringify(staffView.payload).includes(proofDataUrl));
  } finally { db.close(); }
});

test('shared paid state changes only the matching local shipment and is idempotent', async () => {
  const saved = new Map();
  const file = (id, clientId) => ({
    id, fileNumber: 'IMP-AIR-2026-0003', clientId, documents: [],
    status: 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT', transportMode: 'AIR',
    swissportChargesAmount: 98_000,
    swissportChargesPayment: { payer: 'CLIENT', status: 'CLIENT_PAYMENT_PENDING' },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  saved.set('fileStore', JSON.stringify({ files: [file('file-1', 'client-1'), file('file-2', 'client-2')], clients: [], activityLogs: [] }));
  globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  globalThis.window = { addEventListener: () => undefined };
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const store = await server.ssrLoadModule('/src/store/fileStore.ts');
    const payment = { id: 'payment-1', file_id: 'file-1', file_number: 'IMP-AIR-2026-0003', client_id: 'client-1', contact_person_id: 'contact', charge_type: 'SWISSPORT', amount: 98_000, paid_at: new Date().toISOString(), proofUrl: '/api/accounts/client-charge-proof/payment-1' };
    store.applySharedClientPayments([payment]);
    store.applySharedClientPayments([payment]);
    const result = JSON.parse(saved.get('fileStore'));
    assert.equal(result.files[0].status, 'SWISSPORT_CHARGES_PAID');
    assert.equal(result.files[0].swissportChargesPayment.status, 'PAID');
    assert.equal(result.files[0].swissportChargesPayment.clientPaymentProofUrl, payment.proofUrl);
    assert.equal(result.files[1].status, 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT');
    assert.equal(result.activityLogs.length, 1);
  } finally {
    await server.close();
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});

test('contact person reconnect publishes a previously saved local proof', async () => {
  const saved = new Map();
  const proofDataUrl = `data:application/pdf;base64,${Buffer.from('%PDF-1.4').toString('base64')}`;
  saved.set('fileStore', JSON.stringify({
    files: [{
      id: 'file-1', fileNumber: 'IMP-AIR-2026-0003', clientId: 'client-1', contactPersonId: 'contact',
      documents: [], status: 'SWISSPORT_CHARGES_PAID', transportMode: 'AIR', swissportChargesAmount: 98_000,
      swissportChargesPayment: { payer: 'CLIENT', status: 'PAID', clientPaidAt: new Date().toISOString(), clientPaymentProofUrl: proofDataUrl },
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }], clients: [], activityLogs: [],
  }));
  globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  globalThis.window = { addEventListener: () => undefined };
  const calls = [];
  globalThis.fetch = async (path, options) => {
    calls.push({ path, options });
    const data = options?.body ? { payment: {
      id: 'payment-1', file_id: 'file-1', file_number: 'IMP-AIR-2026-0003', client_id: 'client-1',
      contact_person_id: 'contact', charge_type: 'SWISSPORT', amount: 98_000,
      paid_at: new Date().toISOString(), proofUrl: '/api/accounts/client-charge-proof/payment-1',
    } } : { payments: [] };
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => data };
  };
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const store = await server.ssrLoadModule('/src/store/fileStore.ts');
    await store.syncSharedClientPayments({ id: 'contact' });
    assert.equal(calls.length, 2);
    const posted = JSON.parse(calls[1].options.body);
    assert.equal(posted.proofDataUrl, proofDataUrl);
    assert.equal(posted.chargeType, 'SWISSPORT');
    assert.equal(JSON.parse(saved.get('fileStore')).files[0].swissportChargesPayment.clientPaymentProofUrl, '/api/accounts/client-charge-proof/payment-1');
  } finally {
    await server.close();
    delete globalThis.fetch;
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});
