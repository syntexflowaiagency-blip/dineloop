#!/usr/bin/env node
/**
 * Live smoke test against a deployed Worker (or any HTTP origin).
 *
 * Guest order -> kitchen start/ready -> owner serve -> guest received ->
 * owner close -> cash request + confirmation -> feedback -> loyalty stamp.
 * Every record created by this run is tagged with a unique marker and removed
 * afterwards; nothing else in the tenant snapshot is touched.
 *
 * Usage: node scripts/smoke.mjs --base-url https://cafe.example.com \
 *          --credentials .local/<slug>-credentials.txt
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadLocalEnv, rest, fail, parseArgs, table } from './lib/common.mjs';
import { ApiClient } from './lib/api-client.mjs';

loadLocalEnv();

const args = parseArgs();
const baseUrl = String(args.baseUrl ?? process.env.PUBLIC_APP_URL ?? '').trim();
if (!baseUrl) throw new Error('Pass --base-url or set PUBLIC_APP_URL.');

const marker = `smoke-${new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
const guestToken = `smoke_${crypto.randomBytes(16).toString('base64url')}`;
const skipCleanup = Boolean(args.skipCleanup);

const credentialsFile = String(args.credentials ?? process.env.TF_CAFE_CREDENTIALS ?? path.join(process.cwd(), '.local', 'staff-credentials.txt'));

function readCredentials() {
  const file = credentialsFile;
  if (!fs.existsSync(file)) {
    throw new Error(`Missing ${path.relative(process.cwd(), file)}. Run scripts/new-cafe.mjs (or provision-restaurant.mjs) first.`);
  }
  const accounts = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^(owner|manager|kitchen|probe)\s+(\S+)\s+(.+)$/.exec(line.trim());
    if (match) accounts[match[1]] = { email: match[2], password: match[3] };
  }
  for (const role of ['owner', 'kitchen']) {
    if (!accounts[role]) throw new Error(`No ${role} account found in .local/staff-credentials.txt.`);
    if (accounts[role].password.startsWith('(')) {
      const envPassword = process.env[`TF_${role.toUpperCase()}_PASSWORD`];
      if (!envPassword) {
        throw new Error(
          `The ${role} password was not recorded by provisioning. Set TF_${role.toUpperCase()}_PASSWORD or re-provision with --rotate-passwords.`,
        );
      }
      accounts[role].password = envPassword;
    }
  }
  return accounts;
}

const results = [];
async function step(name, fn) {
  try {
    const detail = await fn();
    results.push([name, 'PASS', detail ?? '']);
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    results.push([name, 'FAIL', error.message]);
    console.log(`FAIL  ${name} — ${error.message}`);
    throw error;
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function fetchTenantRow(restaurantId) {
  const result = await rest(
    `app_states?select=data,version&restaurant_id=eq.${encodeURIComponent(restaurantId)}`,
  );
  if (!result.ok) fail('read app_states', result);
  const row = (result.json ?? [])[0];
  if (!row?.data) throw new Error(`No app_states row for ${restaurantId}.`);
  return { data: row.data, version: Number(row.version ?? row.data.version ?? 1) };
}

async function cleanup(restaurantId, captured) {
  const ids = new Set(captured.orderIds ?? []);
  const paymentIds = new Set(captured.paymentIds ?? []);
  const sessionIds = new Set(captured.sessionIds ?? []);
  const feedbackIds = new Set(captured.feedbackIds ?? []);

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const { data, version } = await fetchTenantRow(restaurantId);
    const next = structuredClone(data);
    const removedActivityIds = new Set();
    next.orders = (next.orders ?? []).filter((order) => !ids.has(order.id) && !String(order.notes ?? '').includes(marker));
    next.sessions = (next.sessions ?? []).filter((session) => !sessionIds.has(session.id));
    next.payments = (next.payments ?? []).filter(
      (payment) =>
        !paymentIds.has(payment.id) &&
        !ids.has(payment.orderId) &&
        !(payment.sessionId && sessionIds.has(payment.sessionId)),
    );
    next.paymentIntents = (next.paymentIntents ?? []).filter(
      (intent) =>
        !ids.has(intent.orderId) &&
        !intent.orderIds?.some((id) => ids.has(id)) &&
        !(intent.sessionId && sessionIds.has(intent.sessionId)),
    );
    next.feedback = (next.feedback ?? []).filter(
      (entry) => !ids.has(entry.orderId) && !feedbackIds.has(entry.id) && !String(entry.message ?? '').includes(marker),
    );
    next.assistance = (next.assistance ?? []).filter((entry) => !ids.has(entry.orderId));
    next.notifications = (next.notifications ?? []).filter(
      (entry) => !ids.has(entry.orderId) && !String(entry.body ?? '').includes(marker),
    );
    next.loyaltyActivity = (next.loyaltyActivity ?? []).filter((entry) => {
      const remove = ids.has(entry.orderId) || entry.guestToken === guestToken;
      if (remove) removedActivityIds.add(entry.id);
      return !remove;
    });
    next.loyaltyRewards = (next.loyaltyRewards ?? []).filter(
      (reward) => !removedActivityIds.has(reward.sourceActivityId) && reward.guestToken !== guestToken,
    );
    next.customers = (next.customers ?? []).filter((customer) => customer.guestToken !== guestToken);
    next.recommendationEvents = (next.recommendationEvents ?? []).filter(
      (event) => !(event.contextMenuItemIds ?? []).includes(marker),
    );

    const changed = JSON.stringify(next) !== JSON.stringify(data);
    if (!changed) return false;
    const nextVersion = version + 1;
    const patch = { ...next, version: nextVersion, adapter: 'supabase', generatedAt: new Date().toISOString() };
    const result = await rest(
      `app_states?restaurant_id=eq.${encodeURIComponent(restaurantId)}&version=eq.${version}`,
      {
        method: 'PATCH',
        body: { data: patch, version: nextVersion, updated_at: patch.generatedAt },
        prefer: 'return=representation',
      },
    );
    if (!result.ok) fail('cleanup write', result);
    if ((result.json ?? []).length) return true;
  }
  throw new Error('Cleanup could not obtain a stable snapshot version after 5 attempts.');
}

async function main() {
  const credentials = readCredentials();
  const owner = new ApiClient(baseUrl);
  const kitchen = new ApiClient(baseUrl);
  const guest = new ApiClient(baseUrl);

  const captured = { orderIds: [], paymentIds: [], sessionIds: [], feedbackIds: [] };
  let restaurantId = '';

  await step('health endpoint', async () => {
    const response = await owner.get('/api/health');
    expect(response.status === 200 && response.json?.ok === true, `health returned ${response.status}`);
    expect(response.json?.adapter === 'supabase', `unexpected adapter ${response.json?.adapter}`);
    return `adapter=${response.json.adapter}`;
  });

  let before = null;
  await step('owner sign-in + full snapshot', async () => {
    const login = await owner.login(credentials.owner.email, credentials.owner.password);
    expect(login.status === 200 && login.json?.ok, `owner login returned ${login.status}`);
    expect(login.json?.session?.role === 'owner', 'owner session role mismatch');
    const state = await owner.state();
    expect(state.status === 200, `state returned ${state.status}`);
    before = state.json;
    restaurantId = state.json.restaurant.id;
    expect(Array.isArray(state.json.tables) && state.json.tables.length > 0, 'no tables provisioned');
    return `restaurant=${restaurantId}, tables=${state.json.tables.length}`;
  });
  captured.beforeSessionIds = (before.sessions ?? []).map((session) => session.id);

  const table0 = before.tables.find((entry) => entry.active) ?? before.tables[0];
  const item = before.menuItems.find((entry) => entry.available && entry.groupIds.length === 0)
    ?? before.menuItems.find((entry) => entry.available);
  expect(table0, 'no active table');
  expect(item, 'no available menu item — import a menu first');

  const guestState = await step('guest QR-scoped snapshot', async () => {
    const response = await guest.get(`/api/state?table=${table0.tableNumber}&k=${encodeURIComponent(table0.qrToken)}`, {
      headers: { 'x-guest-token': guestToken },
    });
    expect(response.status === 200, `guest state returned ${response.status}`);
    expect(response.json.restaurant.slug === before.restaurant.slug, 'guest saw a different restaurant');
    expect(response.json.tables.every((entry) => entry.qrToken === ''), 'guest leaked QR tokens');
    expect((response.json.staff ?? []).length === 0, 'guest leaked staff records');
    return `menuItems=${response.json.menuItems.length}`;
  });
  void guestState;

  await step('guest places order', async () => {
    const response = await guest.mutate(
      {
        type: 'PLACE_ORDER',
        tableNumber: table0.tableNumber,
        tableToken: table0.qrToken,
        guestToken,
        notes: marker,
        lines: [{ key: marker, menuItemId: item.id, quantity: 1, options: [], notes: marker }],
      },
      { headers: { 'x-guest-token': guestToken } },
    );
    expect(response.status === 200, `place order returned ${response.status}: ${JSON.stringify(response.json?.error ?? '')}`);
    const order = response.json.orders.find((entry) => entry.notes === marker);
    expect(order, 'order not present in guest response');
    captured.orderIds.push(order.id);
    if (order.sessionId) captured.sessionIds.push(order.sessionId);
    expect(order.paymentStatus === 'unpaid', `expected unpaid, got ${order.paymentStatus}`);
    return `order #${order.orderNumber} ${order.id}`;
  });
  const orderId = captured.orderIds[0];

  await step('kitchen start + ready', async () => {
    const login = await kitchen.login(credentials.kitchen.email, credentials.kitchen.password);
    expect(login.status === 200 && login.json?.session?.role === 'kitchen', `kitchen login returned ${login.status}`);
    const start = await kitchen.mutate({ type: 'TRANSITION_ORDER', orderId, action: 'start_preparation' });
    expect(start.status === 200, `start returned ${start.status}`);
    const ready = await kitchen.mutate({ type: 'TRANSITION_ORDER', orderId, action: 'mark_ready' });
    expect(ready.status === 200, `ready returned ${ready.status}`);
    const order = ready.json.orders.find((entry) => entry.id === orderId);
    expect(order?.status === 'ready', `expected ready, got ${order?.status}`);
  });

  await step('owner serves', async () => {
    const response = await owner.mutate({ type: 'TRANSITION_ORDER', orderId, action: 'mark_served' });
    expect(response.status === 200, `serve returned ${response.status}`);
    expect(response.json.orders.find((entry) => entry.id === orderId)?.status === 'served', 'order not served');
  });

  await step('guest confirms receipt', async () => {
    const response = await guest.mutate({ type: 'CONFIRM_ORDER_RECEIVED', orderId }, { headers: { 'x-guest-token': guestToken } });
    expect(response.status === 200, `receive returned ${response.status}`);
    expect(response.json.orders.find((entry) => entry.id === orderId)?.status === 'received', 'order not received');
  });

  await step('owner closes order', async () => {
    const response = await owner.mutate({ type: 'TRANSITION_ORDER', orderId, action: 'close' });
    expect(response.status === 200, `close returned ${response.status}`);
    expect(response.json.orders.find((entry) => entry.id === orderId)?.status === 'closed', 'order not closed');
  });

  await step('guest requests cash, owner confirms', async () => {
    const sessionId = captured.sessionIds[0];
    expect(sessionId, 'no session captured');
    const request = await guest.mutate(
      { type: 'REQUEST_CASH_PAYMENT', sessionId },
      { headers: { 'x-guest-token': guestToken } },
    );
    expect(request.status === 200, `cash request returned ${request.status}`);
    const payment = request.json.payments.find(
      (entry) => entry.method === 'cash' && entry.status === 'pending' && entry.sessionId === sessionId,
    );
    expect(payment, 'pending cash payment not present');
    captured.paymentIds.push(payment.id);
    const confirm = await owner.mutate({ type: 'CONFIRM_CASH_PAYMENT', paymentId: payment.id });
    expect(confirm.status === 200, `cash confirm returned ${confirm.status}`);
    const settled = confirm.json.payments.find((entry) => entry.id === payment.id);
    expect(settled?.status === 'succeeded', `payment status ${settled?.status}`);
    expect(confirm.json.orders.find((entry) => entry.id === orderId)?.paymentStatus === 'paid', 'order not marked paid');
    return `payment=${payment.id}`;
  });

  await step('guest leaves feedback', async () => {
    const response = await guest.mutate(
      { type: 'CREATE_FEEDBACK', orderId, rating: 5, message: marker },
      { headers: { 'x-guest-token': guestToken } },
    );
    expect(response.status === 200, `feedback returned ${response.status}`);
    const feedback = response.json.feedback.find((entry) => entry.orderId === orderId);
    expect(feedback, 'feedback not stored');
    captured.feedbackIds.push(feedback.id);
  });

  await step('loyalty stamp + live QR URLs', async () => {
    const state = await owner.state();
    expect(state.status === 200, `state returned ${state.status}`);
    const visit = state.json.loyaltyActivity.find((entry) => entry.orderId === orderId && entry.type === 'visit');
    expect(visit, 'no loyalty visit recorded for the paid, closed order');
    const qr = await owner.get('/api/tables/qr');
    expect(qr.status === 200, `QR toolkit returned ${qr.status}`);
    const items = qr.json.items ?? [];
    expect(items.length === state.json.tables.length, 'QR item count does not match tables');
    for (const entry of items) {
      expect(entry.url.includes('/menu/'), `QR URL missing menu path: ${entry.url}`);
      expect(entry.url.includes('table='), `QR URL missing table param: ${entry.url}`);
      expect(entry.url.includes('k='), `QR URL missing token param: ${entry.url}`);
      expect(!/localhost|127\.0\.0\.1/i.test(entry.url), `QR URL points at localhost: ${entry.url}`);
    }
    const usesWorkersDev = items.some((entry) => /\.workers\.dev/i.test(entry.url));
    return `stamp visitsAfter=${visit.visitsAfter}, qrBase=${usesWorkersDev ? 'workers.dev (preview)' : 'custom domain'}`;
  });

  if (!skipCleanup) {
    await step('remove smoke-test data only', async () => {
      const after = await owner.state();
      const newSessions = (after.json.sessions ?? [])
        .filter((session) => !(captured.beforeSessionIds ?? []).includes(session.id))
        .map((session) => session.id);
      captured.sessionIds = [...new Set([...captured.sessionIds, ...newSessions])];
      const removed = await cleanup(restaurantId, captured);
      expect(removed === true, 'nothing was removed (already clean?)');
      const verify = await owner.state();
      expect(!verify.json.orders.some((entry) => entry.id === orderId), 'smoke order still present after cleanup');
      expect(!verify.json.feedback.some((entry) => entry.orderId === orderId), 'smoke feedback still present');
      return 'removed order, payment, session, feedback and loyalty rows for this marker';
    });
  }

  await step('sign out smoke staff sessions', async () => {
    const ownerOut = await owner.logout();
    const kitchenOut = await kitchen.logout();
    expect(ownerOut.status === 200, `owner logout returned ${ownerOut.status}`);
    expect(kitchenOut.status === 200, `kitchen logout returned ${kitchenOut.status}`);
    return 'owner + kitchen sessions revoked';
  });

  console.log('');
  console.log(table(['step', 'result'], results.map(([name, outcome]) => [name, outcome])));
  console.log(`\nSMOKE PASS — marker ${marker}`);
}

main().catch(async (error) => {
  console.error(`\nSMOKE FAILED: ${error.message}`);
  process.exitCode = 1;
});
