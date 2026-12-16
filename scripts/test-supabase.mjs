#!/usr/bin/env node
/**
 * End-to-end data-path verification against a real Supabase project.
 *
 * This script never touches the live café tenant. It provisions two throwaway
 * tenants (`test_run_<timestamp>` and `..._b`), starts a local Next.js server
 * pointed at the first one, and exercises the same HTTP API the Worker exposes:
 *
 *  - guest QR scoping and QR-token enforcement
 *  - 16 concurrent PLACE_ORDER calls (optimistic versioning)
 *  - staff login, kitchen role denial, owner/manager transitions
 *  - cash request + confirmation, feedback, loyalty stamp
 *  - logout and server-side session revocation
 *  - shared login lockout
 *  - public signup disabled
 *  - cross-tenant isolation (payload restaurantId is discarded)
 *
 * Everything the run creates is deleted afterwards. The café snapshot is
 * fingerprinted before and after and must be byte-identical.
 *
 * Usage:
 *   node scripts/test-supabase.mjs [--port 3210] [--keep]
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { loadLocalEnv, rest, authAdmin, requireEnv, fail, randomPassword, parseArgs, table } from './lib/common.mjs';
import { buildSnapshot, buildRestaurantRow, buildStaffRecords } from './lib/snapshot.mjs';
import { ApiClient, waitForHealth } from './lib/api-client.mjs';

loadLocalEnv();

const args = parseArgs();
const keep = Boolean(args.keep);
const port = Number(args.port ?? 3210);
const baseUrl = `http://127.0.0.1:${port}`;
const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
const tenantA = `test_run_${stamp}`;
const tenantB = `test_run_${stamp}_b`;
const slugA = `test-run-${stamp}`;
const slugB = `test-run-${stamp}-b`;
const marker = `data-test-${stamp}`;
const testSecret = crypto.randomBytes(32).toString('base64url');
const created = { authUserIds: [], tenants: [] };
const results = [];

const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
const logFile = path.join(process.cwd(), '.local', `test-server-${stamp}.log`);

function fingerprint(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

async function step(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push([name, 'PASS', `${Date.now() - started}ms`, detail ?? '']);
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    results.push([name, 'FAIL', `${Date.now() - started}ms`, error.message]);
    console.log(`FAIL  ${name} — ${error.message}`);
    throw error;
  }
}

async function readTenant(restaurantId) {
  const response = await rest(
    `app_states?select=data,version&restaurant_id=eq.${encodeURIComponent(restaurantId)}`,
  );
  if (!response.ok) fail(`read app_states ${restaurantId}`, response);
  const row = (response.json ?? [])[0];
  return row ? { data: row.data, version: Number(row.version), fingerprint: fingerprint(row.data) } : null;
}

async function createAuthUser(email, password, name, role) {
  const response = await authAdmin('users', {
    method: 'POST',
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { name, role, purpose: 'dineloop-data-path-test' },
    },
  });
  if (!response.ok) fail(`create auth user ${email}`, response);
  created.authUserIds.push(response.json.id);
  return response.json.id;
}

async function provisionTenant({ restaurantId, slug, name, tableCount, menu, staff, emails }) {
  const snapshot = buildSnapshot({
    restaurantId,
    slug,
    name,
    tableCount,
    menu,
    tagline: 'Throwaway data-path verification tenant.',
    email: emails.owner,
    staff,
  });
  const row = buildRestaurantRow(snapshot);
  const insertRestaurant = await rest('restaurants', {
    method: 'POST',
    body: [row],
    prefer: 'return=representation',
  });
  if (!insertRestaurant.ok) fail(`insert restaurant ${restaurantId}`, insertRestaurant);
  created.tenants.push(restaurantId);

  const insertState = await rest('app_states', {
    method: 'POST',
    body: [
      {
        restaurant_id: restaurantId,
        data: snapshot,
        version: snapshot.version,
        updated_at: snapshot.generatedAt,
      },
    ],
    prefer: 'return=representation',
  });
  if (!insertState.ok) fail(`insert app_states ${restaurantId}`, insertState);

  const staffRows = [];
  for (const member of staff) {
    const email = emails[member.role];
    const password = randomPassword(30);
    const authUserId = await createAuthUser(email, password, member.name, member.role);
    staffRows.push({
      id: `${restaurantId}_${member.id}`,
      restaurant_id: restaurantId,
      name: member.name,
      role: member.role,
      account_status: 'active',
      auth_user_id: authUserId,
    });
    emails[`${member.role}Password`] = password;
    emails[`${member.role}UserId`] = authUserId;
  }
  const insertStaff = await rest('staff', {
    method: 'POST',
    body: staffRows,
    prefer: 'return=representation',
  });
  if (!insertStaff.ok) fail(`insert staff ${restaurantId}`, insertStaff);

  return snapshot;
}

function startServer(restaurantId) {
  if (!fs.existsSync(nextBin)) throw new Error('Next.js binary not found. Run npm install first.');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const logHandle = fs.openSync(logFile, 'a');
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    NEXT_TELEMETRY_DISABLED: '1',
    DATA_ADAPTER: 'supabase',
    SUPABASE_RESTAURANT_ID: restaurantId,
    TF_DEMO_AUTH: 'off',
    SESSION_SECRET: testSecret,
  };
  const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port)], {
    cwd: process.cwd(),
    env,
    stdio: ['ignore', logHandle, logHandle],
    windowsHide: true,
  });
  child.__logFile = logFile;
  return child;
}

function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function cleanup() {
  if (keep) {
    console.log(`\n--keep set: leaving ${tenantA}, ${tenantB} and their Auth users in place.`);
    return;
  }
  for (const restaurantId of created.tenants) {
    const deleted = await rest(`restaurants?id=eq.${encodeURIComponent(restaurantId)}`, { method: 'DELETE' });
    if (!deleted.ok) console.error(`cleanup: failed to delete ${restaurantId} (HTTP ${deleted.status})`);
  }
  for (const userId of created.authUserIds) {
    const deleted = await authAdmin(`users/${userId}`, { method: 'DELETE' });
    if (!deleted.ok && deleted.status !== 404) {
      console.error(`cleanup: failed to delete auth user ${userId} (HTTP ${deleted.status})`);
    }
  }
}

async function main() {
  requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  requireEnv('SUPABASE_AUTH_ANON_KEY');
  const { url, anonKey } = { url: requireEnv('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, ''), anonKey: requireEnv('SUPABASE_AUTH_ANON_KEY') };

  const liveRestaurantId = process.env.SUPABASE_RESTAURANT_ID?.trim() ?? '';
  const liveBefore =
    liveRestaurantId && liveRestaurantId !== tenantA && liveRestaurantId !== tenantB
      ? await readTenant(liveRestaurantId).catch(() => null)
      : null;

  const menu = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'starter-menu.json'), 'utf8'));
  const menuWithoutGroups = menu.items.filter((item) => (item.groupIds ?? []).length === 0);
  assert.ok(menuWithoutGroups.length > 0, 'starter menu must have at least one item without option groups');

  const staffA = buildStaffRecords('Test Run');
  const emailsA = {
    owner: `dineloop.test.${stamp}.owner@example.com`,
    manager: `dineloop.test.${stamp}.manager@example.com`,
    kitchen: `dineloop.test.${stamp}.kitchen@example.com`,
  };
  const emailsB = {
    owner: `dineloop.test.${stamp}.b.owner@example.com`,
    manager: `dineloop.test.${stamp}.b.manager@example.com`,
    kitchen: `dineloop.test.${stamp}.b.kitchen@example.com`,
  };
  const probeEmail = `dineloop.test.${stamp}.probe@example.com`;
  const probePassword = randomPassword(30);
  const signupEmail = `dineloop.test.${stamp}.signup@example.com`;

  let snapshotA = null;
  let snapshotB = null;
  let server = null;

  try {
    await step('provision throwaway tenants (real Supabase)', async () => {
      snapshotA = await provisionTenant({
        restaurantId: tenantA,
        slug: slugA,
        name: `Test Run ${stamp}`,
        tableCount: 15,
        menu,
        staff: staffA,
        emails: emailsA,
      });
      snapshotB = await provisionTenant({
        restaurantId: tenantB,
        slug: slugB,
        name: `Test Run B ${stamp}`,
        tableCount: 1,
        menu: { categories: [], items: [], groups: [] },
        staff: buildStaffRecords('Test Run B'),
        emails: emailsB,
      });
      const probeUserId = await createAuthUser(probeEmail, probePassword, 'Lockout Probe', 'kitchen');
      emailsA.probeUserId = probeUserId;
      const a = await readTenant(tenantA);
      const b = await readTenant(tenantB);
      assert.equal(a.version, snapshotA.version);
      assert.equal(b.version, snapshotB.version);
      return `${tenantA} (15 tables, ${snapshotA.menuItems.length} items) + ${tenantB}`;
    });

    await step('start local Next.js server on the test tenant', async () => {
      server = startServer(tenantA);
      const health = await waitForHealth(baseUrl, { attempts: 180, delay: 1000 });
      assert.equal(health.ok, true);
      return `adapter=${health.adapter}, log=.local/${path.basename(logFile)}`;
    });

    const owner = new ApiClient(baseUrl);
    const manager = new ApiClient(baseUrl);
    const kitchen = new ApiClient(baseUrl);
    let table = null;

    await step('health endpoint reports the Supabase adapter', async () => {
      const response = await owner.get('/api/health');
      assert.equal(response.status, 200);
      assert.equal(response.json.ok, true);
      assert.equal(response.json.adapter, 'supabase');
      return 'ok=true, adapter=supabase';
    });

    await step('owner signs in and receives the full tenant snapshot', async () => {
      const response = await owner.login(emailsA.owner, emailsA.ownerPassword);
      assert.equal(response.status, 200, JSON.stringify(response.json));
      assert.equal(response.json.session.role, 'owner');
      const state = await owner.state();
      assert.equal(state.status, 200);
      assert.equal(state.json.restaurant.id, tenantA);
      assert.equal(state.json.tables.length, 15);
      assert.ok(state.json.menuItems.length > 0);
      assert.equal(state.json.staff.length, 3);
      assert.ok(state.json.staff.every((member) => member.role));
      table = state.json.tables.find((entry) => entry.active);
      assert.ok(table);
      return `restaurant=${tenantA}, tables=15, staff=3`;
    });

    await step('guest snapshot without a QR token exposes no table data', async () => {
      const guest = new ApiClient(baseUrl);
      const response = await guest.get(`/api/state?table=${table.tableNumber}`);
      assert.equal(response.status, 200);
      assert.equal(response.json.tables.length, 0);
      assert.equal(response.json.staff.length, 0);
      return 'tables=0';
    });

    await step('guest snapshot with the correct QR token is scoped to one table', async () => {
      const guest = new ApiClient(baseUrl);
      const response = await guest.get(
        `/api/state?table=${table.tableNumber}&k=${encodeURIComponent(table.qrToken)}`,
        { headers: { 'x-guest-token': `${marker}-scope` } },
      );
      assert.equal(response.status, 200);
      assert.equal(response.json.tables.length, 1);
      assert.equal(response.json.tables[0].qrToken, '');
      assert.equal(response.json.staff.length, 0);
      assert.equal(response.json.restaurant.settings.wifi.password, '');
      assert.ok(response.json.menuItems.length > 0);
      return `tables=1, menuItems=${response.json.menuItems.length}`;
    });

    await step('PLACE_ORDER rejects a wrong QR token', async () => {
      const guest = new ApiClient(baseUrl);
      const response = await guest.mutate(
        {
          type: 'PLACE_ORDER',
          tableNumber: table.tableNumber,
          tableToken: 'A'.repeat(43),
          guestToken: `${marker}-bad-token`,
          lines: [{ key: 'bad', menuItemId: menuWithoutGroups[0].id, quantity: 1, options: [] }],
        },
        { headers: { 'x-guest-token': `${marker}-bad-token` } },
      );
      assert.equal(response.status, 404, JSON.stringify(response.json));
      assert.equal(response.json.error.code, 'NOT_FOUND');
      return 'HTTP 404 NOT_FOUND';
    });

    const item = menuWithoutGroups.find((entry) => entry.featured) ?? menuWithoutGroups[0];
    const parallel = await step('16 concurrent PLACE_ORDER calls preserve every accepted order', async () => {
      const requests = Array.from({ length: 16 }, (_, index) => {
        const guestToken = `${marker}-parallel-${index}`;
        const client = new ApiClient(baseUrl);
        return client
          .mutate(
            {
              type: 'PLACE_ORDER',
              tableNumber: table.tableNumber,
              tableToken: table.qrToken,
              guestToken,
              notes: `${marker}-order-${index}`,
              lines: [
                {
                  key: `${marker}-line-${index}`,
                  menuItemId: item.id,
                  quantity: 1,
                  options: [],
                  notes: `${marker}-line-${index}`,
                },
              ],
            },
            { headers: { 'x-guest-token': guestToken } },
          )
          .then((response) => ({ index, guestToken, response }));
      });
      const responses = await Promise.all(requests);
      const accepted = responses.filter((entry) => entry.response.status === 200);
      const conflicts = responses.filter((entry) => entry.response.status === 409);
      const other = responses.filter((entry) => ![200, 409].includes(entry.response.status));
      assert.equal(other.length, 0, `unexpected statuses: ${other.map((entry) => entry.response.status).join(',')}`);
      assert.equal(accepted.length + conflicts.length, 16);

      const state = await owner.state();
      const stored = state.json.orders.filter((order) => String(order.notes ?? '').startsWith(`${marker}-order-`));
      assert.equal(stored.length, accepted.length, 'stored orders must equal accepted writes');
      const orderNumbers = state.json.orders.map((order) => order.orderNumber);
      assert.equal(new Set(orderNumbers).size, orderNumbers.length, 'duplicate order numbers detected');
      return `accepted=${accepted.length}, conflict=${conflicts.length}, stored=${stored.length}`;
    });

    void parallel;
    const stateAfterParallel = await owner.state();
    const liveOrder = stateAfterParallel.json.orders.find((order) =>
      String(order.notes ?? '').startsWith(`${marker}-order-`),
    );
    assert.ok(liveOrder, 'no accepted order available for the lifecycle checks');
    const orderGuestToken =
      stateAfterParallel.json.orders.find((order) => order.id === liveOrder.id)?.guestToken ?? '';
    assert.ok(orderGuestToken, 'accepted order is missing its guest token');

    await step('kitchen starts and readies the order', async () => {
      const login = await kitchen.login(emailsA.kitchen, emailsA.kitchenPassword);
      assert.equal(login.status, 200, JSON.stringify(login.json));
      assert.equal(login.json.session.role, 'kitchen');
      const start = await kitchen.mutate({
        type: 'TRANSITION_ORDER',
        orderId: liveOrder.id,
        action: 'start_preparation',
      });
      assert.equal(start.status, 200, JSON.stringify(start.json));
      const ready = await kitchen.mutate({
        type: 'TRANSITION_ORDER',
        orderId: liveOrder.id,
        action: 'mark_ready',
      });
      assert.equal(ready.status, 200, JSON.stringify(ready.json));
      const order = ready.json.orders.find((entry) => entry.id === liveOrder.id);
      assert.equal(order.status, 'ready');
      return 'preparing → ready';
    });

    await step('kitchen cannot serve or change settings', async () => {
      const deniedServe = await kitchen.mutate({
        type: 'TRANSITION_ORDER',
        orderId: liveOrder.id,
        action: 'mark_served',
      });
      assert.equal(deniedServe.status, 403, JSON.stringify(deniedServe.json));
      const deniedSettings = await kitchen.mutate({ type: 'UPDATE_SETTINGS', settings: {} });
      assert.equal(deniedSettings.status, 403, JSON.stringify(deniedSettings.json));
      return 'serve=403, settings=403';
    });

    await step('manager signs in and serves the order', async () => {
      const login = await manager.login(emailsA.manager, emailsA.managerPassword);
      assert.equal(login.status, 200, JSON.stringify(login.json));
      assert.equal(login.json.session.role, 'manager');
      const served = await manager.mutate({
        type: 'TRANSITION_ORDER',
        orderId: liveOrder.id,
        action: 'mark_served',
      });
      assert.equal(served.status, 200, JSON.stringify(served.json));
      return 'manager serve=200';
    });

    await step('guest confirms receipt and owner closes the order', async () => {
      const guest = new ApiClient(baseUrl);
      const received = await guest.mutate(
        { type: 'CONFIRM_ORDER_RECEIVED', orderId: liveOrder.id },
        { headers: { 'x-guest-token': orderGuestToken } },
      );
      assert.equal(received.status, 200, JSON.stringify(received.json));
      const closed = await owner.mutate({
        type: 'TRANSITION_ORDER',
        orderId: liveOrder.id,
        action: 'close',
      });
      assert.equal(closed.status, 200, JSON.stringify(closed.json));
      const order = closed.json.orders.find((entry) => entry.id === liveOrder.id);
      assert.equal(order.status, 'closed');
      return 'received → closed';
    });

    await step('cash request + confirmation settles the order and records a loyalty visit', async () => {
      const guest = new ApiClient(baseUrl);
      const sessionId = liveOrder.sessionId;
      assert.ok(sessionId, 'table order must carry a session');
      const request = await guest.mutate(
        { type: 'REQUEST_CASH_PAYMENT', sessionId },
        { headers: { 'x-guest-token': orderGuestToken } },
      );
      assert.equal(request.status, 200, JSON.stringify(request.json));
      const payment = request.json.payments.find(
        (entry) => entry.method === 'cash' && entry.status === 'pending' && entry.sessionId === sessionId,
      );
      assert.ok(payment, 'pending cash payment missing');
      const confirm = await owner.mutate({ type: 'CONFIRM_CASH_PAYMENT', paymentId: payment.id });
      assert.equal(confirm.status, 200, JSON.stringify(confirm.json));
      const settled = confirm.json.payments.find((entry) => entry.id === payment.id);
      assert.equal(settled.status, 'succeeded');
      const order = confirm.json.orders.find((entry) => entry.id === liveOrder.id);
      assert.equal(order.paymentStatus, 'paid');
      const visit = confirm.json.loyaltyActivity.find(
        (entry) => entry.orderId === liveOrder.id && entry.type === 'visit',
      );
      assert.ok(visit, 'loyalty visit missing for the paid, closed order');
      return `payment=${payment.id}, visit=${visit.id}`;
    });

    await step('guest feedback is stored for the order', async () => {
      const guest = new ApiClient(baseUrl);
      const response = await guest.mutate(
        { type: 'CREATE_FEEDBACK', orderId: liveOrder.id, rating: 5, message: marker },
        { headers: { 'x-guest-token': orderGuestToken } },
      );
      assert.equal(response.status, 200, JSON.stringify(response.json));
      assert.ok(response.json.feedback.some((entry) => entry.orderId === liveOrder.id));
      return 'rating=5';
    });

    await step('logout revokes the session cookie', async () => {
      const response = await owner.logout();
      assert.equal(response.status, 200, JSON.stringify(response.json));
      const state = await owner.state();
      assert.equal(state.status, 200);
      assert.equal(state.json.tables.length, 0);
      assert.equal(state.json.staff.length, 0);
      const denied = await owner.mutate({
        type: 'TRANSITION_ORDER',
        orderId: liveOrder.id,
        action: 'close',
      });
      assert.equal(denied.status, 401, JSON.stringify(denied.json));
      return 'cookie cleared, staff action=401';
    });

    await step('server-side session revocation invalidates an otherwise valid cookie', async () => {
      const login = await owner.login(emailsA.owner, emailsA.ownerPassword);
      assert.equal(login.status, 200, JSON.stringify(login.json));
      const sessions = await rest(
        `staff_auth_sessions?select=session_id&auth_user_id=eq.${emailsA.ownerUserId}&revoked_at=is.null&order=created_at.desc&limit=1`,
      );
      if (!sessions.ok) fail('read owner session', sessions);
      const sessionId = (sessions.json ?? [])[0]?.session_id;
      assert.ok(sessionId, 'owner session row missing');
      const revoked = await rest(`staff_auth_sessions?session_id=eq.${sessionId}`, {
        method: 'PATCH',
        body: { revoked_at: new Date().toISOString() },
      });
      if (!revoked.ok) fail('revoke owner session', revoked);
      const state = await owner.state();
      assert.equal(state.status, 200);
      assert.equal(state.json.staff.length, 0);
      return `revoked=${sessionId}`;
    });

    await step('public signup is disabled', async () => {
      const response = await fetch(`${url}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: signupEmail, password: randomPassword(30) }),
      });
      if (response.ok) {
        const body = await response.json().catch(() => null);
        if (body?.id) created.authUserIds.push(body.id);
        throw new Error('signup unexpectedly succeeded; deleting the created user');
      }
      return `HTTP ${response.status} (rejected)`;
    });

    await step('shared login lockout blocks the 11th attempt', async () => {
      const probe = new ApiClient(baseUrl);
      const statuses = [];
      for (let attempt = 1; attempt <= 11; attempt += 1) {
        const response = await probe.login(probeEmail, `${probePassword}-wrong-${attempt}`);
        statuses.push(response.status);
      }
      assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401), `statuses: ${statuses.join(',')}`);
      assert.equal(statuses[10], 429, `11th attempt returned ${statuses[10]}`);
      return '10×401 then 429';
    });

    await step('cross-tenant restaurantId is discarded and tenant B is untouched', async () => {
      const beforeB = await readTenant(tenantB);
      const guestToken = `${marker}-isolation`;
      const guest = new ApiClient(baseUrl);
      const response = await guest.mutate(
        {
          type: 'PLACE_ORDER',
          restaurantId: tenantB,
          tableNumber: table.tableNumber,
          tableToken: table.qrToken,
          guestToken,
          notes: `${marker}-isolation`,
          lines: [{ key: `${marker}-isolation`, menuItemId: item.id, quantity: 1, options: [] }],
        },
        { headers: { 'x-guest-token': guestToken } },
      );
      assert.equal(response.status, 200, JSON.stringify(response.json));
      assert.equal(response.json.restaurant.id, tenantA);
      assert.ok(!response.json.menuItems.some((entry) => entry.restaurantId === tenantB));
      const afterB = await readTenant(tenantB);
      assert.equal(afterB.fingerprint, beforeB.fingerprint, 'tenant B snapshot changed');
      assert.equal(afterB.version, beforeB.version);
      return 'payload restaurantId stripped; tenant B version unchanged';
    });

    await step('the live café snapshot was never touched', async () => {
      if (!liveBefore) return 'skipped (no live café snapshot in this environment yet)';
      const after = await readTenant(liveRestaurantId);
      assert.ok(after, 'live café snapshot disappeared');
      assert.equal(after.fingerprint, liveBefore.fingerprint);
      assert.equal(after.version, liveBefore.version);
      return `${liveRestaurantId} v${liveBefore.version} unchanged`;
    });
  } finally {
    stopServer(server);
    await cleanup();
  }

  console.log('');
  console.log(table(['step', 'result', 'ms', 'detail'], results));
  console.log(`\nDATA-PATH PASS — ${tenantA}`);
}

main().catch((error) => {
  console.error(`\ndata-path test failed: ${error.message}`);
  if (fs.existsSync(logFile)) {
    console.error(`Server log: ${path.relative(process.cwd(), logFile)}`);
  }
  process.exitCode = 1;
});
