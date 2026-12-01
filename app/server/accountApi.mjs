import { randomBytes, randomUUID, pbkdf2Sync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const COOKIE = 'erp_account_session';
const ITERATIONS = 120_000;
const now = () => new Date().toISOString();
const emailOf = (value) => String(value || '').trim().toLowerCase();
const tokenHash = (value) => createHash('sha256').update(value).digest('hex');
const passwordHash = (password, salt) => pbkdf2Sync(password, Buffer.from(salt, 'hex'), ITERATIONS, 32, 'sha256').toString('hex');
const makePassword = (password) => {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: passwordHash(password, salt) };
};
const safeUser = (row) => row && ({ ...JSON.parse(row.profile), isActive: Boolean(row.active) });

export function createAccountApi({ dbPath, seedUsers = [], seedCredentials = [] }) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL,
      profile TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
      salt TEXT NOT NULL, password_hash TEXT NOT NULL,
      password_changed_at TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS credential_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor_id TEXT,
      target_id TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS client_charge_payments (
      id TEXT PRIMARY KEY, file_id TEXT NOT NULL, file_number TEXT NOT NULL,
      client_id TEXT NOT NULL, contact_person_id TEXT NOT NULL,
      charge_type TEXT NOT NULL, amount REAL NOT NULL,
      paid_at TEXT NOT NULL, proof_mime TEXT NOT NULL,
      proof_name TEXT NOT NULL, proof_data BLOB NOT NULL,
      UNIQUE(file_number, client_id, charge_type)
    );
    CREATE TABLE IF NOT EXISTS client_declaration_payments (
      id TEXT PRIMARY KEY, file_id TEXT NOT NULL, file_number TEXT NOT NULL,
      client_id TEXT NOT NULL, contact_person_id TEXT NOT NULL,
      requested_by TEXT, assigned_declarant_id TEXT, declaration_work_started_by TEXT,
      charge_type TEXT NOT NULL CHECK(charge_type = 'TAX'),
      client_paid_at TEXT NOT NULL, tax_reflected_at TEXT, tax_reflected_by TEXT,
      proof_mime TEXT, proof_name TEXT, proof_data BLOB,
      UNIQUE(file_number, client_id, charge_type)
    );
    CREATE TABLE IF NOT EXISTS permit_payer_requests (
      id TEXT PRIMARY KEY, file_id TEXT NOT NULL, file_number TEXT NOT NULL,
      client_id TEXT NOT NULL, contact_person_id TEXT NOT NULL,
      permit_name TEXT NOT NULL, requested_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING_CONTACT_PERSON', payer TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      flow_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS permit_completions (
      id TEXT PRIMARY KEY, file_id TEXT NOT NULL, file_number TEXT NOT NULL,
      client_id TEXT NOT NULL, completed_by TEXT NOT NULL, completed_at TEXT NOT NULL,
      UNIQUE(file_number,client_id)
    );
    CREATE TABLE IF NOT EXISTS permit_request_proofs (
      request_id TEXT PRIMARY KEY, proof_name TEXT NOT NULL, proof_mime TEXT NOT NULL,
      proof_data BLOB NOT NULL, uploaded_by TEXT NOT NULL, uploaded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );`);
  const permitColumns = new Set(db.prepare('PRAGMA table_info(permit_payer_requests)').all().map((column) => column.name));
  if (!permitColumns.has('flow_json')) db.exec("ALTER TABLE permit_payer_requests ADD COLUMN flow_json TEXT NOT NULL DEFAULT '{}'");
  const findEmail = db.prepare('SELECT * FROM accounts WHERE email = ?');
  const findId = db.prepare('SELECT * FROM accounts WHERE id = ?');
  const insert = db.prepare(`INSERT INTO accounts
    (id,email,role,profile,active,salt,password_hash,password_changed_at,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  const audit = db.prepare('INSERT INTO credential_audit (at,actor_id,target_id,action,detail) VALUES (?,?,?,?,?)');
  const credentialByEmail = new Map(seedCredentials.map((item) => [emailOf(item.email), item]));
  for (const user of seedUsers) {
    const email = emailOf(user.email);
    const credential = credentialByEmail.get(email);
    if (!credential || findEmail.get(email) || email === 'contact_person@company.com') continue;
    const { salt, hash } = makePassword(credential.password);
    insert.run(String(user.id), email, user.role, JSON.stringify(user), user.isActive ? 1 : 0, salt, hash, now(), now());
    audit.run(now(), null, String(user.id), 'seeded', 'Initial local demo account');
  }

  const sessionUser = (req) => {
    const cookie = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`));
    const token = cookie?.slice(COOKIE.length + 1);
    if (!token) return null;
    const session = db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?').get(tokenHash(token), now());
    const user = session && findId.get(session.user_id);
    return user?.active ? user : null;
  };
  const send = (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  const readBody = async (req, limit = 1_000_000) => {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > limit) throw new Error('Request too large');
    }
    return JSON.parse(raw || '{}');
  };
  const requireRole = (user, allowed) => user && allowed.includes(user.role);
  const requirePassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 256;
  const api = async (req, res, next) => {
    if (!req.url?.startsWith('/api/accounts/')) return next();
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      const method = req.method;
      if (method !== 'GET') {
        const origin = req.headers.origin;
        const host = req.headers.host;
        if (origin && new URL(origin).host !== host) return send(res, 403, { error: 'Invalid origin' });
      }
      if (path === '/api/accounts/login' && method === 'POST') {
        const body = await readBody(req);
        const row = findEmail.get(emailOf(body.email));
        if (!row || !row.active || row.role !== body.role || typeof body.password !== 'string') return send(res, 401, { error: 'Invalid credentials' });
        const actual = Buffer.from(row.password_hash, 'hex');
        const supplied = Buffer.from(passwordHash(body.password, row.salt), 'hex');
        if (!timingSafeEqual(actual, supplied)) return send(res, 401, { error: 'Invalid credentials' });
        const token = randomBytes(32).toString('hex');
        const expires = new Date(Date.now() + 7 * 86400_000).toISOString();
        db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').run(tokenHash(token), row.id, expires);
        res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`);
        return send(res, 200, { user: safeUser(row) });
      }
      if (path === '/api/accounts/test-credentials' && method === 'GET') {
        const changed = db.prepare("SELECT 1 FROM credential_audit WHERE target_id = ? AND action IN ('password_changed','password_reset') LIMIT 1");
        const accounts = seedCredentials.map((credential) => {
          const row = findEmail.get(emailOf(credential.email));
          if (!row || !row.active) return null;
          const originalStillWorks = !changed.get(row.id) &&
            timingSafeEqual(Buffer.from(row.password_hash, 'hex'), Buffer.from(passwordHash(credential.password, row.salt), 'hex'));
          const user = safeUser(row);
          return {
            email: row.email,
            role: row.role,
            name: user.name,
            status: originalStillWorks ? 'original' : 'changed',
            ...(originalStillWorks ? { password: credential.password } : {}),
          };
        }).filter(Boolean);
        return send(res, 200, { accounts });
      }
      const actor = sessionUser(req);
      if (path === '/api/accounts/session' && method === 'GET') return actor ? send(res, 200, { user: safeUser(actor) }) : send(res, 401, { error: 'Sign in required' });
      if (!actor) return send(res, 401, { error: 'Sign in required' });
      if (path === '/api/accounts/logout' && method === 'POST') {
        const cookie = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`));
        if (cookie) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(cookie.slice(COOKIE.length + 1)));
        res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
        return send(res, 200, { ok: true });
      }
      if (path === '/api/accounts/directory' && method === 'GET') {
        const users = db.prepare('SELECT profile,active FROM accounts ORDER BY created_at DESC').all().map(safeUser);
        return send(res, 200, { users });
      }
      if (path === '/api/accounts/permit-payer-requests' && method === 'GET') {
        const role = actor.role;
        const clientId = safeUser(actor).clientId || '';
        let requests = db.prepare('SELECT * FROM permit_payer_requests ORDER BY updated_at DESC').all();
        if (role === 'customer') requests = requests.filter((request) => request.client_id === clientId);
        else if (['contact_person', 'documentation_officer', 'declarant'].includes(role)) requests = requests.filter((request) => request.contact_person_id === actor.id || request.requested_by === actor.id);
        requests = requests.map(({ flow_json, ...request }) => ({ ...request, flow: JSON.parse(flow_json || '{}') }));
        return send(res, 200, { requests });
      }
      if (path === '/api/accounts/permit-payer-requests' && method === 'POST') {
        const body = await readBody(req);
        if (body.action === 'CREATE') {
          if (!requireRole(actor, ['permits_clerk', 'administrator']) ||
              typeof body.id !== 'string' || !body.id || typeof body.fileId !== 'string' || !body.fileId ||
              typeof body.fileNumber !== 'string' || !body.fileNumber || typeof body.clientId !== 'string' || !body.clientId ||
              typeof body.contactPersonId !== 'string' || !body.contactPersonId || typeof body.permitName !== 'string' || !body.permitName) {
            return send(res, 400, { error: 'Invalid permit payer request' });
          }
          const contact = findId.get(body.contactPersonId);
          if (!contact?.active) return send(res, 404, { error: 'Assigned Contact Person account was not found' });
          const createdAt = now();
          db.prepare(`INSERT OR IGNORE INTO permit_payer_requests
            (id,file_id,file_number,client_id,contact_person_id,permit_name,requested_by,status,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,'PENDING_CONTACT_PERSON',?,?)`)
            .run(body.id, body.fileId, body.fileNumber, body.clientId, body.contactPersonId,
              String(body.permitName).trim().slice(0, 100), actor.id, createdAt, createdAt);
          const request = db.prepare(`SELECT id,file_id,file_number,client_id,contact_person_id,permit_name,
            requested_by,status,payer,created_at,updated_at FROM permit_payer_requests WHERE id=?`).get(body.id);
          return send(res, 200, { request });
        }
        if (body.action === 'SELECT_PAYER') {
          const payer = body.payer === 'CLIENT' || body.payer === 'OFFICE' ? body.payer : null;
          const existing = typeof body.id === 'string'
            ? db.prepare('SELECT * FROM permit_payer_requests WHERE id=?').get(body.id)
            : typeof body.fileNumber === 'string' && typeof body.clientId === 'string' && typeof body.permitName === 'string'
              ? db.prepare(`SELECT * FROM permit_payer_requests WHERE file_number=? AND client_id=? AND permit_name=?
                  AND contact_person_id=? AND status='PENDING_CONTACT_PERSON' ORDER BY created_at DESC LIMIT 1`)
                  .get(body.fileNumber, body.clientId, body.permitName, actor.id)
              : undefined;
          if (!existing || existing.contact_person_id !== actor.id || existing.status !== 'PENDING_CONTACT_PERSON' || !payer) {
            return send(res, 403, { error: 'This permit payer request is no longer assigned to your account' });
          }
          const status = payer === 'CLIENT' ? 'CLIENT_PAYMENT_PENDING' : 'OFFICE_PENDING_OPERATIONS';
          db.prepare('UPDATE permit_payer_requests SET status=?,payer=?,updated_at=? WHERE id=?')
            .run(status, payer, now(), existing.id);
          const currentFlow = JSON.parse(existing.flow_json || '{}');
          const flow = { ...currentFlow, payer, status };
          db.prepare('UPDATE permit_payer_requests SET flow_json=? WHERE id=?').run(JSON.stringify(flow), existing.id);
          return send(res, 200, { ok: true, status, payer, flow });
        }
        if (body.action === 'UPDATE_FLOW') {
          const existing = typeof body.id === 'string'
            ? db.prepare('SELECT * FROM permit_payer_requests WHERE id=?').get(body.id)
            : typeof body.fileNumber === 'string' && typeof body.clientId === 'string' && typeof body.permitName === 'string'
              ? db.prepare('SELECT * FROM permit_payer_requests WHERE file_number=? AND client_id=? AND permit_name=? ORDER BY updated_at DESC LIMIT 1').get(body.fileNumber, body.clientId, body.permitName)
              : undefined;
          if (!existing || !body.flow || typeof body.flow !== 'object' || typeof body.status !== 'string') return send(res, 400, { error: 'Invalid permit workflow update' });
          const currentStatus = existing.status;
          const nextStatus = body.status;
          const transitions = {
            PENDING_CONTACT_PERSON: { contact_person: ['CLIENT_PAYMENT_PENDING', 'OFFICE_PENDING_OPERATIONS'] },
            CLIENT_PAYMENT_PENDING: { contact_person: ['CLIENT_PROOF_SUBMITTED'] },
            CLIENT_PROOF_SUBMITTED: { permits_clerk: ['PAYMENT_REFLECTED'] },
            OFFICE_PENDING_OPERATIONS: { operations_manager: ['OFFICE_PENDING_COO', 'REJECTED'] },
            OFFICE_PENDING_COO: { coo: ['OFFICE_PENDING_FINANCE', 'REJECTED'] },
            OFFICE_PENDING_FINANCE: { finance_manager: ['OFFICE_ON_QUEUE', 'OFFICE_READY_FOR_CASHIER', 'PAID', 'OFFICE_PAYMENT_AWAITING_REFLECTION'] },
            OFFICE_ON_QUEUE: { finance_manager: ['OFFICE_ON_QUEUE', 'OFFICE_READY_FOR_CASHIER', 'PAID', 'OFFICE_PAYMENT_AWAITING_REFLECTION'] },
            OFFICE_READY_FOR_CASHIER: { cashier: ['PAID', 'OFFICE_PAYMENT_AWAITING_REFLECTION'] },
            OFFICE_PAYMENT_AWAITING_REFLECTION: { finance_manager: ['OFFICE_PAYMENT_AWAITING_REFLECTION'], cashier: ['OFFICE_PAYMENT_AWAITING_REFLECTION'], permits_clerk: ['PAYMENT_REFLECTED'] },
            PAID: { finance_manager: ['PAID'], cashier: ['PAID'], permits_clerk: ['PAYMENT_REFLECTED'] },
            PAYMENT_REFLECTED: { finance_manager: ['PAYMENT_REFLECTED'], cashier: ['PAYMENT_REFLECTED'], permits_clerk: ['PAYMENT_REFLECTED'] },
          };
          const assignedContact = actor.id === existing.contact_person_id;
          const assignedPermitsClerk = actor.id === existing.requested_by || requireRole(actor, ['administrator']);
          const effectiveRole = assignedContact && ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(currentStatus) ? 'contact_person' : actor.role;
          const allowed = transitions[currentStatus]?.[effectiveRole] || [];
          if ((effectiveRole === 'contact_person' && !assignedContact) || (actor.role === 'permits_clerk' && !assignedPermitsClerk) || !allowed.includes(nextStatus)) {
            return send(res, 403, { error: 'This permit workflow step is not assigned to your account or role' });
          }
          if (effectiveRole === 'contact_person' && body.flow.payer !== existing.payer && nextStatus !== 'CLIENT_PAYMENT_PENDING' && nextStatus !== 'OFFICE_PENDING_OPERATIONS') {
            return send(res, 403, { error: 'Contact Person can only select the payer or report client payment' });
          }
          const updatedAt = now();
          db.prepare('UPDATE permit_payer_requests SET status=?,payer=?,flow_json=?,updated_at=? WHERE id=?')
            .run(nextStatus, body.flow.payer || existing.payer, JSON.stringify(body.flow), updatedAt, existing.id);
          const request = db.prepare('SELECT * FROM permit_payer_requests WHERE id=?').get(existing.id);
          const { flow_json, ...safeRequest } = request;
          return send(res, 200, { request: { ...safeRequest, flow: JSON.parse(flow_json || '{}') } });
        }
        return send(res, 400, { error: 'Unknown permit payer request action' });
      }
      if (path === '/api/accounts/permit-payer-proofs' && method === 'POST') {
        const body = await readBody(req, 15_000_000);
        const request = typeof body.requestId === 'string'
          ? db.prepare('SELECT * FROM permit_payer_requests WHERE id=?').get(body.requestId)
          : undefined;
        const match = typeof body.dataUrl === 'string' && body.dataUrl.match(/^data:(application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!request || request.contact_person_id !== actor.id || request.status !== 'CLIENT_PAYMENT_PENDING' || !match) {
          return send(res, 403, { error: 'Payment proof can only be attached by the assigned Contact Person while client payment is pending' });
        }
        const proofData = Buffer.from(match[2], 'base64');
        if (!proofData.length || proofData.length > 10_000_000) return send(res, 413, { error: 'Payment proof must be smaller than 10 MB' });
        const proofName = String(body.fileName || 'permit-payment-proof').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
        db.prepare(`INSERT INTO permit_request_proofs (request_id,proof_name,proof_mime,proof_data,uploaded_by,uploaded_at)
          VALUES (?,?,?,?,?,?) ON CONFLICT(request_id) DO UPDATE SET proof_name=excluded.proof_name,
          proof_mime=excluded.proof_mime,proof_data=excluded.proof_data,uploaded_by=excluded.uploaded_by,uploaded_at=excluded.uploaded_at`)
          .run(request.id, proofName, match[1], proofData, actor.id, now());
        return send(res, 200, { proofUrl: `/api/accounts/permit-payer-proofs/${request.id}` });
      }
      if (path.startsWith('/api/accounts/permit-payer-proofs/') && method === 'GET') {
        const requestId = path.slice('/api/accounts/permit-payer-proofs/'.length);
        const row = db.prepare(`SELECT p.proof_name,p.proof_mime,p.proof_data,r.client_id,r.contact_person_id,r.requested_by
          FROM permit_request_proofs p JOIN permit_payer_requests r ON r.id=p.request_id WHERE p.request_id=?`).get(requestId);
        if (!row || (actor.role === 'customer' && safeUser(actor).clientId !== row.client_id) ||
            (['contact_person', 'documentation_officer', 'declarant'].includes(actor.role) && actor.id !== row.contact_person_id && actor.id !== row.requested_by)) {
          return send(res, 404, { error: 'Payment proof not found' });
        }
        res.writeHead(200, {
          'Content-Type': row.proof_mime,
          'Content-Disposition': `${row.proof_mime === 'application/pdf' || row.proof_mime.startsWith('image/') ? 'inline' : 'attachment'}; filename="${row.proof_name}"`,
          'Content-Length': row.proof_data.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(row.proof_data);
      }
      if (path === '/api/accounts/permit-completions' && method === 'GET') {
        const completions = db.prepare('SELECT * FROM permit_completions ORDER BY completed_at DESC').all();
        return send(res, 200, { completions: actor.role === 'customer'
          ? completions.filter((item) => item.client_id === (safeUser(actor).clientId || ''))
          : completions });
      }
      if (path === '/api/accounts/permit-completions' && method === 'POST') {
        const body = await readBody(req);
        if (!requireRole(actor, ['permits_clerk', 'administrator']) ||
            typeof body.fileId !== 'string' || !body.fileId || typeof body.fileNumber !== 'string' || !body.fileNumber ||
            typeof body.clientId !== 'string' || !body.clientId) return send(res, 400, { error: 'Invalid permit completion record' });
        const pending = db.prepare(`SELECT COUNT(*) AS count FROM permit_payer_requests
          WHERE file_number=? AND client_id=? AND status NOT IN ('PAYMENT_REFLECTED','PAID','PERMITS_COMPLETED')`)
          .get(body.fileNumber, body.clientId).count;
        if (pending > 0) return send(res, 409, { error: 'Every permit payment must be reflected before completing permits' });
        const completedAt = now();
        db.prepare(`INSERT INTO permit_completions (id,file_id,file_number,client_id,completed_by,completed_at)
          VALUES (?,?,?,?,?,?) ON CONFLICT(file_number,client_id) DO UPDATE SET completed_by=excluded.completed_by,completed_at=excluded.completed_at`)
          .run(randomUUID(), body.fileId, body.fileNumber, body.clientId, actor.id, completedAt);
        return send(res, 200, { ok: true, completedAt });
      }
      if (path === '/api/accounts/client-charge-payments' && method === 'GET') {
        const isClientRole = ['customer', 'contact_person'].includes(actor.role);
        const rows = isClientRole
          ? db.prepare('SELECT id,file_id,file_number,client_id,contact_person_id,charge_type,amount,paid_at FROM client_charge_payments WHERE client_id=? ORDER BY paid_at DESC').all(safeUser(actor).clientId || '')
          : db.prepare('SELECT id,file_id,file_number,client_id,contact_person_id,charge_type,amount,paid_at FROM client_charge_payments ORDER BY paid_at DESC').all();
        return send(res, 200, { payments: rows.map((row) => ({ ...row, proofUrl: `/api/accounts/client-charge-proof/${row.id}` })) });
      }
      if (path === '/api/accounts/client-declaration-payments' && method === 'GET') {
        const isClientRole = ['customer', 'contact_person'].includes(actor.role);
        const rows = isClientRole
          ? db.prepare(`SELECT id,file_id,file_number,client_id,contact_person_id,requested_by,assigned_declarant_id,
              declaration_work_started_by,charge_type,client_paid_at,tax_reflected_at,tax_reflected_by
              FROM client_declaration_payments WHERE client_id=? ORDER BY client_paid_at DESC`).all(safeUser(actor).clientId || '')
          : db.prepare(`SELECT id,file_id,file_number,client_id,contact_person_id,requested_by,assigned_declarant_id,
              declaration_work_started_by,charge_type,client_paid_at,tax_reflected_at,tax_reflected_by
              FROM client_declaration_payments ORDER BY client_paid_at DESC`).all();
        return send(res, 200, { payments: rows.map((row) => ({ ...row, proofUrl: db.prepare('SELECT proof_data FROM client_declaration_payments WHERE id=?').get(row.id)?.proof_data ? `/api/accounts/client-declaration-proof/${row.id}` : undefined })) });
      }
      if (path.startsWith('/api/accounts/client-declaration-proof/') && method === 'GET') {
        const id = path.slice('/api/accounts/client-declaration-proof/'.length);
        const row = db.prepare('SELECT client_id,proof_mime,proof_name,proof_data FROM client_declaration_payments WHERE id=?').get(id);
        if (!row?.proof_data || (['customer', 'contact_person'].includes(actor.role) && safeUser(actor).clientId !== row.client_id)) return send(res, 404, { error: 'Payment proof not found' });
        res.writeHead(200, {
          'Content-Type': row.proof_mime,
          'Content-Disposition': `${row.proof_mime === 'application/pdf' || row.proof_mime.startsWith('image/') ? 'inline' : 'attachment'}; filename="${row.proof_name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
          'Content-Length': row.proof_data.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(row.proof_data);
      }
      if (path === '/api/accounts/client-declaration-payments' && method === 'POST') {
        const body = await readBody(req, 15_000_000);
        const user = safeUser(actor);
        const chargeType = String(body.chargeType || '');
        const identityValid = typeof body.fileNumber === 'string' && !!body.fileNumber &&
          typeof body.clientId === 'string' && !!body.clientId;
        if (!identityValid || chargeType !== 'TAX') return send(res, 400, { error: 'Invalid declaration tax payment confirmation' });

        if (body.action === 'REPORT_PAID') {
          if (!['contact_person', 'documentation_officer'].includes(actor.role) || user.id !== body.contactPersonId ||
              typeof body.fileId !== 'string' || !body.fileId || typeof body.contactPersonId !== 'string' || !body.contactPersonId ||
              (actor.role === 'contact_person' && user.clientId !== body.clientId)) {
            return send(res, 403, { error: 'Only the assigned client contact can report this payment' });
          }
          let proofMime = null;
          let proofName = null;
          let proofData = null;
          if (body.proofDataUrl) {
            const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(body.proofDataUrl);
            proofMime = match?.[1] || '';
            const permitted = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png', 'image/webp'];
            if (!match || !permitted.includes(proofMime)) return send(res, 400, { error: 'Attach a PDF, document, or photo' });
            proofData = Buffer.from(match[2], 'base64');
            if (!proofData.length || proofData.length > 10_000_000) return send(res, 400, { error: 'Payment proof must be under 10 MB' });
            proofName = String(body.proofName || 'tax-payment-proof').slice(0, 180);
          }
          const existing = db.prepare(`SELECT id FROM client_declaration_payments
            WHERE file_number=? AND client_id=? AND charge_type=?`).get(body.fileNumber, body.clientId, chargeType);
          const id = existing?.id || randomUUID();
          const paidAt = now();
          db.prepare(`INSERT INTO client_declaration_payments
            (id,file_id,file_number,client_id,contact_person_id,requested_by,assigned_declarant_id,declaration_work_started_by,
             charge_type,client_paid_at,proof_mime,proof_name,proof_data)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(file_number,client_id,charge_type) DO UPDATE SET
              file_id=excluded.file_id,contact_person_id=excluded.contact_person_id,
              requested_by=COALESCE(excluded.requested_by,client_declaration_payments.requested_by),
              assigned_declarant_id=COALESCE(excluded.assigned_declarant_id,client_declaration_payments.assigned_declarant_id),
              declaration_work_started_by=COALESCE(excluded.declaration_work_started_by,client_declaration_payments.declaration_work_started_by),
              client_paid_at=excluded.client_paid_at,
              proof_mime=COALESCE(excluded.proof_mime,client_declaration_payments.proof_mime),
              proof_name=COALESCE(excluded.proof_name,client_declaration_payments.proof_name),
              proof_data=COALESCE(excluded.proof_data,client_declaration_payments.proof_data)`)
            .run(id, body.fileId, body.fileNumber, body.clientId, body.contactPersonId,
              body.requestedBy || null, body.assignedDeclarantId || null, body.declarationWorkStartedBy || null,
              chargeType, paidAt, proofMime, proofName, proofData);
          const payment = db.prepare(`SELECT id,file_id,file_number,client_id,contact_person_id,requested_by,
            assigned_declarant_id,declaration_work_started_by,charge_type,client_paid_at,tax_reflected_at,tax_reflected_by
            FROM client_declaration_payments WHERE id=?`).get(id);
          const hasProof = !!proofData || !!db.prepare('SELECT proof_data FROM client_declaration_payments WHERE id=?').get(id)?.proof_data;
          return send(res, 200, { payment: { ...payment, proofUrl: hasProof ? `/api/accounts/client-declaration-proof/${id}` : undefined } });
        }

        if (body.action === 'CONFIRM_TAX') {
          if (!['declarant', 'declaration_manager'].includes(actor.role)) return send(res, 403, { error: 'Only Declaration can confirm tax reflection' });
          const existing = db.prepare(`SELECT * FROM client_declaration_payments
            WHERE file_number=? AND client_id=? AND charge_type='TAX'`).get(body.fileNumber, body.clientId);
          if (!existing) return send(res, 404, { error: 'No client tax payment is awaiting confirmation for this file' });
          if (actor.role === 'declarant' && ![existing.requested_by, existing.assigned_declarant_id, existing.declaration_work_started_by].includes(user.id)) {
            return send(res, 403, { error: 'This tax payment is assigned to a different Declarant' });
          }
          const reflectedAt = now();
          db.prepare('UPDATE client_declaration_payments SET tax_reflected_at=?,tax_reflected_by=? WHERE id=?').run(reflectedAt, user.id, existing.id);
          const payment = db.prepare(`SELECT id,file_id,file_number,client_id,contact_person_id,requested_by,
            assigned_declarant_id,declaration_work_started_by,charge_type,client_paid_at,tax_reflected_at,tax_reflected_by
            FROM client_declaration_payments WHERE id=?`).get(existing.id);
          return send(res, 200, { payment: { ...payment, proofUrl: existing.proof_data ? `/api/accounts/client-declaration-proof/${existing.id}` : undefined } });
        }
        return send(res, 400, { error: 'Unknown declaration payment action' });
      }
      if (path.startsWith('/api/accounts/client-charge-proof/') && method === 'GET') {
        const id = path.slice('/api/accounts/client-charge-proof/'.length);
        const row = db.prepare('SELECT client_id,proof_mime,proof_name,proof_data FROM client_charge_payments WHERE id=?').get(id);
        if (!row || (['customer', 'contact_person'].includes(actor.role) && safeUser(actor).clientId !== row.client_id)) return send(res, 404, { error: 'Payment proof not found' });
        res.writeHead(200, {
          'Content-Type': row.proof_mime,
          'Content-Disposition': `${row.proof_mime === 'application/pdf' || row.proof_mime.startsWith('image/') ? 'inline' : 'attachment'}; filename="${row.proof_name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
          'Content-Length': row.proof_data.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(row.proof_data);
      }
      if (path === '/api/accounts/client-charge-payments' && method === 'POST') {
        const body = await readBody(req, 15_000_000);
        const user = safeUser(actor);
        const chargeType = String(body.chargeType || '');
        if (!['PORT', 'SWISSPORT', 'DELIVERY_ORDER', 'DELIVERY_ORDER_APPLICATION', 'CUSTOMS_WAREHOUSE_RENT', 'DEMURRAGE'].includes(chargeType) ||
            !['contact_person', 'documentation_officer', 'declarant'].includes(actor.role) ||
            user.id !== body.contactPersonId ||
            (actor.role === 'contact_person' && user.clientId !== body.clientId) ||
            typeof body.fileId !== 'string' || !body.fileId ||
            typeof body.fileNumber !== 'string' || !body.fileNumber ||
            typeof body.clientId !== 'string' || !body.clientId ||
            !Number.isFinite(body.amount) || body.amount <= 0 ||
            typeof body.proofDataUrl !== 'string') return send(res, 400, { error: 'Invalid client payment confirmation' });
        const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(body.proofDataUrl);
        const mime = match?.[1] || '';
        const permitted = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png', 'image/webp'];
        if (!match || !permitted.includes(mime)) return send(res, 400, { error: 'Attach a PDF, document, or photo' });
        const proof = Buffer.from(match[2], 'base64');
        if (!proof.length || proof.length > 10_000_000) return send(res, 400, { error: 'Payment proof must be under 10 MB' });
        const existing = db.prepare('SELECT id,amount FROM client_charge_payments WHERE file_number=? AND client_id=? AND charge_type=?').get(body.fileNumber, body.clientId, chargeType);
        if (existing && existing.amount !== body.amount) return send(res, 409, { error: 'A different amount was already confirmed for this charge' });
        const id = existing?.id || randomUUID();
        const paidAt = now();
        const proofName = String(body.proofName || 'payment-proof').slice(0, 180);
        db.prepare(`INSERT INTO client_charge_payments
          (id,file_id,file_number,client_id,contact_person_id,charge_type,amount,paid_at,proof_mime,proof_name,proof_data)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(file_number,client_id,charge_type) DO UPDATE SET
            file_id=excluded.file_id,contact_person_id=excluded.contact_person_id,
            paid_at=excluded.paid_at,proof_mime=excluded.proof_mime,
            proof_name=excluded.proof_name,proof_data=excluded.proof_data`)
          .run(id, body.fileId, body.fileNumber, body.clientId, body.contactPersonId, chargeType, body.amount, paidAt, mime, proofName, proof);
        return send(res, 200, { payment: { id, file_id: body.fileId, file_number: body.fileNumber, client_id: body.clientId, contact_person_id: body.contactPersonId, charge_type: chargeType, amount: body.amount, paid_at: paidAt, proofUrl: `/api/accounts/client-charge-proof/${id}` } });
      }
      if (path === '/api/accounts/change-password' && method === 'POST') {
        const body = await readBody(req);
        if (!requirePassword(body.newPassword)) return send(res, 400, { error: 'Use a password of at least 8 characters' });
        const actual = Buffer.from(actor.password_hash, 'hex');
        const supplied = Buffer.from(passwordHash(String(body.currentPassword || ''), actor.salt), 'hex');
        if (!timingSafeEqual(actual, supplied)) return send(res, 403, { error: 'Current password is incorrect' });
        if (timingSafeEqual(actual, Buffer.from(passwordHash(body.newPassword, actor.salt), 'hex'))) return send(res, 400, { error: 'Choose a different password' });
        const { salt, hash } = makePassword(body.newPassword);
        db.prepare('UPDATE accounts SET salt=?,password_hash=?,password_changed_at=? WHERE id=?').run(salt, hash, now(), actor.id);
        audit.run(now(), actor.id, actor.id, 'password_changed', 'User changed own password');
        db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(actor.id, tokenHash((req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || ''));
        return send(res, 200, { ok: true });
      }
      if (path === '/api/accounts/register' && method === 'POST') {
        if (!requireRole(actor, ['administrator', 'hr_manager'])) return send(res, 403, { error: 'Access denied' });
        const body = await readBody(req);
        if (actor.role === 'hr_manager' && body.role === 'administrator') return send(res, 403, { error: 'Administrator accounts require an Administrator' });
        const email = emailOf(body.email);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !requirePassword(body.password) || !body.name || !body.role || findEmail.get(email)) return send(res, 400, { error: 'Invalid or duplicate account details' });
        const user = {
          id: randomUUID(), email, name: String(body.name).trim(), role: String(body.role), userType: body.userType,
          department: body.department, phone: body.phone, clientId: body.clientId, truckSize: body.truckSize,
          isActive: true, createdAt: now(), updatedAt: now(), createdBy: actor.id,
        };
        const { salt, hash } = makePassword(body.password);
        insert.run(user.id, email, user.role, JSON.stringify(user), 1, salt, hash, now(), now());
        audit.run(now(), actor.id, user.id, 'account_created', 'Account registered');
        return send(res, 201, { user });
      }
      if (path === '/api/accounts/update' && method === 'POST') {
        if (!requireRole(actor, ['administrator', 'hr_manager'])) return send(res, 403, { error: 'Access denied' });
        const body = await readBody(req);
        const row = findId.get(String(body.id || ''));
        if (!row) return send(res, 404, { error: 'Account not found' });
        if (actor.role === 'hr_manager' && (row.role === 'administrator' || body.changes?.role === 'administrator')) return send(res, 403, { error: 'Administrator accounts require an Administrator' });
        if (row.id === actor.id && body.changes?.role && body.changes.role !== actor.role) return send(res, 400, { error: 'Cannot change your own role' });
        const allowed = ['name', 'role', 'userType', 'department', 'phone', 'clientId', 'truckSize'];
        const changes = Object.fromEntries(allowed.filter((key) => Object.hasOwn(body.changes || {}, key)).map((key) => [key, body.changes[key]]));
        const user = { ...safeUser(row), ...changes, updatedAt: now() };
        db.prepare('UPDATE accounts SET role=?,profile=? WHERE id=?').run(user.role, JSON.stringify(user), row.id);
        audit.run(now(), actor.id, row.id, 'account_updated', Object.keys(changes).join(', '));
        return send(res, 200, { user });
      }
      if (path === '/api/accounts/set-active' && method === 'POST') {
        if (!requireRole(actor, ['administrator', 'hr_manager'])) return send(res, 403, { error: 'Access denied' });
        const body = await readBody(req);
        const row = findId.get(String(body.id || ''));
        if (!row) return send(res, 404, { error: 'Account not found' });
        if (actor.role === 'hr_manager' && row.role === 'administrator') return send(res, 403, { error: 'Administrator accounts require an Administrator' });
        if (row.id === actor.id && body.active === false) return send(res, 400, { error: 'Cannot deactivate your own account' });
        const active = body.active === true;
        const user = { ...safeUser(row), isActive: active, updatedAt: now() };
        db.prepare('UPDATE accounts SET active=?,profile=? WHERE id=?').run(active ? 1 : 0, JSON.stringify(user), row.id);
        if (!active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.id);
        audit.run(now(), actor.id, row.id, active ? 'account_activated' : 'account_deactivated', '');
        return send(res, 200, { user });
      }
      if (path === '/api/accounts/admin' && method === 'GET') {
        if (actor.role !== 'administrator') return send(res, 403, { error: 'Administrator only' });
        const accounts = db.prepare('SELECT id,email,role,active,password_changed_at,created_at FROM accounts ORDER BY email').all();
        const history = db.prepare(`SELECT a.id,a.at,a.actor_id,a.target_id,a.action,a.detail,
          actor.email AS actor_email,target.email AS target_email FROM credential_audit a
          LEFT JOIN accounts actor ON actor.id=a.actor_id LEFT JOIN accounts target ON target.id=a.target_id
          ORDER BY a.id DESC LIMIT 500`).all();
        return send(res, 200, { accounts: accounts.map((item) => ({ ...item, active: Boolean(item.active) })), history });
      }
      if (path === '/api/accounts/reset-password' && method === 'POST') {
        if (actor.role !== 'administrator') return send(res, 403, { error: 'Administrator only' });
        const body = await readBody(req);
        const row = findId.get(String(body.id || ''));
        if (!row) return send(res, 404, { error: 'Account not found' });
        if (!requirePassword(body.newPassword)) return send(res, 400, { error: 'Use a password of at least 8 characters' });
        const { salt, hash } = makePassword(body.newPassword);
        db.prepare('UPDATE accounts SET salt=?,password_hash=?,password_changed_at=? WHERE id=?').run(salt, hash, now(), row.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.id);
        audit.run(now(), actor.id, row.id, 'password_reset', 'Administrator reset password');
        return send(res, 200, { ok: true });
      }
      if (path === '/api/accounts/import' && method === 'POST') {
        if (actor.role !== 'administrator') return send(res, 403, { error: 'Administrator only' });
        const body = await readBody(req);
        if (!Array.isArray(body.users) || body.users.length > 500) return send(res, 400, { error: 'Invalid account import' });
        let imported = 0;
        for (const item of body.users) {
          const user = item?.user;
          const credential = item?.credential;
          const email = emailOf(user?.email);
          if (!email || findEmail.get(email) || !user?.role || !credential || credential.email !== email) continue;
          let salt = credential.salt;
          let hash = credential.passwordHash;
          if (!/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{64}$/.test(hash || '')) {
            if (!requirePassword(credential.password)) continue;
            ({ salt, hash } = makePassword(credential.password));
          }
          const id = typeof user.id === 'string' && user.id && !findId.get(user.id) ? user.id : randomUUID();
          const profile = { ...user, id, email, createdBy: user.createdBy || actor.id };
          insert.run(id, email, String(user.role), JSON.stringify(profile), user.isActive === false ? 0 : 1, salt, hash, now(), now());
          audit.run(now(), actor.id, id, 'account_imported', 'Imported from this browser');
          imported++;
        }
        return send(res, 200, { imported });
      }
      return send(res, 404, { error: 'Unknown account endpoint' });
    } catch (error) {
      console.error('Account API error:', error);
      return send(res, 500, { error: 'Account database error' });
    }
  };
  return { api, db };
}
