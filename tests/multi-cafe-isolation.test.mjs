import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ApiClient } from '../scripts/lib/api-client.mjs';
import { buildSnapshot, buildStaffRecords } from '../scripts/lib/snapshot.mjs';

const TENANT_A = 'rest_isolation_a';
const TENANT_B = 'rest_isolation_b';
const SERVICE_KEY = 'isolation-service-key';
const ANON_KEY = 'isolation-anon-key';
const SESSION_SECRET_A = 'isolation-cafe-a-session-secret-0001';
const SESSION_SECRET_B = 'isolation-cafe-b-session-secret-0002';
const PASSWORDS = { a: 'tenant-a-owner-secret', b: 'tenant-b-owner-secret' };
const OWNER_IDS = {
  a: '00000000-0000-4000-8000-0000000000a1',
  b: '00000000-0000-4000-8000-0000000000b1',
};
const EMAILS = { a: 'owner-a@isolation.test', b: 'owner-b@isolation.test' };
const PHONE_B = '+919876543210';
const GUEST_B = 'guest_isolation_b_0001';
const CYCLES = 20;

let postgrest;
let postgrestUrl;
let rows;
let authSessions;
let authUsers;
let rateLimits;
let servers = [];
let serverLogs = [];
let nextBin;

function makeSnapshot(restaurantId, name, slug) {
  const snapshot = buildSnapshot({
    restaurantId,
    slug,
    name,
    tableCount: 1,
    menu: { categories: [], items: [], groups: [] },
    businessType: 'cafe',
    tagline: '',
    email: '',
    staff: buildStaffRecords(name),
  });
  snapshot.tables[0].qrToken = randomBytes(32).toString('base64url');
  return snapshot;
}

const snapshotA = makeSnapshot(TENANT_A, 'Café A', 'cafe-a');
const snapshotB = makeSnapshot(TENANT_B, 'Café B', 'cafe-b');
snapshotB.customers.push({
  id: 'customer_b',
  restaurantId: TENANT_B,
  guestToken: GUEST_B,
  phone: PHONE_B,
  name: 'Private Guest B',
  createdAt: new Date().toISOString(),
});

function rowFor(snapshot) {
  return {
    restaurant_id: snapshot.restaurant.id,
    data: snapshot,
    version: snapshot.version,
    updated_at: snapshot.generatedAt,
  };
}

async function startPostgrest() {
  rows = new Map([
    [TENANT_A, rowFor(snapshotA)],
    [TENANT_B, rowFor(snapshotB)],
  ]);
  authSessions = new Map();
  authUsers = new Map([
    [EMAILS.a, { id: OWNER_IDS.a, password: PASSWORDS.a }],
    [EMAILS.b, { id: OWNER_IDS.b, password: PASSWORDS.b }],
  ]);
  rateLimits = new Map();

  postgrest = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const restaurantId = (url.searchParams.get('restaurant_id') ?? '').replace(/^eq\./, '');
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      const send = (status, data) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(data));
      };
      const payload = body ? JSON.parse(body) : {};

      if (url.pathname === '/auth/v1/token') {
        if (request.headers.apikey !== ANON_KEY) return send(401, { message: 'anon key required' });
        const user = authUsers.get(payload.email);
        if (!user || user.password !== payload.password) {
          return send(400, { message: 'Invalid login credentials', code: 'invalid_credentials' });
        }
        const now = new Date().toISOString();
        return send(200, {
          access_token: `access-${user.id}`,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: `refresh-${user.id}`,
          user: {
            id: user.id,
            aud: 'authenticated',
            role: 'authenticated',
            email: payload.email,
            email_confirmed_at: now,
            app_metadata: { provider: 'email', providers: ['email'] },
            user_metadata: {},
            created_at: now,
            updated_at: now,
            is_anonymous: false,
          },
        });
      }

      if (request.headers.apikey !== SERVICE_KEY) return send(401, { message: 'service role required' });

      if (url.pathname === '/rest/v1/rpc/consume_staff_login_attempt') {
        const count = rateLimits.get(payload.p_key_hash) ?? 0;
        if (count >= 10000) return send(200, false);
        rateLimits.set(payload.p_key_hash, count + 1);
        return send(200, true);
      }

      if (url.pathname === '/rest/v1/staff') {
        const authUserId = (url.searchParams.get('auth_user_id') ?? '').replace(/^eq\./, '');
        const matches = [...authUsers.entries()]
          .filter(([, user]) => user.id === authUserId)
          .map(([email, user]) => ({
            auth_user_id: user.id,
            email,
            name: email === EMAILS.a ? 'Café A Owner' : 'Café B Owner',
            role: 'owner',
            restaurant_id: email === EMAILS.a ? TENANT_A : TENANT_B,
            account_status: 'active',
          }))
          .filter((staff) => staff.restaurant_id === restaurantId);
        return send(200, matches);
      }

      if (url.pathname === '/rest/v1/staff_auth_sessions') {
        const sessionId = (url.searchParams.get('session_id') ?? '').replace(/^eq\./, '');
        if (request.method === 'POST') {
          authSessions.set(payload.session_id, payload);
          return send(201, []);
        }
        if (request.method === 'PATCH') {
          const session = authSessions.get(sessionId);
          if (!session || session.restaurant_id !== restaurantId || session.revoked_at) return send(200, []);
          Object.assign(session, payload);
          return send(200, []);
        }
        const session = authSessions.get(sessionId);
        if (!session || session.restaurant_id !== restaurantId || session.revoked_at) return send(200, []);
        if (new Date(session.expires_at).getTime() <= Date.now()) return send(200, []);
        return send(200, [{
          session_id: session.session_id,
          auth_user_id: session.auth_user_id,
          created_at: session.created_at,
          expires_at: session.expires_at,
          revoked_at: session.revoked_at ?? null,
        }]);
      }

      if (url.pathname !== '/rest/v1/app_states') return send(404, { message: 'not found' });
      const row = rows.get(restaurantId);
      if (request.method === 'GET') return send(200, row ? [{ data: row.data, version: row.version }] : []);
      if (request.method === 'POST') {
        rows.set(payload.restaurant_id, payload);
        return send(201, []);
      }
      if (request.method === 'PATCH') {
        const expectedVersion = Number((url.searchParams.get('version') ?? '').replace(/^eq\./, ''));
        if (!row || row.version !== expectedVersion) return send(200, []);
        Object.assign(row, payload);
        return send(200, [{ version: row.version }]);
      }
      return send(405, { message: 'method not allowed' });
    });
  });
  await new Promise((resolve) => postgrest.listen(0, '127.0.0.1', resolve));
  const address = postgrest.address();
  assert.ok(address && typeof address === 'object');
  postgrestUrl = `http://127.0.0.1:${address.port}`;
}

function startWorker(port, restaurantId, sessionSecret, distDir) {
  const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port)], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NEXT_DIST_DIR: distDir,
      SKIP_OPENNEXT_DEV_INIT: '1',
      NEXT_TELEMETRY_DISABLED: '1',
      TF_DEMO_AUTH: 'off',
      DATA_ADAPTER: 'supabase',
      NEXT_PUBLIC_SUPABASE_URL: postgrestUrl,
      SUPABASE_AUTH_ANON_KEY: ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      SUPABASE_RESTAURANT_ID: restaurantId,
      SESSION_SECRET: sessionSecret,
    },
  });
  servers.push(child);
  const logs = [];
  serverLogs.push(logs);
  child.stdout.on('data', (chunk) => logs.push(String(chunk)));
  child.stderr.on('data', (chunk) => logs.push(String(chunk)));
  return child;
}

async function waitForWorker(base, logIndex = 0) {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/health`);
      const body = await response.json();
      if (response.ok && body?.ok === true && body?.adapter === 'supabase') return;
    } catch {
      // Still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Worker ${base} did not become healthy. Logs:\n${(serverLogs[logIndex] ?? []).join('').slice(-4000)}`);
}

function cookieFrom(login) {
  return typeof login.headers.getSetCookie === 'function'
    ? login.headers.getSetCookie().map((value) => value.split(';')[0]).filter(Boolean).join('; ')
    : '';
}

/** Produce a cookie signed by café B whose session record belongs to B but names café A's staff id. */
function forgedCrossTenantCookie() {
  const sid = 'forged-cross-tenant-sid';
  const now = new Date();
  authSessions.set(sid, {
    session_id: sid,
    auth_user_id: OWNER_IDS.a,
    restaurant_id: TENANT_B,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 60_000).toISOString(),
    revoked_at: null,
  });
  const payload = {
    v: 1,
    sid,
    staffId: OWNER_IDS.a,
    iat: Math.floor(now.getTime() / 1000),
    exp: Math.floor(now.getTime() / 1000) + 60,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', SESSION_SECRET_B).update(body).digest('base64url');
  return `tf_session=${body}.${signature}`;
}

before(async () => {
  nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  for (const dir of ['.next-isolation-a', '.next-isolation-b']) {
    fs.rmSync(path.join(process.cwd(), dir), { recursive: true, force: true });
  }
  await startPostgrest();
  startWorker(3111, TENANT_A, SESSION_SECRET_A, '.next-isolation-a');
  startWorker(3112, TENANT_B, SESSION_SECRET_B, '.next-isolation-b');
  await Promise.all([
    waitForWorker('http://127.0.0.1:3111', 0),
    waitForWorker('http://127.0.0.1:3112', 1),
  ]);
});

after(async () => {
  for (const child of servers) {
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await stopped;
    }
  }
  if (postgrest) await new Promise((resolve) => postgrest.close(resolve));
});

test(`two café Workers complete ${CYCLES} isolation cycles without reading or changing each other`, async () => {
  const workerA = new ApiClient('http://127.0.0.1:3111');
  const workerB = new ApiClient('http://127.0.0.1:3112');
  const forgedCookie = forgedCrossTenantCookie();
  const tokenA = snapshotA.tables[0].qrToken;
  const tokenB = snapshotB.tables[0].qrToken;

  for (let cycle = 1; cycle <= CYCLES; cycle += 1) {
    const label = `cycle ${cycle}`;
    const loginA = await workerA.login(EMAILS.a, PASSWORDS.a);
    assert.equal(loginA.status, 200, `${label} login A: ${loginA.text}`);
    assert.equal(loginA.json.session.restaurantId, TENANT_A, label);
    const cookieA = cookieFrom(loginA);
    assert.match(cookieA, /tf_session=/, label);

    const loginB = await workerB.login(EMAILS.b, PASSWORDS.b);
    assert.equal(loginB.status, 200, `${label} login B: ${loginB.text}`);
    assert.equal(loginB.json.session.restaurantId, TENANT_B, label);
    const cookieB = cookieFrom(loginB);
    assert.match(cookieB, /tf_session=/, label);

    // A cookie from A is invalid on B, so the request falls back to the public
    // guest view instead of granting staff access to café B.
    const crossState = await workerB.get('/api/state', { cookie: cookieA });
    assert.equal(crossState.status, 200, `${label} cross cookie state: ${crossState.text}`);
    assert.equal(crossState.json.restaurant.id, TENANT_B, label);
    assert.deepEqual(crossState.json.staff, [], `${label} cross cookie exposed staff`);
    assert.deepEqual(crossState.json.tables, [], `${label} cross cookie exposed tables`);
    const crossMutation = await workerB.mutate({
      type: 'UPDATE_RESTAURANT_PROFILE',
      profile: { name: 'Hijacked', slug: 'cafe-b', tagline: '', logoText: 'H', address: '', phone: '', email: '', gstin: '' },
    }, { cookie: cookieA });
    assert.ok([401, 403].includes(crossMutation.status), `${label} cross mutation: ${crossMutation.text}`);

    // Even with a correctly signed B cookie, A's staff id must not resolve to B staff.
    const forgedState = await workerB.get('/api/state', { cookie: forgedCookie });
    assert.equal(forgedState.status, 200, `${label} forged state: ${forgedState.text}`);
    assert.equal(forgedState.json.restaurant.id, TENANT_B, label);
    assert.deepEqual(forgedState.json.staff, [], `${label} forged cookie exposed staff`);

    // Café A's staff identity must not be able to sign in to café B.
    assert.equal((await workerB.login(EMAILS.a, PASSWORDS.a)).status, 401, label);

    // Café A's QR token must not unlock a table on café B.
    const bWithTokenA = await workerB.get(`/api/state?table=1&k=${encodeURIComponent(tokenA)}`, { cookie: '' });
    assert.equal(bWithTokenA.status, 200, label);
    assert.deepEqual(bWithTokenA.json.tables, [], `${label} A QR token resolved on B`);

    // Café B's own guest sees only its own table, never another guest's phone/name.
    const bWithTokenB = await workerB.get(`/api/state?table=1&k=${encodeURIComponent(tokenB)}`, {
      cookie: '',
      headers: { 'x-guest-token': GUEST_B },
    });
    assert.equal(bWithTokenB.status, 200, label);
    assert.deepEqual(bWithTokenB.json.tables.map((table) => table.tableNumber), [1], label);
    assert.ok(!JSON.stringify(bWithTokenA.json).includes(PHONE_B), `${label} phone leaked to guest`);
    assert.deepEqual(bWithTokenA.json.customers, [], `${label} customers leaked to guest`);
    assert.deepEqual(bWithTokenB.json.customers.map((customer) => customer.guestToken), [GUEST_B], `${label} wrong customer visible`);
    assert.ok(bWithTokenB.json.customers.every((customer) => customer.phone === ''), `${label} phone leaked to guest`);

    // Café B's valid owner can write, and café A's snapshot stays byte-for-byte unchanged.
    const beforeA = JSON.stringify(rows.get(TENANT_A));
    const writeB = await workerB.mutate({
      type: 'UPDATE_RESTAURANT_PROFILE',
      profile: { name: `Café B ${cycle}`, slug: 'cafe-b', tagline: '', logoText: 'CB', address: '', phone: '', email: '', gstin: '' },
    }, { cookie: cookieB });
    assert.equal(writeB.status, 200, `${label} write B: ${writeB.text}`);
    assert.equal(writeB.json.restaurant.id, TENANT_B, label);
    assert.equal(JSON.stringify(rows.get(TENANT_A)), beforeA, `${label} B write changed A`);
    assert.equal(JSON.stringify(rows.get(TENANT_B)).includes(PHONE_B), true, `${label} B lost its own customer`);
  }
});
