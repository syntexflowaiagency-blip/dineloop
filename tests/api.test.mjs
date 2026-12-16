import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;
let server;
let postgrestServer;
let serverLog = '';

async function api(method, pathname, body, authOrHeaders) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (typeof authOrHeaders === 'string') headers.Cookie = authOrHeaders;
  else if (authOrHeaders) Object.assign(headers, authOrHeaders);
  const response = await fetch(`${BASE}${pathname}`, {
    method,
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data, headers: response.headers };
}

const STAFF_LOGIN = {
  owner: { username: 'owner', password: process.env.TF_SEED_OWNER_PASSWORD || 'demo-owner-pass' },
  manager: { username: 'manager', password: process.env.TF_SEED_MANAGER_PASSWORD || 'demo-manager-pass' },
  kitchen: { username: 'kitchen', password: process.env.TF_SEED_KITCHEN_PASSWORD || 'demo-kitchen-pass' },
};

const sessionCookies = new Map();

async function login(role, { fresh = false } = {}) {
  if (!fresh && sessionCookies.has(role)) return sessionCookies.get(role);
  const credentials = STAFF_LOGIN[role];
  assert.ok(credentials, `no staff credentials configured for ${role}`);
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  const text = await response.text();
  assert.equal(response.status, 200, `login ${role} failed: ${text}`);
  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie') ?? ''];
  const cookie = setCookies.map((value) => value.split(';')[0]).filter(Boolean).join('; ');
  assert.match(cookie, /tf_session=/, 'login did not set a session cookie');
  sessionCookies.set(role, cookie);
  return cookie;
}

/** Full staff snapshot. Guests only receive a scoped view, so tests inspect state as a manager. */
async function state(role = 'manager') {
  const cookie = role ? await login(role) : null;
  const response = await api('GET', '/api/state', undefined, cookie);
  assert.equal(response.status, 200, `state failed: ${JSON.stringify(response.data)}`);
  return response.data;
}

async function qrTokenFor(tableNumber) {
  const snapshot = await state();
  const table = snapshot.tables.find((entry) => entry.tableNumber === tableNumber);
  assert.ok(table?.qrToken, `table ${tableNumber} has no QR token`);
  return table.qrToken;
}

async function withTableToken(query) {
  const url = new URL(query || '/', BASE);
  const tableNumber = Number(url.searchParams.get('table'));
  if (Number.isInteger(tableNumber) && tableNumber > 0 && !url.searchParams.has('k')) {
    url.searchParams.set('k', await qrTokenFor(tableNumber));
  }
  return `${url.pathname}${url.search}`;
}

async function guestState(query = '') {
  const response = await api('GET', `/api/state${await withTableToken(query)}`);
  assert.equal(response.status, 200, `guest state failed: ${JSON.stringify(response.data)}`);
  return response.data;
}

/**
 * Posts a mutation. When the payload carries a staff role the helper signs in
 * with that staff account and drops the client-supplied role, mirroring the real
 * browser, which can only present a session cookie.
 */
async function mutate(payload, headers = {}) {
  const role = payload?.role;
  if (role && role !== 'customer') {
    const cookie = await login(role);
    const rest = { ...payload };
    delete rest.role;
    return api('POST', '/api/mutations', rest, cookie);
  }
  const rest = { ...(payload ?? {}) };
  delete rest.role;
  if (!rest.tableToken) {
    const snapshot = await state();
    const table =
      Number.isInteger(rest.tableNumber)
        ? snapshot.tables.find((entry) => entry.tableNumber === rest.tableNumber)
        : rest.tableId
          ? snapshot.tables.find((entry) => entry.id === rest.tableId)
          : rest.orderId
            ? snapshot.tables.find((entry) => entry.id === snapshot.orders.find((order) => order.id === rest.orderId)?.tableId)
            : rest.sessionId
              ? snapshot.tables.find((entry) => entry.id === snapshot.sessions.find((session) => session.id === rest.sessionId)?.tableId)
              : null;
    if (table) rest.tableToken = table.qrToken;
  }
  const guestToken = headers['x-guest-token'] ?? payload?.guestToken;
  return api(
    'POST',
    '/api/mutations',
    rest,
    guestToken ? { 'x-guest-token': guestToken, ...headers } : headers,
  );
}

async function sessionBillUrl(sessionId) {
  const snapshot = await state();
  const session = snapshot.sessions.find((entry) => entry.id === sessionId);
  const table = snapshot.tables.find((entry) => entry.id === session?.tableId);
  assert.ok(table, `session ${sessionId} has no table`);
  return `/api/sessions/${sessionId}/bill?table=${table.tableNumber}&k=${encodeURIComponent(table.qrToken)}`;
}

async function orderQrQuery(order) {
  if (!order.tableId) return '';
  const snapshot = await state();
  const table = snapshot.tables.find((entry) => entry.id === order.tableId);
  assert.ok(table, `order ${order.id} has no table`);
  return `?table=${table.tableNumber}&k=${encodeURIComponent(table.qrToken)}`;
}

async function mutateAs(role, payload) {
  const cookie = await login(role);
  return api('POST', '/api/mutations', payload, cookie);
}

async function rawPost(pathname, rawBody, headers = {}) {
  const response = await fetch(`${BASE}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: rawBody,
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

const SIMULATOR_SECRET = 'test-simulator-secret-for-api-suite';

function signSimulator(rawBody) {
  return createHmac('sha256', SIMULATOR_SECRET).update(rawBody).digest('hex');
}

async function resetState() {
  const reset = await mutateAs('owner', { type: 'RESET' });
  assert.equal(reset.status, 200, `reset failed: ${JSON.stringify(reset.data)}`);
}

async function enableSimulator() {
  await updateSettings({ payments: { provider: 'local_simulator' } });
}

async function settleViaCash(target, guestToken = '') {
  const cashReq = await mutate(
    { type: 'REQUEST_CASH_PAYMENT', role: 'customer', ...target },
    guestToken ? { 'x-guest-token': guestToken } : {},
  );
  assert.equal(cashReq.status, 200, `request cash: ${JSON.stringify(cashReq.data)}`);
  const pending = cashReq.data.payments.find((entry) => {
    if (entry.method !== 'cash' || entry.status !== 'pending') return false;
    if (target.sessionId) return entry.sessionId === target.sessionId;
    return entry.orderId === target.orderId;
  });
  assert.ok(pending, 'pending cash payment must exist');
  const confirmed = await mutate({ type: 'CONFIRM_CASH_PAYMENT', role: 'manager', paymentId: pending.id });
  assert.equal(confirmed.status, 200, `confirm cash: ${JSON.stringify(confirmed.data)}`);
  return confirmed.data;
}

async function placeTestOrder(tableNumber, guestToken) {
  const response = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber,
    guestToken,
    lines: [{
      key: `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      menuItemId: 'item_brownie',
      quantity: 1,
      options: [],
      notes: '',
    }],
  });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data.orders[0];
}

async function advanceToServed(orderId) {
  const steps = [
    ['kitchen', 'start_preparation'],
    ['kitchen', 'mark_ready'],
    ['manager', 'mark_served'],
  ];
  for (const [role, action] of steps) {
    const response = await mutate({ type: 'TRANSITION_ORDER', role, orderId, action });
    assert.equal(response.status, 200, `${action}: ${JSON.stringify(response.data)}`);
  }
}

async function advanceToClosed(orderId, guestToken = '') {
  const steps = [
    ['kitchen', 'start_preparation'],
    ['kitchen', 'mark_ready'],
    ['manager', 'mark_served'],
  ];
  for (const [role, action] of steps) {
    const response = await mutate({ type: 'TRANSITION_ORDER', role, orderId, action });
    assert.equal(response.status, 200, `${action}: ${JSON.stringify(response.data)}`);
  }
  const received = await mutate(
    { type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId },
    guestToken ? { 'x-guest-token': guestToken } : {},
  );
  assert.equal(received.status, 200, `confirm received: ${JSON.stringify(received.data)}`);
  const servedOrder = received.data.orders.find((entry) => entry.id === orderId);
  assert.ok(servedOrder?.sessionId, 'served order must have a session');
  // Loyalty stamps qualify only after payment; pay the session before closing.
  await settleViaCash({ sessionId: servedOrder.sessionId }, guestToken);
  const closed = await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId, action: 'close' });
  assert.equal(closed.status, 200, `close: ${JSON.stringify(closed.data)}`);
}

async function updateSettings(patch) {
  const snapshot = await state();
  const settings = {
    ...snapshot.restaurant.settings,
    ...patch,
    wifi: { ...snapshot.restaurant.settings.wifi, ...(patch.wifi ?? {}) },
    loyalty: { ...snapshot.restaurant.settings.loyalty, ...(patch.loyalty ?? {}) },
    operations: { ...snapshot.restaurant.settings.operations, ...(patch.operations ?? {}) },
    payments: { ...snapshot.restaurant.settings.payments, ...(patch.payments ?? {}) },
    specials: { ...snapshot.restaurant.settings.specials, ...(patch.specials ?? {}) },
  };
  const response = await mutate({ type: 'UPDATE_SETTINGS', role: 'manager', settings });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
}

async function waitForServer(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/api/state`);
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Dev server did not start. ${lastError?.message ?? ''}\n${serverLog.slice(-3000)}`);
}

before(async () => {
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  server = spawn(process.execPath, [nextBin, 'dev', '-p', String(PORT)], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      // Pin the demo adapter so a developer's `.env.local` (which points at the
      // live Supabase project) can never leak into the hermetic test run.
      DATA_ADAPTER: 'local',
      // The suite exercises the production authorization path; the
      // development-only demo login shortcut stays off.
      TF_DEMO_AUTH: 'off',
    },
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });
  await waitForServer();
  const reset = await mutateAs('owner', { type: 'RESET' });
  assert.equal(reset.status, 200, `reset failed: ${JSON.stringify(reset.data)}`);
});

after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await stopped;
  }
  if (postgrestServer?.listening) {
    await new Promise((resolve) => postgrestServer.close(resolve));
  }
});

let placedOrderId;
let paidOrderId;

test('seed snapshot contains The Olive Kitchen with tenant fields on owned entities', async () => {
  const snapshot = await state();
  assert.equal(snapshot.restaurant.slug, 'olive-kitchen');
  assert.equal(snapshot.tables.length, 16);
  assert.equal(snapshot.menuItems.length, 12);
  assert.equal(snapshot.orders.length, 4);
  assert.ok(snapshot.tables.every((table) => table.restaurantId === snapshot.restaurant.id));
  assert.ok(snapshot.tables.every((table) => /^[A-Za-z0-9_-]{43}$/.test(table.qrToken)));
  assert.equal(new Set(snapshot.tables.map((table) => table.qrToken)).size, snapshot.tables.length);
  assert.ok(snapshot.orders.every((order) => order.restaurantId === snapshot.restaurant.id));
  assert.ok(snapshot.payments.every((payment) => payment.restaurantId === snapshot.restaurant.id));
  assert.ok(snapshot.orders.every((order) => Number.isInteger(order.estimatedMinutes) && order.estimatedMinutes >= 5));
  assert.ok(snapshot.menuItems.every((item) => item.imageUrl.startsWith('/menu/')));
  assert.equal(snapshot.restaurant.settings.payments.provider, 'none');
});

test('local food illustrations are served as static assets', async () => {
  const image = await api('GET', '/menu/pizza.svg');
  assert.equal(image.status, 200);
  assert.match(image.headers.get('content-type') ?? '', /image\/svg\+xml/);
});

test('placing a valid customized order computes totals server-side', async () => {
  const response = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber: 7,
    lines: [{
      key: 'penne-mid-cheese',
      menuItemId: 'item_penne',
      quantity: 2,
      options: [
        { groupId: 'grp_spice', optionId: 'opt_medium' },
        { groupId: 'grp_addons', optionId: 'opt_cheese' },
      ],
      notes: 'Extra crisp',
    }],
  });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  const order = response.data.orders[0];
  placedOrderId = order.id;
  assert.equal(order.status, 'new');
  assert.equal(order.paymentStatus, 'unpaid');
  assert.equal(order.subtotalPaise, 42000);
  assert.equal(order.taxPaise, 2100);
  assert.equal(order.totalPaise, 44100);
  assert.equal(order.items[0].options.length, 2);
  assert.equal(order.items[0].notes, 'Extra crisp');
  assert.equal(order.estimatedMinutes, 17);
  assert.equal(order.items[0].imageUrl, '/menu/pasta.svg');
});

test('one dish cannot exceed 10 portions, even across customization variants', async () => {
  const direct = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber: 7,
    lines: [{ key: 'penne-too-many', menuItemId: 'item_penne', quantity: 11, options: [{ groupId: 'grp_spice', optionId: 'opt_mild' }], notes: '' }],
  });
  assert.equal(direct.status, 400, JSON.stringify(direct.data));
  assert.equal(direct.data.error.code, 'VALIDATION_ERROR');
  assert.match(direct.data.error.message, /up to 10 of any one item/);

  const split = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber: 7,
    lines: [
      { key: 'penne-six', menuItemId: 'item_penne', quantity: 6, options: [{ groupId: 'grp_spice', optionId: 'opt_mild' }], notes: '' },
      { key: 'penne-five', menuItemId: 'item_penne', quantity: 5, options: [{ groupId: 'grp_spice', optionId: 'opt_hot' }], notes: '' },
    ],
  });
  assert.equal(split.status, 400, JSON.stringify(split.data));
  assert.equal(split.data.error.code, 'VALIDATION_ERROR');

  const atLimit = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber: 7,
    lines: [{ key: 'penne-ten', menuItemId: 'item_penne', quantity: 10, options: [{ groupId: 'grp_spice', optionId: 'opt_mild' }], notes: '' }],
  });
  assert.equal(atLimit.status, 200, JSON.stringify(atLimit.data));
  assert.equal(atLimit.data.orders[0].items[0].quantity, 10);
});

test('missing required customization is rejected with a validation error', async () => {
  const response = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber: 7,
    lines: [{ key: 'penne-missing-spice', menuItemId: 'item_penne', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(response.status, 400);
  assert.equal(response.data.error.code, 'VALIDATION_ERROR');
});

test('order status follows New → Preparing → Ready → Served → Received → Closed', async () => {
  const forbidden = await mutate({
    type: 'TRANSITION_ORDER', role: 'customer', orderId: placedOrderId, action: 'start_preparation',
  });
  assert.equal(forbidden.status, 401);
  assert.equal(forbidden.data.error.code, 'UNAUTHENTICATED');

  const start = await mutate({
    type: 'TRANSITION_ORDER', role: 'kitchen', orderId: placedOrderId, action: 'start_preparation',
  });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  assert.equal(start.data.orders.find((order) => order.id === placedOrderId).status, 'preparing');

  const skip = await mutate({
    type: 'TRANSITION_ORDER', role: 'kitchen', orderId: placedOrderId, action: 'mark_served',
  });
  assert.equal(skip.status, 409);
  assert.equal(skip.data.error.code, 'INVALID_TRANSITION');

  const earlyConfirm = await mutate({
    type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: placedOrderId,
  });
  assert.equal(earlyConfirm.status, 409);
  assert.equal(earlyConfirm.data.error.code, 'INVALID_TRANSITION');

  const ready = await mutate({
    type: 'TRANSITION_ORDER', role: 'kitchen', orderId: placedOrderId, action: 'mark_ready',
  });
  assert.equal(ready.status, 200);
  const served = await mutate({
    type: 'TRANSITION_ORDER', role: 'manager', orderId: placedOrderId, action: 'mark_served',
  });
  assert.equal(served.status, 200);
  assert.equal(served.data.orders.find((order) => order.id === placedOrderId).status, 'served');

  const closeByGuest = await mutate({
    type: 'TRANSITION_ORDER', role: 'customer', orderId: placedOrderId, action: 'close',
  });
  assert.equal(closeByGuest.status, 401);
  assert.equal(closeByGuest.data.error.code, 'UNAUTHENTICATED');

  const received = await mutate({
    type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: placedOrderId,
  });
  assert.equal(received.status, 200, JSON.stringify(received.data));
  assert.equal(received.data.orders.find((order) => order.id === placedOrderId).status, 'received');

  const closed = await mutate({
    type: 'TRANSITION_ORDER', role: 'manager', orderId: placedOrderId, action: 'close',
  });
  assert.equal(closed.status, 200);
  const finalOrder = closed.data.orders.find((order) => order.id === placedOrderId);
  assert.equal(finalOrder.status, 'closed');
  assert.ok(finalOrder.startedPreparingAt && finalOrder.readyAt && finalOrder.servedAt && finalOrder.receivedAt && finalOrder.closedAt);
  paidOrderId = placedOrderId;
});

test('served order stays served when the guest does not respond and staff can still close it', async () => {
  const order = await placeTestOrder(8);
  for (const [role, action] of [['kitchen', 'start_preparation'], ['kitchen', 'mark_ready'], ['manager', 'mark_served']]) {
    const response = await mutate({ type: 'TRANSITION_ORDER', role, orderId: order.id, action });
    assert.equal(response.status, 200, `${action}: ${JSON.stringify(response.data)}`);
  }

  // No timer or background job advances the order: a served order simply waits.
  const before = await state();
  const servedOrder = before.orders.find((entry) => entry.id === order.id);
  assert.equal(servedOrder.status, 'served');
  assert.equal(servedOrder.receivedAt, null);

  const closed = await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: order.id, action: 'close' });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  assert.equal(closed.data.orders.find((entry) => entry.id === order.id).status, 'closed');
});

test('guest can confirm a served order once and repeated taps are idempotent', async () => {
  const order = await placeTestOrder(9);
  await advanceToServed(order.id);

  const confirmed = await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  const received = confirmed.data.orders.find((entry) => entry.id === order.id);
  assert.equal(received.status, 'received');
  assert.equal(received.servedResponse, 'received');
  assert.ok(received.receivedAt);

  const repeated = await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id });
  assert.equal(repeated.status, 200, JSON.stringify(repeated.data));
  const repeatOrder = repeated.data.orders.find((entry) => entry.id === order.id);
  assert.equal(repeatOrder.receivedAt, received.receivedAt, 'duplicate confirmation must not rewrite history');

  const snapshot = await state();
  const confirmations = snapshot.notifications.filter((entry) => entry.id === `order-received:${order.id}`);
  assert.equal(confirmations.length, 1, 'one confirmation notification per order');
  assert.equal(
    snapshot.orders.find((entry) => entry.id === order.id).status,
    'received',
  );
});

test('guest mutations are bound to the browser token that placed the order', async () => {
  const guestToken = 'guest_idor_owner_01';
  const order = await placeTestOrder(15, guestToken);
  await advanceToServed(order.id);

  // A different browser token (or no token) cannot confirm someone else's order.
  const stolenConfirm = await mutate(
    { type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': 'guest_idor_attacker_01' },
  );
  assert.equal(stolenConfirm.status, 404);
  const anonymousConfirm = await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id });
  assert.equal(anonymousConfirm.status, 404);

  const stolenBill = await mutate(
    { type: 'REQUEST_BILL', role: 'customer', sessionId: order.sessionId },
    { 'x-guest-token': 'guest_idor_attacker_01' },
  );
  assert.equal(stolenBill.status, 404);

  // The owning token still works, and the bill request is recorded once.
  const bill = await mutate(
    { type: 'REQUEST_BILL', role: 'customer', sessionId: order.sessionId },
    { 'x-guest-token': guestToken },
  );
  assert.equal(bill.status, 200, JSON.stringify(bill.data));
  const confirmed = await mutate(
    { type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  assert.equal(confirmed.data.orders.find((entry) => entry.id === order.id).status, 'received');
});

test('“Not yet” keeps the order served, alerts staff once, and never blocks a later confirmation', async () => {
  const order = await placeTestOrder(10);
  await advanceToServed(order.id);

  const notYet = await mutate({ type: 'REPORT_ORDER_NOT_RECEIVED', role: 'customer', orderId: order.id });
  assert.equal(notYet.status, 200, JSON.stringify(notYet.data));
  const afterNotYet = notYet.data.orders.find((entry) => entry.id === order.id);
  assert.equal(afterNotYet.status, 'served', 'the order must stay SERVED when the guest says “not yet”');
  assert.equal(afterNotYet.servedResponse, 'not_yet');
  assert.equal(afterNotYet.receivedAt, null);

  const alert = notYet.data.assistance.find((entry) => entry.orderId === order.id && entry.requestType === 'other');
  assert.ok(alert, 'a staff assistance alert should be created');
  assert.equal(alert.status, 'pending');
  assert.match(alert.note, /not been received|not received/i);

  const repeated = await mutate({ type: 'REPORT_ORDER_NOT_RECEIVED', role: 'customer', orderId: order.id });
  assert.equal(repeated.status, 200, JSON.stringify(repeated.data));
  const alerts = repeated.data.assistance.filter((entry) => entry.orderId === order.id && entry.requestType === 'other');
  assert.equal(alerts.length, 1, 'repeated “not yet” taps must not spam the staff queue');

  const confirmedLater = await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id });
  assert.equal(confirmedLater.status, 200, JSON.stringify(confirmedLater.data));
  assert.equal(
    confirmedLater.data.orders.find((entry) => entry.id === order.id).status,
    'received',
    'guest can still confirm after the alert is raised',
  );
});

test('confirming one order does not touch sibling orders and the bill preview never settles payment', async () => {
  const first = await placeTestOrder(11);
  const second = await placeTestOrder(11);
  assert.equal(first.sessionId, second.sessionId, 'orders at the same table share a session');
  await advanceToServed(first.id);
  await advanceToServed(second.id);

  const confirmed = await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: first.id });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  assert.equal(confirmed.data.orders.find((entry) => entry.id === first.id).status, 'received');
  assert.equal(
    confirmed.data.orders.find((entry) => entry.id === second.id).status,
    'served',
    'sibling order must keep its own lifecycle state',
  );

  const beforeBill = await api('GET', await sessionBillUrl(first.sessionId));
  assert.equal(beforeBill.status, 200, JSON.stringify(beforeBill.data));
  assert.equal(beforeBill.data.orders.length, 2);
  const expectedTotal = beforeBill.data.orders.reduce((sum, entry) => sum + entry.totalPaise, 0);
  assert.equal(beforeBill.data.totalPaise, expectedTotal);
  assert.equal(beforeBill.data.amountPaise, expectedTotal);
  assert.ok(beforeBill.data.orders.every((entry) => entry.paymentStatus !== 'paid'));
  assert.deepEqual(beforeBill.data.orderIds.sort(), [first.id, second.id].sort());

  const requested = await mutate({
    type: 'REQUEST_BILL', role: 'customer', sessionId: first.sessionId, orderId: first.id,
  });
  assert.equal(requested.status, 200, JSON.stringify(requested.data));
  const billRequests = requested.data.assistance.filter(
    (entry) => entry.tableId === first.tableId && entry.requestType === 'bill' && entry.status !== 'resolved',
  );
  assert.equal(billRequests.length, 1, 'one open bill request per table');

  const repeated = await mutate({
    type: 'REQUEST_BILL', role: 'customer', sessionId: first.sessionId, orderId: first.id,
  });
  assert.equal(repeated.status, 200, JSON.stringify(repeated.data));
  assert.equal(
    repeated.data.assistance.filter(
      (entry) => entry.tableId === first.tableId && entry.requestType === 'bill' && entry.status !== 'resolved',
    ).length,
    1,
    'repeat request must not duplicate the bill alert',
  );

  const afterBill = await api('GET', await sessionBillUrl(first.sessionId));
  assert.equal(afterBill.status, 200);
  assert.equal(afterBill.data.amountPaise, expectedTotal, 'requesting a bill must not change the amount');
  assert.ok(afterBill.data.orders.every((entry) => entry.paymentStatus !== 'paid'), 'preview must not mark anything paid');
  const snapshot = await state();
  assert.ok(
    snapshot.payments.every((payment) => payment.orderId !== first.id && payment.orderId !== second.id),
    'no payment may be recorded by requesting or previewing a bill',
  );
});

test('assistance request moves Pending → Acknowledged → Resolved', async () => {
  const created = await mutate({
    type: 'CREATE_ASSISTANCE', role: 'customer', tableId: 'table_7', orderId: paidOrderId, requestType: 'water', note: 'Two glasses',
  });
  assert.equal(created.status, 200);
  const request = created.data.assistance[0];
  assert.equal(request.status, 'pending');

  const acknowledged = await mutate({
    type: 'TRANSITION_ASSISTANCE', role: 'manager', requestId: request.id, action: 'acknowledge',
  });
  assert.equal(acknowledged.status, 200);
  assert.equal(acknowledged.data.assistance.find((entry) => entry.id === request.id).status, 'acknowledged');

  const resolved = await mutate({
    type: 'TRANSITION_ASSISTANCE', role: 'manager', requestId: request.id, action: 'resolve',
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.assistance.find((entry) => entry.id === request.id).status, 'resolved');

  const repeat = await mutate({
    type: 'TRANSITION_ASSISTANCE', role: 'manager', requestId: request.id, action: 'resolve',
  });
  assert.equal(repeat.status, 409);
});

test('feedback is accepted once per order and visible in the shared snapshot', async () => {
  const created = await mutate({
    type: 'CREATE_FEEDBACK', role: 'customer', orderId: paidOrderId, rating: 5, message: 'Lovely dinner',
  });
  assert.equal(created.status, 200);
  assert.ok(created.data.feedback.some((entry) => entry.orderId === paidOrderId && entry.rating === 5));

  const duplicate = await mutate({
    type: 'CREATE_FEEDBACK', role: 'customer', orderId: paidOrderId, rating: 4,
  });
  assert.equal(duplicate.status, 409);
});

test('admin menu and table changes appear in the snapshot; QR renders a PNG; reset restores seed', async () => {
  const snapshot = await state();
  const target = snapshot.menuItems.find((item) => item.id === 'item_margherita');
  const hidden = await mutate({
    type: 'UPSERT_MENU_ITEM', role: 'manager', item: { ...target, available: false },
  });
  assert.equal(hidden.status, 200);
  assert.equal(hidden.data.menuItems.find((item) => item.id === target.id).available, false);

  const table = {
    id: 'table_17_test',
    restaurantId: snapshot.restaurant.id,
    tableNumber: 17,
    label: 'T17',
    qrCode: 'olive-kitchen-table-17',
    active: true,
  };
  const added = await mutate({ type: 'UPSERT_TABLE', role: 'manager', table });
  assert.equal(added.status, 200);

  const qr = await api('GET', `/api/tables/${table.id}/qr`, undefined, await login('manager'));
  assert.equal(qr.status, 200);
  assert.match(qr.headers.get('content-type') ?? '', /image\/png/);

  const removed = await mutate({ type: 'DELETE_TABLE', role: 'manager', tableId: table.id });
  assert.equal(removed.status, 200);

  const reset = await mutateAs('owner', { type: 'RESET' });
  assert.equal(reset.status, 200);
  const final = await state();
  assert.equal(final.tables.length, 16);
  assert.equal(final.orders.length, 4);
  assert.equal(final.menuItems.find((item) => item.id === target.id).available, true);
});

test('café setup rejects customer edits and saves manager profile details', async () => {
  const profile = {
    name: 'Cafe Test',
    slug: 'cafe-test',
    tagline: 'Fast coffee, slow evenings.',
    logoText: 'CT',
    address: '1 Test Lane, Bengaluru',
    phone: '+91 99999 11111',
    email: 'hello@cafetest.example',
    gstin: '',
  };
  const denied = await mutate({ type: 'UPDATE_RESTAURANT_PROFILE', role: 'customer', profile });
  assert.equal(denied.status, 401);
  assert.equal(denied.data.error.code, 'UNAUTHENTICATED');

  const saved = await mutate({ type: 'UPDATE_RESTAURANT_PROFILE', role: 'owner', profile });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.restaurant.name, 'Cafe Test');
  assert.equal(saved.data.restaurant.slug, 'cafe-test');
  assert.equal(saved.data.restaurant.address, '1 Test Lane, Bengaluru');
  assert.equal(saved.data.restaurant.setupCompleted, true);
  assert.equal(saved.data.restaurant.theme.primary, '#1F2937');
  assert.equal(saved.data.restaurant.themePreset, 'neutral');

  const badSlug = await mutate({
    type: 'UPDATE_RESTAURANT_PROFILE', role: 'manager', profile: { ...profile, slug: 'Not A Slug' },
  });
  assert.equal(badSlug.status, 400);
});

test('branding mutation stores a logo and applies a validated brand preset', async () => {
  const theme = {
    primary: '#8C3A2B', primaryDark: '#6E2E22', accent: '#F0D9C8',
    surface: '#FDF8F4', ink: '#2A1D19', source: 'logo',
  };
  const logoUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wFjYQAAAABJRU5ErkJggg==';
  const saved = await mutate({ type: 'UPDATE_BRANDING', role: 'manager', logoUrl, theme, themePreset: 'cafe' });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal(saved.data.restaurant.logoUrl, logoUrl);
  assert.equal(saved.data.restaurant.themePreset, 'cafe');
  assert.equal(saved.data.restaurant.theme.primary, '#7C2D12');
  assert.equal(saved.data.restaurant.theme.source, 'default');

  const logoOnly = await mutate({ type: 'UPDATE_BRANDING', role: 'manager', logoUrl: '', theme });
  assert.equal(logoOnly.status, 200, JSON.stringify(logoOnly.data));
  assert.equal(logoOnly.data.restaurant.themePreset, 'cafe');

  const invalidPreset = await mutate({
    type: 'UPDATE_BRANDING', role: 'manager', logoUrl, theme, themePreset: 'neon',
  });
  assert.equal(invalidPreset.status, 400);
  assert.equal(invalidPreset.data.error.code, 'VALIDATION_ERROR');

  const unsafe = await mutate({
    type: 'UPDATE_BRANDING', role: 'manager', logoUrl: 'data:image/svg+xml;base64,abc', theme,
  });
  assert.equal(unsafe.status, 400);
  assert.equal(unsafe.data.error.code, 'VALIDATION_ERROR');
});

test('menu CSV import validates rows and creates categories, items and groups', async () => {
  const bad = await mutate({
    type: 'IMPORT_MENU', role: 'manager', mode: 'replace',
    csv: 'Category,Item,Description,Price,Available,Featured,Prep minutes,Options\nCoffee,Bad Coffee,,abc,yes,no,5,',
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error.code, 'VALIDATION_ERROR');
  assert.equal(bad.data.error.details.errors[0].row, 2);

  const badImage = await mutate({
    type: 'IMPORT_MENU', role: 'manager', mode: 'replace',
    csv: [
      'Category,Item,Description,Price,Available,Featured,Prep minutes,Options,Image URL',
      'Coffee,Unsafe Coffee,,90,yes,no,5,,javascript:alert(1)',
    ].join('\n'),
  });
  assert.equal(badImage.status, 400, JSON.stringify(badImage.data));
  assert.match(badImage.data.error.message, /Image URL must be a local path/);

  const csv = [
    'Category,Item,Description,Price,Available,Featured,Prep minutes,Options,Image URL',
    'Coffee,Filter Coffee,"South Indian filter coffee",90,yes,yes,5,"Milk [single, required]: Regular=0; Oat=20",/menu/drinks.svg',
    'Snacks,Garlic Bread,"Oven baked with herb butter",140,yes,no,9,"Sauce [single, required]: Garlic=0; Cheese=20",/menu/snacks.svg',
  ].join('\n');
  const imported = await mutate({ type: 'IMPORT_MENU', role: 'manager', mode: 'replace', csv });
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  const coffee = imported.data.menuItems.find((item) => item.name === 'Filter Coffee');
  assert.equal(coffee.pricePaise, 9000);
  assert.equal(coffee.featured, true);
  assert.equal(coffee.groupIds.length, 1);
  assert.equal(coffee.imageUrl, '/menu/drinks.svg');
  const milk = imported.data.groups.find((group) => group.name === 'Milk');
  assert.equal(milk.required, true);
  assert.equal(milk.options.find((option) => option.name === 'Oat').priceModifierPaise, 2000);
  assert.ok(imported.data.categories.some((category) => category.name === 'Coffee'));
  assert.ok(imported.data.orders.some((order) => order.id === 'order_104'), 'historical orders preserved');
});

test('table count setup adds tables, rewrites QR tokens and protects active tables', async () => {
  const grown = await mutate({ type: 'SET_TABLE_COUNT', role: 'manager', count: 12 });
  assert.equal(grown.status, 200, JSON.stringify(grown.data));
  assert.equal(grown.data.tables.length, 12);
  assert.ok(grown.data.tables.every((table) => table.qrCode.startsWith('cafe-test-table-')));
  assert.equal(grown.data.tables.at(-1).label, 'T12');

  const blocked = await mutate({ type: 'SET_TABLE_COUNT', role: 'manager', count: 2 });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.error.code, 'CONFLICT');

  const invalid = await mutate({ type: 'SET_TABLE_COUNT', role: 'manager', count: 99 });
  assert.equal(invalid.status, 400);
});

test('imported menu can take a real order with server-side option pricing', async () => {
  const snapshot = await state();
  const coffee = snapshot.menuItems.find((item) => item.name === 'Filter Coffee');
  const milk = snapshot.groups.find((group) => group.name === 'Milk');
  const oat = milk.options.find((option) => option.name === 'Oat');
  const placed = await mutate({
    type: 'PLACE_ORDER', role: 'customer', tableNumber: 1,
    lines: [{ key: 'setup-coffee', menuItemId: coffee.id, quantity: 1, options: [{ groupId: milk.id, optionId: oat.id }], notes: '' }],
  });
  assert.equal(placed.status, 200, JSON.stringify(placed.data));
  const order = placed.data.orders[0];
  assert.equal(order.subtotalPaise, 11000);
  assert.equal(order.taxPaise, 550);
  assert.equal(order.totalPaise, 11550);
  assert.equal(order.items[0].options[0].optionName, 'Oat');
  assert.equal(order.estimatedMinutes, 10);
});

test('reset clears all café setup changes and restores the seeded café', async () => {
  const reset = await mutateAs('owner', { type: 'RESET' });
  assert.equal(reset.status, 200);
  const final = await state();
  assert.equal(final.restaurant.slug, 'olive-kitchen');
  assert.equal(final.restaurant.name, 'The Olive Kitchen');
  assert.equal(final.restaurant.logoUrl, '');
  assert.equal(final.restaurant.setupCompleted, false);
  assert.equal(final.tables.length, 16);
  assert.equal(final.menuItems.length, 12);
  assert.equal(final.orders.length, 4);
});

test('settings sanitize links, Wi-Fi and loyalty thresholds', async () => {
  await resetState();
  const snapshot = await state();
  assert.equal(snapshot.restaurant.settings.wifi.enabled, true);
  assert.equal(snapshot.restaurant.settings.wifi.ssid, 'OliveGuest');
  assert.equal(snapshot.restaurant.settings.loyalty.enabled, true);
  assert.equal(snapshot.restaurant.businessType, 'restaurant');
  assert.deepEqual(snapshot.restaurant.fulfilmentModes, ['table']);
  assert.equal(snapshot.restaurant.settings.payments.cashEnabled, true);
  assert.equal(snapshot.restaurant.settings.loyalty.rewardExpiryDays, 14);

  const unsafe = await updateSettings({
    reviewUrl: 'javascript:alert(1)',
    wifi: { shortcutUrl: 'javascript:alert(2)' },
    loyalty: { eligibleVisits: 999, rewardExpiryDays: 9999 },
    payments: { cashEnabled: false },
  });
  assert.ok(!unsafe.restaurant.settings.reviewUrl.startsWith('javascript:'));
  assert.ok(!unsafe.restaurant.settings.wifi.shortcutUrl.startsWith('javascript:'));
  assert.equal(unsafe.restaurant.settings.loyalty.eligibleVisits, 50);
  assert.equal(unsafe.restaurant.settings.loyalty.rewardExpiryDays, 365);
  assert.equal(unsafe.restaurant.settings.payments.cashEnabled, false);

  const safe = await updateSettings({
    reviewUrl: 'https://example.com/review',
    wifi: { shortcutUrl: 'WIFI:T:WPA;S:OliveGuest;P:olive1234;;' },
    loyalty: { eligibleVisits: 2, rewardExpiryDays: 21 },
    payments: { cashEnabled: true },
  });
  assert.equal(safe.restaurant.settings.reviewUrl, 'https://example.com/review');
  assert.equal(safe.restaurant.settings.wifi.shortcutUrl, 'WIFI:T:WPA;S:OliveGuest;P:olive1234;;');
  assert.equal(safe.restaurant.settings.loyalty.eligibleVisits, 2);
  assert.equal(safe.restaurant.settings.loyalty.rewardExpiryDays, 21);
  assert.equal(safe.restaurant.settings.payments.cashEnabled, true);
  await resetState();
});

test('business type and fulfilment modes are administrator-controlled and normalised', async () => {
  await resetState();

  const anonymous = await mutate({ type: 'UPDATE_BUSINESS_PROFILE', role: 'customer', businessType: 'cafe', fulfilmentModes: ['counter'] });
  assert.equal(anonymous.status, 401);
  const kitchen = await mutateAs('kitchen', { type: 'UPDATE_BUSINESS_PROFILE', businessType: 'cafe', fulfilmentModes: ['counter'] });
  assert.equal(kitchen.status, 403);

  const cafe = await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'cafe',
    fulfilmentModes: ['pickup', 'counter'],
  });
  assert.equal(cafe.status, 200, JSON.stringify(cafe.data));
  assert.equal(cafe.data.restaurant.businessType, 'cafe');
  assert.deepEqual(cafe.data.restaurant.fulfilmentModes, ['counter', 'pickup']);

  const bakery = await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'owner',
    businessType: 'bakery',
    fulfilmentModes: ['table', 'pickup'],
  });
  assert.equal(bakery.status, 200, JSON.stringify(bakery.data));
  assert.equal(bakery.data.restaurant.businessType, 'bakery');
  assert.deepEqual(bakery.data.restaurant.fulfilmentModes, ['pickup'], 'table service is not valid for a bakery');

  const invalid = await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'nightclub',
    fulfilmentModes: ['table'],
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR');
  await resetState();
});

test('loyalty counts one visit per session, progresses, identifies and redeems once', async () => {
  await resetState();
  await updateSettings({ loyalty: { eligibleVisits: 2 } });

  const guestToken = 'guest_loyalty_test_01';
  const identified = await mutate({
    type: 'IDENTIFY_LOYALTY', role: 'customer', guestToken, name: 'Loyalty Guest', phone: '+91 90000 00001',
  });
  assert.equal(identified.status, 200, JSON.stringify(identified.data));
  assert.equal(identified.data.customers.find((entry) => entry.guestToken === guestToken).visits, 0);

  const first = await placeTestOrder(12, guestToken);
  await advanceToClosed(first.id, guestToken);
  let current = await state();
  let visits = current.loyaltyActivity.filter((entry) => entry.type === 'visit' && entry.guestToken === guestToken);
  assert.equal(visits.length, 1);
  assert.equal(visits[0].visitsAfter, 1);
  assert.equal(current.customers.find((entry) => entry.guestToken === guestToken).visits, 1);

  // A second order in the same session must not count as a second visit.
  const sameSession = await placeTestOrder(12, guestToken);
  assert.equal(sameSession.sessionId, first.sessionId);
  await advanceToClosed(sameSession.id, guestToken);
  current = await state();
  visits = current.loyaltyActivity.filter((entry) => entry.type === 'visit' && entry.guestToken === guestToken);
  assert.equal(visits.length, 1);

  // Close the session, start a new visit, and reach the configured threshold.
  const closed = await mutate({ type: 'CLOSE_SESSION', role: 'manager', sessionId: first.sessionId });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  const secondVisit = await placeTestOrder(12, guestToken);
  assert.notEqual(secondVisit.sessionId, first.sessionId);
  await advanceToClosed(secondVisit.id, guestToken);
  current = await state();
  visits = current.loyaltyActivity.filter((entry) => entry.type === 'visit' && entry.guestToken === guestToken);
  assert.equal(visits.length, 2);
  assert.equal(Math.max(...visits.map((entry) => entry.visitsAfter)), 2);
  assert.equal(current.customers.find((entry) => entry.guestToken === guestToken).visits, 2);

  const redeemable = visits.find((entry) => entry.visitsAfter === 2);
  const reward = current.loyaltyRewards.find((entry) => entry.guestToken === guestToken);
  assert.ok(reward, 'a reward code must be issued at the threshold');
  assert.match(reward.code, /^LF-[A-Z0-9]{6}$/);
  assert.equal(reward.status, 'active');
  assert.equal(reward.sourceActivityId, redeemable.id);
  const expiryMs = new Date(reward.expiresAt).getTime() - new Date(reward.issuedAt).getTime();
  assert.ok(expiryMs >= 13.9 * 24 * 60 * 60 * 1000, 'reward expiry must be about 14 days');

  const redeemed = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role: 'manager', code: reward.code });
  assert.equal(redeemed.status, 200, JSON.stringify(redeemed.data));
  const redemption = redeemed.data.loyaltyActivity.find((entry) => entry.type === 'redemption');
  assert.equal(redemption.guestToken, guestToken);
  assert.equal(redemption.redeemedActivityId, redeemable.id);
  assert.equal(redemption.rewardId, reward.id);
  assert.equal(redeemed.data.loyaltyRewards.find((entry) => entry.id === reward.id).status, 'redeemed');

  const duplicate = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role: 'manager', code: reward.code });
  assert.equal(duplicate.status, 409);
  const duplicateByVisit = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role: 'manager', activityId: redeemable.id });
  assert.equal(duplicateByVisit.status, 409);
  await resetState();
});

test('a closed visit earns no stamp until payment succeeds, then exactly once', async () => {
  await resetState();
  await updateSettings({ loyalty: { eligibleVisits: 2 } });
  const guestToken = 'guest_unpaid_close_01';
  const order = await placeTestOrder(16, guestToken);
  await advanceToServed(order.id);
  const confirmed = await mutate(
    { type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  const closed = await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: order.id, action: 'close' });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));

  let current = await state();
  assert.equal(
    current.loyaltyActivity.filter((entry) => entry.guestToken === guestToken && entry.type === 'visit').length,
    0,
    'closing an unpaid order must not award a visit stamp',
  );

  await settleViaCash({ sessionId: order.sessionId }, guestToken);

  current = await state();
  assert.equal(
    current.loyaltyActivity.filter((entry) => entry.guestToken === guestToken && entry.type === 'visit').length,
    1,
    'payment after close should record the visit once',
  );
  await resetState();
});

test('an expired loyalty reward code is rejected server-side', async () => {
  await resetState();
  await updateSettings({ loyalty: { eligibleVisits: 2, rewardExpiryDays: 14 } });
  const guestToken = 'guest_reward_expiry_01';

  const first = await placeTestOrder(13, guestToken);
  await advanceToClosed(first.id, guestToken);
  const closed = await mutate({ type: 'CLOSE_SESSION', role: 'manager', sessionId: first.sessionId });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  const second = await placeTestOrder(13, guestToken);
  await advanceToClosed(second.id, guestToken);

  const current = await state();
  const reward = current.loyaltyRewards.find((entry) => entry.guestToken === guestToken);
  assert.ok(reward, 'reward should be issued at the threshold');

  // Simulate the clock passing the expiry date by editing the local demo store.
  const storePath = path.join(process.cwd(), 'data', 'demo-store.json');
  const store = JSON.parse(await fs.readFile(storePath, 'utf8'));
  const storedReward = store.loyaltyRewards.find((entry) => entry.id === reward.id);
  storedReward.expiresAt = '2000-01-01T00:00:00.000Z';
  await fs.writeFile(storePath, JSON.stringify(store, null, 2));

  const rejected = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role: 'manager', code: reward.code });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.data.error.code, 'CONFLICT');
  assert.match(rejected.data.error.message, /expired/i);

  const after = await state();
  assert.equal(after.loyaltyRewards.find((entry) => entry.id === reward.id).status, 'expired');
  await resetState();
});

test('cash payments stay pending until staff confirm receipt', async () => {
  await resetState();
  const guestToken = 'guest_cash_flow_01';
  const order = await placeTestOrder(14, guestToken);
  const sessionId = order.sessionId;

  // A different browser token cannot reserve another guest's table bill.
  const stolen = await mutate(
    { type: 'REQUEST_CASH_PAYMENT', role: 'customer', sessionId },
    { 'x-guest-token': 'guest_someone_else_01' },
  );
  assert.equal(stolen.status, 404);

  const requested = await mutate(
    { type: 'REQUEST_CASH_PAYMENT', role: 'customer', sessionId },
    { 'x-guest-token': guestToken },
  );
  assert.equal(requested.status, 200, JSON.stringify(requested.data));

  let current = await state();
  const cash = current.payments.find(
    (payment) => payment.method === 'cash' && payment.sessionId === sessionId && payment.status === 'pending',
  );
  assert.ok(cash, 'a pending cash payment is recorded');
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'cash_pending');
  // Payment and fulfilment statuses are independent.
  assert.equal(current.orders.find((entry) => entry.id === order.id).status, 'new');

  // Pressing the same button again must not create a second promise.
  const repeat = await mutate(
    { type: 'REQUEST_CASH_PAYMENT', role: 'customer', sessionId },
    { 'x-guest-token': guestToken },
  );
  assert.equal(repeat.status, 200);
  current = await state();
  assert.equal(
    current.payments.filter((payment) => payment.method === 'cash' && payment.sessionId === sessionId).length,
    1,
  );

  // A gateway checkout cannot reserve a bill that is already promised to cash.
  const gateway = await api('POST', '/api/payments/intent', { sessionId, tipPaise: 0 });
  assert.equal(gateway.status, 409);

  // Guests and staff without admin rights cannot settle cash.
  const anonymousConfirm = await mutate({ type: 'CONFIRM_CASH_PAYMENT', role: 'customer', paymentId: cash.id });
  assert.equal(anonymousConfirm.status, 401);
  const kitchenConfirm = await mutateAs('kitchen', { type: 'CONFIRM_CASH_PAYMENT', paymentId: cash.id });
  assert.equal(kitchenConfirm.status, 403);

  const confirmed = await mutate({ type: 'CONFIRM_CASH_PAYMENT', role: 'manager', paymentId: cash.id });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  current = await state();
  const settled = current.payments.find((payment) => payment.id === cash.id);
  assert.equal(settled.status, 'succeeded');
  assert.equal(settled.cashConfirmedBy, 'manager');
  assert.ok(settled.confirmedAt);
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'paid');

  // Confirming twice is idempotent and never duplicates the record.
  const duplicate = await mutate({ type: 'CONFIRM_CASH_PAYMENT', role: 'manager', paymentId: cash.id });
  assert.equal(duplicate.status, 200);
  current = await state();
  assert.equal(current.payments.filter((payment) => payment.id === cash.id).length, 1);
  await resetState();
});

test('a ready order asks the guest and only the owning guest can confirm service', async () => {
  await resetState();
  const guestToken = 'guest_ready_flow_01';
  const order = await placeTestOrder(14, guestToken);

  for (const action of ['start_preparation', 'mark_ready']) {
    const response = await mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: order.id, action });
    assert.equal(response.status, 200, `${action}: ${JSON.stringify(response.data)}`);
  }

  // Another browser token cannot claim the ready order as served.
  const stolen = await mutate(
    { type: 'CONFIRM_ORDER_SERVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': 'guest_ready_intruder_01' },
  );
  assert.equal(stolen.status, 404);

  // "Not yet" keeps READY, creates one staff alert, and never duplicates it.
  const notServed = await mutate(
    { type: 'REPORT_ORDER_NOT_SERVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(notServed.status, 200, JSON.stringify(notServed.data));
  assert.equal(
    notServed.data.orders.find((entry) => entry.id === order.id).status,
    'ready',
    'the kitchen-ready order must stay READY when the guest says not yet',
  );
  const alerts = notServed.data.assistance.filter(
    (entry) => entry.orderId === order.id && entry.requestType === 'other',
  );
  assert.equal(alerts.length, 1, 'one deduped staff alert per ready order');
  assert.equal(alerts[0].status, 'pending');

  const repeated = await mutate(
    { type: 'REPORT_ORDER_NOT_SERVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(repeated.status, 200, JSON.stringify(repeated.data));
  assert.equal(
    repeated.data.assistance.filter((entry) => entry.orderId === order.id && entry.requestType === 'other').length,
    1,
    'repeated “not yet” taps must not spam staff',
  );

  // The owning guest confirms service: READY → SERVED, and the alert is resolved.
  const served = await mutate(
    { type: 'CONFIRM_ORDER_SERVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(served.status, 200, JSON.stringify(served.data));
  const servedOrder = served.data.orders.find((entry) => entry.id === order.id);
  assert.equal(servedOrder.status, 'served');
  assert.ok(servedOrder.servedAt);
  assert.equal(
    served.data.assistance.find((entry) => entry.id === alerts[0].id).status,
    'resolved',
    'confirming service resolves the guest alert',
  );

  // Double taps keep the original served timestamp.
  const duplicate = await mutate(
    { type: 'CONFIRM_ORDER_SERVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(duplicate.status, 200);
  assert.equal(
    duplicate.data.orders.find((entry) => entry.id === order.id).servedAt,
    servedOrder.servedAt,
  );

  // The Received confirmation still works after service.
  const received = await mutate(
    { type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id },
    { 'x-guest-token': guestToken },
  );
  assert.equal(received.status, 200, JSON.stringify(received.data));
  assert.equal(received.data.orders.find((entry) => entry.id === order.id).status, 'received');
  await resetState();
});

test('menu availability can be paused in bulk, duplicated, and QR links are generated', async () => {
  await resetState();
  const before = await state();

  const paused = await mutate({
    type: 'SET_MENU_AVAILABILITY', role: 'manager', itemIds: ['item_brownie', 'item_cake'], available: false,
  });
  assert.equal(paused.status, 200, JSON.stringify(paused.data));
  assert.equal(paused.data.menuItems.find((item) => item.id === 'item_brownie').available, false);
  assert.equal(paused.data.menuItems.find((item) => item.id === 'item_cake').available, false);

  const blocked = await mutate({
    type: 'PLACE_ORDER', role: 'customer', tableNumber: 12,
    lines: [{ key: 'paused-item', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.data.error.code, 'VALIDATION_ERROR');

  await mutate({ type: 'SET_MENU_AVAILABILITY', role: 'manager', itemIds: ['item_brownie'], available: true });
  const order = await placeTestOrder(12);
  assert.ok(order.id);

  const duplicated = await mutate({ type: 'DUPLICATE_MENU_ITEM', role: 'manager', itemId: 'item_brownie' });
  assert.equal(duplicated.status, 200, JSON.stringify(duplicated.data));
  assert.equal(duplicated.data.menuItems.length, before.menuItems.length + 1);
  const copy = duplicated.data.menuItems.find((item) => item.name === 'Chocolate Brownie (copy)');
  assert.ok(copy);
  assert.equal(copy.available, false);

  const notifications = duplicated.data.notifications;
  const orderNotification = notifications.find((entry) => entry.id === `order-new:${order.id}`);
  assert.ok(orderNotification);
  assert.ok(orderNotification.roles.includes('manager'));

  const marked = await mutate({ type: 'MARK_NOTIFICATION_READ', role: 'manager', notificationId: orderNotification.id });
  assert.ok(marked.data.notifications.find((entry) => entry.id === orderNotification.id).readBy.includes('manager'));
  const allRead = await mutate({ type: 'MARK_NOTIFICATION_READ', role: 'manager' });
  assert.ok(
    allRead.data.notifications
      .filter((entry) => entry.roles.includes('manager'))
      .every((entry) => entry.readBy.includes('manager')),
  );

  const qr = await api('GET', '/api/tables/qr', undefined, await login('manager'));
  assert.equal(qr.status, 200, JSON.stringify(qr.data));
  assert.equal(qr.data.items.length, 16);
  assert.ok(qr.data.items.every((item) => item.dataUrl.startsWith('data:image/png')));
  assert.ok(qr.data.items.every((item) => item.url.includes(`table=${item.tableNumber}`)));
  const qrState = await state();
  assert.ok(qr.data.items.every((item) => new URL(item.url).searchParams.get('k') === qrState.tables.find((table) => table.id === item.tableId).qrToken));
  const individualQr = await api('GET', '/api/tables/table_7/qr', undefined, await login('manager'));
  assert.equal(individualQr.status, 200);
  assert.equal(new URL(individualQr.headers.get('x-menu-url')).searchParams.get('k'), qrState.tables.find((table) => table.id === 'table_7').qrToken);
  await resetState();
});

test('table data and table orders require the matching QR token', async () => {
  await resetState();
  const snapshot = await state();
  const tableA = snapshot.tables.find((table) => table.tableNumber === 4);
  const tableB = snapshot.tables.find((table) => table.tableNumber === 5);
  const lines = [{ key: 'qr-token-order', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }];

  const missing = await api('GET', '/api/state?table=4');
  assert.equal(missing.status, 200);
  assert.equal(missing.data.tables.length, 0);
  assert.equal(missing.data.sessions.length, 0);
  const wrong = await api('GET', `/api/state?table=4&k=${encodeURIComponent(tableB.qrToken)}`);
  assert.equal(wrong.status, 200);
  assert.equal(wrong.data.tables.length, 0);
  const session = snapshot.sessions.find((entry) => entry.tableId === tableA.id);
  if (session) {
    const missingBill = await api('GET', `/api/sessions/${session.id}/bill`);
    const wrongBill = await api('GET', `/api/sessions/${session.id}/bill?table=4&k=${encodeURIComponent(tableB.qrToken)}`);
    assert.equal(missingBill.status, 404);
    assert.equal(wrongBill.status, 404);
  }

  for (const tableToken of [undefined, tableB.qrToken]) {
    const body = { type: 'PLACE_ORDER', tableNumber: 4, lines, ...(tableToken ? { tableToken } : {}) };
    const rejected = await api('POST', '/api/mutations', body);
    assert.equal(rejected.status, 404);
    assert.equal(rejected.data.error.code, 'NOT_FOUND');
  }

  const allowed = await api('GET', `/api/state?table=4&k=${encodeURIComponent(tableA.qrToken)}`);
  assert.deepEqual(allowed.data.tables.map((table) => table.tableNumber), [4]);
  assert.ok(!Object.hasOwn(allowed.data.tables[0], 'qrToken') || !allowed.data.tables[0].qrToken);
  await resetState();
});

test('a table token cannot read another table and regeneration revokes the previous QR', async () => {
  await resetState();
  const before = await state();
  const tableA = before.tables.find((table) => table.tableNumber === 2);
  const tableB = before.tables.find((table) => table.tableNumber === 3);

  const crossTable = await api('GET', `/api/state?table=3&k=${encodeURIComponent(tableA.qrToken)}`);
  assert.equal(crossTable.data.tables.length, 0);

  const regenerated = await mutateAs('manager', {
    type: 'REGENERATE_TABLE_QR_TOKEN',
    tableId: tableA.id,
  });
  assert.equal(regenerated.status, 200, JSON.stringify(regenerated.data));
  const currentToken = regenerated.data.tables.find((table) => table.id === tableA.id).qrToken;
  assert.notEqual(currentToken, tableA.qrToken);
  const oldQr = await api('GET', `/api/state?table=2&k=${encodeURIComponent(tableA.qrToken)}`);
  const newQr = await api('GET', `/api/state?table=2&k=${encodeURIComponent(currentToken)}`);
  const tableBWithOwnToken = await api('GET', `/api/state?table=3&k=${encodeURIComponent(tableB.qrToken)}`);
  assert.equal(oldQr.data.tables.length, 0);
  assert.deepEqual(newQr.data.tables.map((table) => table.tableNumber), [2]);
  assert.deepEqual(tableBWithOwnToken.data.tables.map((table) => table.tableNumber), [3]);
  await resetState();
});

test('delays flag an order without changing its status', async () => {
  await resetState();
  const delayed = await mutate({ type: 'SET_DELAY', role: 'manager', orderId: 'order_103', delayed: true });
  assert.equal(delayed.status, 200, JSON.stringify(delayed.data));
  const flagged = delayed.data.orders.find((order) => order.id === 'order_103');
  assert.equal(flagged.delayed, true);
  assert.equal(flagged.status, 'preparing');
  assert.ok(delayed.data.notifications.some((entry) => entry.id === 'delay:order_103'));

  const forbidden = await mutate({ type: 'SET_DELAY', role: 'customer', orderId: 'order_103', delayed: false });
  assert.equal(forbidden.status, 401);

  const cleared = await mutate({ type: 'SET_DELAY', role: 'manager', orderId: 'order_103', delayed: false });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.orders.find((order) => order.id === 'order_103').status, 'preparing');
  await resetState();
});

test('razorpay sandbox refuses to create an order without server credentials', async () => {
  await resetState();
  await updateSettings({ payments: { provider: 'razorpay_sandbox' } });
  const order = await placeTestOrder(14);
  const response = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(response.status, 503, JSON.stringify(response.data));
  assert.equal(response.data.error.code, 'PAYMENT_CONFIG');
  const current = await state();
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'unpaid');
  assert.equal(current.paymentIntents.length, 0);
  await resetState();
});

test('waiter /service route is removed, ordering pause blocks new orders non-destructively, and categories can be edited', async () => {
  await resetState();

  // Waiter UI route is removed while Admin/Kitchen/Customer remain.
  const serviceRes = await api('GET', '/service');
  assert.equal(serviceRes.status, 404);

  // Ordering pause blocks PLACE_ORDER without modifying individual item availability.
  await updateSettings({
    operations: {
      orderingPaused: true,
      orderingPausedMessage: 'Kitchen catching up — back in 10 minutes.',
    },
  });
  const pausedOrder = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    tableNumber: 12,
    lines: [{ key: 'paused-test', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(pausedOrder.status, 409);
  assert.match(pausedOrder.data.error.message, /Kitchen catching up/);

  await updateSettings({ operations: { orderingPaused: false } });
  const current = await state();
  assert.equal(current.menuItems.find((item) => item.id === 'item_tiramisu').available, false, 'sold-out item stays unavailable');
  assert.equal(current.menuItems.find((item) => item.id === 'item_brownie').available, true);

  const resumedOrder = await placeTestOrder(12, 'guest_pause_resume_01');
  // Guest responses strip the anonymous token; staff state still records it.
  const resumedState = await state();
  assert.equal(
    resumedState.orders.find((entry) => entry.id === resumedOrder.id).guestToken,
    'guest_pause_resume_01',
  );

  // Categories can be created and updated, and empty names are rejected.
  const invalidCat = await mutate({
    type: 'UPSERT_CATEGORY',
    role: 'manager',
    category: { id: 'cat_bad', restaurantId: current.restaurant.id, name: '   ', sortOrder: 10, active: true },
  });
  assert.equal(invalidCat.status, 400);

  const createdCat = await mutate({
    type: 'UPSERT_CATEGORY',
    role: 'manager',
    category: { id: 'cat_specials_test', restaurantId: current.restaurant.id, name: 'Chef Specials', sortOrder: 5, active: true },
  });
  assert.equal(createdCat.status, 200);
  assert.ok(createdCat.data.categories.some((cat) => cat.id === 'cat_specials_test' && cat.name === 'Chef Specials'));

  await resetState();
});

// ---------------------------------------------------------------------------
// Authentication, authorization and tenant data boundaries
// ---------------------------------------------------------------------------

const DEV_SESSION_SECRET =
  process.env.SESSION_SECRET || 'tableflow-development-session-secret-do-not-use-in-production';

function signTestToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', DEV_SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}

async function scopedState(query = '', guestToken = '') {
  const response = await fetch(`${BASE}/api/state${await withTableToken(query)}`, {
    headers: guestToken ? { 'x-guest-token': guestToken } : undefined,
  });
  const text = await response.text();
  assert.equal(response.status, 200, `scoped state failed: ${text}`);
  return JSON.parse(text);
}

test('staff sign-in verifies hashed credentials and returns a session cookie', async () => {
  const invalid = await api('POST', '/api/auth/login', { username: 'manager', password: 'definitely-wrong' });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.data.error.code, 'INVALID_CREDENTIALS');

  const missing = await api('POST', '/api/auth/login', { username: 'manager' });
  assert.equal(missing.status, 400);

  const response = await api('POST', '/api/auth/login', STAFF_LOGIN.manager);
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.equal(response.data.session.role, 'manager');
  assert.equal(response.data.session.restaurantId, 'rest_olive_kitchen');
  assert.equal('passwordHash' in response.data.session, false);

  // The seeded hash is a salted scrypt digest, never the plaintext password.
  const { readFile } = await import('node:fs/promises');
  const stored = JSON.parse(await readFile(path.join(process.cwd(), 'data', 'staff-accounts.json'), 'utf8'));
  const manager = stored.find((account) => account.username === 'manager');
  assert.match(manager.passwordHash, /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
  assert.ok(!JSON.stringify(stored).includes(STAFF_LOGIN.manager.password));
});

test('logout revokes the server-side session so the old cookie stops working', async () => {
  const cookie = await login('owner', { fresh: true });
  const before = await api('GET', '/api/tables/qr', undefined, cookie);
  assert.equal(before.status, 200);

  const logout = await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(logout.status, 200);

  const after = await api('GET', '/api/tables/qr', undefined, cookie);
  assert.equal(after.status, 401);
  assert.equal(after.data.error.code, 'UNAUTHENTICATED');

  // The cached owner cookie is now revoked; later tests sign in again.
  sessionCookies.delete('owner');
});

test('forged, expired and unsigned session tokens are rejected', async () => {
  const cookie = await login('manager');
  const token = decodeURIComponent(cookie.replace(/^tf_session=/, ''));
  const payload = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));

  const expired = signTestToken({ ...payload, exp: Math.floor(Date.now() / 1000) - 60 });
  const expiredRes = await api('GET', '/api/tables/qr', undefined, `tf_session=${expired}`);
  assert.equal(expiredRes.status, 401);

  const tampered = `${token.split('.')[0]}.not-a-real-signature`;
  const tamperedRes = await api('GET', '/api/tables/qr', undefined, `tf_session=${tampered}`);
  assert.equal(tamperedRes.status, 401);

  const unknownSession = signTestToken({ ...payload, sid: 'no-such-session' });
  const unknownRes = await api('GET', '/api/tables/qr', undefined, `tf_session=${unknownSession}`);
  assert.equal(unknownRes.status, 401);
});

test('middleware redirects unauthenticated staff pages and admits a valid signed cookie', async () => {
  const anonymous = await fetch(`${BASE}/admin`, { redirect: 'manual' });
  assert.equal(anonymous.status, 307);
  assert.match(anonymous.headers.get('location') ?? '', /\/login\?next=%2Fadmin/);

  const cookie = await login('manager');
  const authenticated = await fetch(`${BASE}/admin`, {
    headers: { Cookie: cookie },
    redirect: 'manual',
  });
  assert.notEqual(authenticated.status, 307);
});

test('guests cannot perform staff mutations and client-supplied roles are ignored', async () => {
  await resetState();
  const snapshot = await state();

  const guestAdmin = await api('POST', '/api/mutations', {
    type: 'UPSERT_MENU_ITEM',
    role: 'owner',
    item: { ...snapshot.menuItems[0], available: false },
  });
  assert.equal(guestAdmin.status, 401);
  assert.equal(guestAdmin.data.error.code, 'UNAUTHENTICATED');

  const guestReset = await api('POST', '/api/mutations', { type: 'RESET', role: 'owner' });
  assert.equal(guestReset.status, 401);

  const guestTransition = await api('POST', '/api/mutations', {
    type: 'TRANSITION_ORDER',
    role: 'manager',
    orderId: 'order_103',
    action: 'close',
  });
  assert.equal(guestTransition.status, 401);

  // A kitchen session is authenticated but not an administrator.
  const kitchenCookie = await login('kitchen');
  const kitchenAdmin = await api(
    'POST',
    '/api/mutations',
    { type: 'DELETE_MENU_ITEM', role: 'owner', itemId: 'item_cake' },
    kitchenCookie,
  );
  assert.equal(kitchenAdmin.status, 403);
  assert.equal(kitchenAdmin.data.error.code, 'FORBIDDEN');

  // A manager presenting `role: owner` is still only a manager.
  const escalation = await api(
    'POST',
    '/api/mutations',
    { type: 'RESET', role: 'owner' },
    await login('manager'),
  );
  assert.equal(escalation.status, 403);

  const current = await state();
  assert.equal(current.orders.length, 4, 'no guest mutation was applied');
  assert.ok(current.menuItems.some((item) => item.id === 'item_cake'), 'kitchen could not delete the item');
});

test('restaurant identity always comes from the server session, never the payload', async () => {
  await resetState();
  const managerCookie = await login('manager');
  const settings = (await state()).restaurant.settings;
  const response = await api(
    'POST',
    '/api/mutations',
    {
      type: 'UPDATE_SETTINGS',
      role: 'owner',
      restaurantId: 'rest_attacker_tenant',
      settings,
    },
    managerCookie,
  );
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.equal(response.data.restaurant.id, 'rest_olive_kitchen');
  assert.ok(response.data.staff.every((member) => member.restaurantId === 'rest_olive_kitchen'));
  await resetState();
});

test('guest snapshots never expose staff, customers, notifications or Wi-Fi passwords', async () => {
  await resetState();
  const guest = await guestState('?table=7');
  assert.equal(guest.staff.length, 0);
  assert.equal(guest.customers.length, 0);
  assert.equal(guest.notifications.length, 0);
  assert.equal(guest.restaurant.settings.wifi.password, '');
  assert.ok(!JSON.stringify(guest).includes('olive1234'), 'Wi-Fi password leaked in guest state');
  assert.ok(!JSON.stringify(guest).includes('marketing_opt_in'), 'customer consent leaked in guest state');
  assert.ok(guest.orders.every((order) => guest.tables.some((table) => table.id === order.tableId)));
  assert.ok(guest.orders.every((order) => order.guestToken === undefined));

  // Wi-Fi credentials require a valid, active table and never come from /api/state.
  const noTable = await api('GET', '/api/wifi');
  assert.equal(noTable.status, 400);
  const wifi = await api('GET', '/api/wifi?table=7');
  assert.equal(wifi.status, 200);
  assert.equal(wifi.data.password, 'olive1234');
  const invalidTable = await api('GET', '/api/wifi?table=99');
  assert.equal(invalidTable.status, 404);

  // Staff-only endpoints reject the same guest.
  const qr = await api('GET', '/api/tables/qr');
  assert.equal(qr.status, 401);
  const qrPng = await api('GET', '/api/tables/table_7/qr');
  assert.equal(qrPng.status, 401);
});

test('a customer only receives their own table and guest-token data', async () => {
  await resetState();
  const tokenA = 'guest_isolation_aaaa01';
  const tokenB = 'guest_isolation_bbbb02';
  const orderA = await placeTestOrder(12, tokenA);
  const orderB = await placeTestOrder(13, tokenB);

  const tableTwelve = await scopedState('?table=12');
  assert.ok(tableTwelve.orders.some((order) => order.id === orderA.id));
  assert.ok(!tableTwelve.orders.some((order) => order.id === orderB.id));
  assert.ok(tableTwelve.tables.every((table) => table.tableNumber === 12));

  const tokenOnly = await scopedState('', tokenB);
  assert.ok(tokenOnly.orders.some((order) => order.id === orderB.id));
  assert.ok(!tokenOnly.orders.some((order) => order.id === orderA.id));
  assert.ok(tokenOnly.customers.every((customer) => customer.guestToken === tokenB));
  assert.ok(tokenOnly.customers.every((customer) => customer.phone === ''));
});
test('RECORD_PAYMENT cannot settle an order through the public mutation endpoint', async () => {
  await resetState();
  const order = await placeTestOrder(15, 'guest_record_payment_01');
  const blocked = await mutate({
    type: 'RECORD_PAYMENT',
    role: 'manager',
    orderId: order.id,
    outcome: 'success',
    tipPaise: 0,
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.error.code, 'PAYMENT_VERIFICATION_REQUIRED');

  const current = await state();
  const untouched = current.orders.find((entry) => entry.id === order.id);
  assert.equal(untouched.paymentStatus, 'unpaid');
  assert.ok(!current.payments.some((payment) => payment.orderId === order.id));
  await resetState();
});

test('the demo login shortcut refuses to authenticate outside local demo mode', async () => {
  const response = await fetch(`${BASE}/api/auth/demo-login?role=manager&next=/admin`, { redirect: 'manual' });
  assert.equal(response.status, 303);
  assert.match(response.headers.get('location') ?? '', /\/login/);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('payment simulator endpoints return 404 when TF_DEMO_AUTH is off', async () => {
  await resetState();
  const sim = await api('POST', '/api/payments/simulate', { intentId: 'missing', outcome: 'success' });
  assert.equal(sim.status, 404);

  await updateSettings({ payments: { provider: 'local_simulator' } });
  const order = await placeTestOrder(12);
  const intent = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(intent.status, 404);
  await resetState();
});

test('CLOSE_SESSION rejects unpaid tables unless manager or owner passes forceReason (min 5 chars)', async () => {
  await resetState();
  const order1 = await placeTestOrder(12);
  await advanceToServed(order1.id);

  const deniedNoReason = await mutateAs('manager', { type: 'CLOSE_SESSION', sessionId: order1.sessionId });
  assert.equal(deniedNoReason.status, 409);
  assert.equal(deniedNoReason.data.error.code, 'CONFLICT');

  const deniedShort = await mutateAs('owner', {
    type: 'CLOSE_SESSION',
    sessionId: order1.sessionId,
    forceReason: ' ab ',
  });
  assert.equal(deniedShort.status, 400);
  assert.equal(deniedShort.data.error.code, 'VALIDATION_ERROR');

  const deniedKitchen = await mutateAs('kitchen', {
    type: 'CLOSE_SESSION',
    sessionId: order1.sessionId,
    forceReason: 'Guest walked out without paying',
  });
  assert.equal(deniedKitchen.status, 403);

  const stillOpen = (await state()).sessions.find((entry) => entry.id === order1.sessionId);
  assert.equal(stillOpen.status, 'open');

  const forcedByManager = await mutateAs('manager', {
    type: 'CLOSE_SESSION',
    sessionId: order1.sessionId,
    forceReason: 'Guest settled directly at counter',
  });
  assert.equal(forcedByManager.status, 200, JSON.stringify(forcedByManager.data));
  const closedSession1 = forcedByManager.data.sessions.find((entry) => entry.id === order1.sessionId);
  assert.equal(closedSession1.status, 'closed');
  assert.equal(closedSession1.forceClosedReason, 'Guest settled directly at counter');
  assert.equal(closedSession1.forceClosedAmountPaise, order1.totalPaise);
  const event1 = forcedByManager.data.notifications.find(
    (entry) => entry.event === 'session_force_closed' && entry.id === `session-force-close:${order1.sessionId}`,
  );
  assert.ok(event1, 'force-close must be logged as an event');
  assert.match(event1.body, /Guest settled directly at counter/);

  const order2 = await placeTestOrder(13);
  await advanceToServed(order2.id);
  const forcedByOwner = await mutateAs('owner', {
    type: 'CLOSE_SESSION',
    sessionId: order2.sessionId,
    forceReason: 'Owner comped walkout',
  });
  assert.equal(forcedByOwner.status, 200, JSON.stringify(forcedByOwner.data));
  assert.ok(
    forcedByOwner.data.notifications.some(
      (entry) => entry.event === 'session_force_closed' && entry.id === `session-force-close:${order2.sessionId}`,
    ),
  );

  const order3 = await placeTestOrder(14);
  await advanceToServed(order3.id);
  await settleViaCash({ sessionId: order3.sessionId });
  const closedPaid = await mutateAs('manager', { type: 'CLOSE_SESSION', sessionId: order3.sessionId });
  assert.equal(closedPaid.status, 200, JSON.stringify(closedPaid.data));
  assert.ok(
    !closedPaid.data.notifications.some(
      (entry) => entry.id === `session-force-close:${order3.sessionId}`,
    ),
  );
  await resetState();
});

test('simultaneous multi-table ordering across 16 tables avoids duplicates and cross-table leakage', async () => {
  await resetState();
  const tableNumbers = Array.from({ length: 16 }, (_, index) => index + 1);
  const start = performance.now();
  const results = await Promise.all(
    tableNumbers.map((tableNumber) =>
      mutate({
        type: 'PLACE_ORDER',
        role: 'customer',
        tableNumber,
        guestToken: `conc_guest_t${tableNumber}`,
        notes: `Concurrent table ${tableNumber}`,
        lines: [{
          key: `conc-${tableNumber}`,
          menuItemId: tableNumber % 2 === 0 ? 'item_cake' : 'item_brownie',
          quantity: 1,
          options: [],
          notes: `Table ${tableNumber} note`,
        }],
      }),
    ),
  );
  const elapsedMs = Math.round(performance.now() - start);
  console.log(`⏱ 16 simultaneous PLACE_ORDER calls completed in ${elapsedMs} ms`);

  for (const res of results) {
    assert.equal(res.status, 200, JSON.stringify(res.data));
  }

  const full = await state();
  const concurrentOrders = full.orders.filter((order) => order.guestToken?.startsWith('conc_guest_t'));
  assert.equal(concurrentOrders.length, 16);
  assert.equal(new Set(concurrentOrders.map((o) => o.id)).size, 16);
  assert.equal(new Set(concurrentOrders.map((o) => o.orderNumber)).size, 16);
  assert.equal(new Set(concurrentOrders.map((o) => o.tableId)).size, 16);
  assert.equal(new Set(concurrentOrders.map((o) => o.sessionId)).size, 16);

  // Verify scoped isolation and simultaneous Kitchen transitions on 5 tables
  const firstFive = concurrentOrders.slice(0, 5);
  const prepResults = await Promise.all(
    firstFive.map((order) =>
      mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: order.id, action: 'start_preparation' }),
    ),
  );
  for (const res of prepResults) assert.equal(res.status, 200);

  const readyResults = await Promise.all(
    firstFive.slice(0, 3).map((order) =>
      mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: order.id, action: 'mark_ready' }),
    ),
  );
  for (const res of readyResults) assert.equal(res.status, 200);

  const afterKitchen = await state();
  for (const order of firstFive.slice(0, 3)) {
    assert.equal(afterKitchen.orders.find((o) => o.id === order.id)?.status, 'ready');
  }
  for (const order of firstFive.slice(3, 5)) {
    assert.equal(afterKitchen.orders.find((o) => o.id === order.id)?.status, 'preparing');
  }

  // Verify customer scoped reads never leak sibling table orders
  const scopedT5 = await guestState('?table=5');
  assert.ok(scopedT5.orders.some((o) => o.notes === 'Concurrent table 5'));
  assert.ok(!scopedT5.orders.some((o) => o.notes === 'Concurrent table 6'));
  await resetState();
});

test('multi-order table session aggregates bill cleanly and awards one stamp per paid session', async () => {
  await resetState();
  const token = 'guest_multi_session_t6';
  const order1 = await placeTestOrder(6, token);
  await advanceToServed(order1.id);
  const recv = await mutate(
    { type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order1.id },
    { 'x-guest-token': token },
  );
  assert.equal(recv.status, 200);

  // Place second order on the exact same open session
  const order2 = await placeTestOrder(6, token);
  assert.equal(order2.sessionId, order1.sessionId);

  const billRes = await api('GET', await sessionBillUrl(order1.sessionId));
  assert.equal(billRes.status, 200);
  assert.equal(billRes.data.orders.length, 2);
  assert.equal(billRes.data.amountPaise, order1.totalPaise + order2.totalPaise);

  // Single cash payment settles both orders in the session
  await settleViaCash({ sessionId: order1.sessionId }, token);

  // Close both orders and verify loyalty yields exactly 1 visit stamp for the session
  await advanceToServed(order2.id);
  await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order2.id }, { 'x-guest-token': token });
  await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: order1.id, action: 'close' });
  await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: order2.id, action: 'close' });

  const afterClose = await state();
  const sessionVisits = afterClose.loyaltyActivity.filter(
    (entry) => entry.type === 'visit' && entry.sessionId === order1.sessionId,
  );
  assert.equal(sessionVisits.length, 1);
  await resetState();
});

test('A & B: loyalty redemption creates an atomic complimentary Kitchen ticket and rejects concurrent duplicates', async () => {
  await resetState();
  await updateSettings({ loyalty: { eligibleVisits: 2, rewardDescription: 'Chocolate Brownie' } });
  const guestToken = 'guest_loyalty_kitchen_01';

  // Earn a reward after 2 paid & closed visits
  const v1 = await placeTestOrder(8, guestToken);
  await advanceToClosed(v1.id, guestToken);
  await mutate({ type: 'CLOSE_SESSION', role: 'manager', sessionId: v1.sessionId });
  const v2 = await placeTestOrder(8, guestToken);
  await advanceToClosed(v2.id, guestToken);

  const before = await state();
  const reward = before.loyaltyRewards.find((entry) => entry.guestToken === guestToken && entry.status === 'active');
  assert.ok(reward, 'reward should be issued at 2 visits');

  // An invalid menuItemId override must fail atomically without marking the reward redeemed or creating a Kitchen ticket
  const failedAttempt = await mutate({
    type: 'REDEEM_LOYALTY_REWARD',
    role: 'manager',
    code: reward.code,
    menuItemId: 'item_nonexistent_999',
  });
  assert.equal(failedAttempt.status, 400);
  const afterFailure = await state();
  assert.equal(afterFailure.loyaltyRewards.find((r) => r.id === reward.id).status, 'active');
  assert.ok(!afterFailure.orders.some((o) => o.loyaltyRewardId === reward.id));

  // Unauthorized guest or kitchen cannot redeem rewards
  const guestBlocked = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role: 'customer', code: reward.code });
  assert.equal(guestBlocked.status, 401);
  const kitchenBlocked = await mutateAs('kitchen', { type: 'REDEEM_LOYALTY_REWARD', code: reward.code });
  assert.equal(kitchenBlocked.status, 403);

  // Fire 5 concurrent Admin redemptions on the exact same reward code
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      mutate({ type: 'REDEEM_LOYALTY_REWARD', role: 'manager', code: reward.code, note: `Attempt ${idx}` }),
    ),
  );
  const succeeded = concurrent.filter((res) => res.status === 200);
  const conflicts = concurrent.filter((res) => res.status === 409);
  assert.equal(succeeded.length, 1, 'exactly one concurrent redemption must succeed');
  assert.equal(conflicts.length, 4, 'remaining concurrent redemptions must fail with 409');

  const after = await state();
  const redeemedReward = after.loyaltyRewards.find((r) => r.id === reward.id);
  assert.equal(redeemedReward.status, 'redeemed');
  assert.ok(redeemedReward.redeemedOrderId, 'reward must reference complimentary order');

  const tickets = after.orders.filter((o) => o.loyaltyRewardId === reward.id);
  assert.equal(tickets.length, 1, 'exactly one complimentary Kitchen ticket created');
  const ticket = tickets[0];
  assert.equal(ticket.status, 'new');
  assert.equal(ticket.paymentStatus, 'paid');
  assert.equal(ticket.isComplimentary, true);
  assert.equal(ticket.totalPaise, 0);
  assert.equal(ticket.subtotalPaise, 0);
  assert.equal(ticket.loyaltyRewardCode, reward.code);
  assert.equal(ticket.sessionId, v2.sessionId);

  // Session bill must never charge for the complimentary ticket
  const billRes = await api('GET', await sessionBillUrl(v2.sessionId));
  assert.equal(billRes.status, 200);
  assert.equal(billRes.data.amountPaise, 0);

  // Kitchen prepares & marks ready, staff closes complimentary ticket, and NO extra visit stamp is granted
  const prep = await mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: ticket.id, action: 'start_preparation' });
  assert.equal(prep.status, 200);
  const ready = await mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: ticket.id, action: 'mark_ready' });
  assert.equal(ready.status, 200);
  await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: ticket.id, action: 'mark_served' });
  await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: ticket.id, action: 'close' });

  const afterClose = await state();
  assert.equal(
    afterClose.loyaltyActivity.filter((e) => e.type === 'visit' && e.guestToken === guestToken).length,
    2,
    'closing a complimentary loyalty ticket must not earn a free bonus stamp',
  );
  await resetState();
});

test('C & D: café counter and pickup lifecycles operate without a table number and settle independently', async () => {
  await resetState();
  const biz = await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'cafe',
    fulfilmentModes: ['counter', 'pickup', 'table'],
  });
  assert.equal(biz.status, 200);

  const counterToken = 'guest_cafe_counter_01';
  const counterRes = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    fulfilmentMode: 'counter',
    customerName: 'Asha Counter',
    guestToken: counterToken,
    notes: 'Oat milk',
    lines: [{
      key: 'cafe-counter-1',
      menuItemId: 'item_cold_coffee',
      quantity: 1,
      options: [{ groupId: 'grp_size', optionId: 'opt_large' }],
      notes: 'Less ice',
    }],
  });
  assert.equal(counterRes.status, 200, JSON.stringify(counterRes.data));
  const counterOrder = counterRes.data.orders[0];
  assert.equal(counterOrder.fulfilmentMode, 'counter');
  assert.equal(counterOrder.tableId, null);
  assert.equal(counterOrder.sessionId, null);
  assert.match(counterOrder.pickupCode, /^CT-\d+$/);

  // Disabled mode must still reject
  const onlyCounter = await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'cafe',
    fulfilmentModes: ['counter'],
  });
  assert.equal(onlyCounter.status, 200);
  const blockedPickup = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    fulfilmentMode: 'pickup',
    customerName: 'Blocked',
    lines: [{ key: 'b1', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(blockedPickup.status, 409);

  // Re-enable pickup for pickup lifecycle + payment test
  await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'cafe',
    fulfilmentModes: ['counter', 'pickup'],
  });

  // Counter order settles via Cash at reception without a sessionId
  const cashReq = await mutate(
    { type: 'REQUEST_CASH_PAYMENT', role: 'customer', orderId: counterOrder.id },
    { 'x-guest-token': counterToken },
  );
  assert.equal(cashReq.status, 200, JSON.stringify(cashReq.data));
  const pendingCash = (await state()).payments.find((p) => p.orderId === counterOrder.id && p.method === 'cash');
  assert.ok(pendingCash);
  const cashConf = await mutate({ type: 'CONFIRM_CASH_PAYMENT', role: 'manager', paymentId: pendingCash.id });
  assert.equal(cashConf.status, 200);

  // Advance counter order through Kitchen -> Ready -> Served -> Received -> Closed
  await mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: counterOrder.id, action: 'start_preparation' });
  await mutate({ type: 'TRANSITION_ORDER', role: 'kitchen', orderId: counterOrder.id, action: 'mark_ready' });
  await mutate({ type: 'CONFIRM_ORDER_SERVED', role: 'customer', orderId: counterOrder.id }, { 'x-guest-token': counterToken });
  await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: counterOrder.id }, { 'x-guest-token': counterToken });
  const closedCounter = await mutate({ type: 'TRANSITION_ORDER', role: 'manager', orderId: counterOrder.id, action: 'close' });
  assert.equal(closedCounter.status, 200);

  const afterCounter = await state();
  assert.equal(afterCounter.orders.find((o) => o.id === counterOrder.id).status, 'closed');
  assert.equal(afterCounter.orders.find((o) => o.id === counterOrder.id).paymentStatus, 'paid');
  assert.equal(
    afterCounter.loyaltyActivity.filter((e) => e.type === 'visit' && e.guestToken === counterToken).length,
    1,
    'paid & closed standalone counter order awards 1 visit stamp',
  );
  await resetState();
});

test('E, F, G & H: bakery preorder, multiple independent pickups, payment association and guest/tenant isolation', async () => {
  await resetState();
  const biz = await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'bakery',
    fulfilmentModes: ['pickup', 'counter'],
  });
  assert.equal(biz.status, 200);

  // Reject past pickup dates & missing pickup name
  const pastTime = new Date(Date.now() - 60 * 60_000).toISOString();
  const badPast = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    fulfilmentMode: 'pickup',
    customerName: 'Rohan',
    pickupAt: pastTime,
    lines: [{ key: 'bk-past', menuItemId: 'item_cake', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(badPast.status, 400);

  const futureTime = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
  const tokenA = 'guest_bakery_pickup_A';
  const tokenB = 'guest_bakery_pickup_B';

  const resA = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    fulfilmentMode: 'pickup',
    customerName: 'Meera Bakery',
    customerPhone: '+91 9811112222',
    pickupAt: futureTime,
    guestToken: tokenA,
    notes: 'Birthday message on cake',
    lines: [{ key: 'bk-a', menuItemId: 'item_cake', quantity: 1, options: [], notes: 'No egg' }],
  });
  assert.equal(resA.status, 200, JSON.stringify(resA.data));
  const orderA = resA.data.orders[0];
  assert.equal(orderA.isPreorder, true);
  assert.equal(orderA.tableId, null);
  assert.equal(orderA.sessionId, null);
  assert.match(orderA.pickupCode, /^PK-\d+$/);

  const resB = await mutate({
    type: 'PLACE_ORDER',
    role: 'customer',
    fulfilmentMode: 'pickup',
    customerName: 'Kabir Pickup',
    guestToken: tokenB,
    lines: [{ key: 'bk-b', menuItemId: 'item_brownie', quantity: 2, options: [], notes: '' }],
  });
  assert.equal(resB.status, 200, JSON.stringify(resB.data));
  const orderB = resB.data.orders[0];
  assert.notEqual(orderA.id, orderB.id);
  assert.notEqual(orderA.pickupCode, orderB.pickupCode);

  // Guest isolation: customerPhone must never appear in guest snapshot, and tokenB must not read/pay orderA
  const guestViewA = await scopedState('', tokenA);
  assert.ok(guestViewA.orders.some((o) => o.id === orderA.id));
  assert.ok(!guestViewA.orders.some((o) => o.id === orderB.id));
  assert.equal(guestViewA.orders.find((o) => o.id === orderA.id).customerPhone, undefined);

  const intruderBill = await api('GET', `/api/orders/${orderA.id}/bill${await orderQrQuery(orderA)}`, undefined, { 'x-guest-token': tokenB });
  assert.equal(intruderBill.status, 404);
  const intruderIntent = await api('POST', '/api/payments/intent', { orderId: orderA.id, tipPaise: 0 }, { 'x-guest-token': tokenB });
  assert.equal(intruderIntent.status, 404);

  // Order A bill and cash payment settlement leave Order B unpaid
  const billA = await api('GET', `/api/orders/${orderA.id}/bill${await orderQrQuery(orderA)}`, undefined, { 'x-guest-token': tokenA });
  assert.equal(billA.status, 200);
  assert.equal(billA.data.amountPaise, orderA.totalPaise);

  await settleViaCash({ orderId: orderA.id }, tokenA);

  const mid = await state();
  assert.equal(mid.orders.find((o) => o.id === orderA.id).paymentStatus, 'paid');
  assert.equal(mid.orders.find((o) => o.id === orderB.id).paymentStatus, 'unpaid');

  // Verify closed table sessions never leak historical orders or LF-XXXXXX rewards to a later bare `?table=N` visitor
  const tableToken = 'guest_closed_privacy_t11';
  await mutate({
    type: 'UPDATE_BUSINESS_PROFILE',
    role: 'manager',
    businessType: 'restaurant',
    fulfilmentModes: ['table'],
  });
  await updateSettings({ loyalty: { eligibleVisits: 2 } });
  const t1 = await placeTestOrder(11, tableToken);
  await advanceToClosed(t1.id, tableToken);
  await mutate({ type: 'CLOSE_SESSION', role: 'manager', sessionId: t1.sessionId });
  const t2 = await placeTestOrder(11, tableToken);
  await advanceToClosed(t2.id, tableToken);
  await mutate({ type: 'CLOSE_SESSION', role: 'manager', sessionId: t2.sessionId });

  const bareNextDiner = await guestState('?table=11');
  assert.equal(bareNextDiner.loyaltyRewards.length, 0, 'bare QR scan after session close must not leak previous diner reward codes');
  assert.ok(!bareNextDiner.orders.some((o) => o.id === t1.id || o.id === t2.id));
  await resetState();
});

// ---------------------------------------------------------------------------
// Phase 5 — recommendation pairings and telemetry
// ---------------------------------------------------------------------------

test('admin pairings are replaced atomically, deduplicated and validated', async () => {
  await resetState();
  const response = await mutateAs('manager', {
    type: 'UPDATE_PAIRINGS',
    pairings: [
      { menuItemId: 'item_margherita', recommendedMenuItemId: 'item_garlic_bread', weight: 77, source: 'manual' },
      // A duplicate pair must not create a second row.
      { menuItemId: 'item_margherita', recommendedMenuItemId: 'item_garlic_bread', weight: 55, source: 'category' },
      { menuItemId: 'item_penne', recommendedMenuItemId: 'item_brownie', weight: 5, source: 'cooccurrence' },
    ],
  });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.equal(response.data.pairings.length, 2);
  const pair = response.data.pairings.find((entry) => entry.menuItemId === 'item_margherita');
  assert.ok(pair.id.startsWith('pair'));
  assert.equal(pair.restaurantId, response.data.restaurant.id);
  assert.equal(pair.weight, 77);
  assert.equal(pair.source, 'manual');

  const current = await state();
  assert.equal(current.pairings.length, 2, 'pairings persist in the shared snapshot');
  assert.equal(current.pairings.filter((entry) => entry.menuItemId === 'item_margherita').length, 1);

  // Replacing with an empty list removes every pairing.
  const cleared = await mutateAs('manager', { type: 'UPDATE_PAIRINGS', pairings: [] });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.pairings.length, 0);
  await resetState();
});

test('pairing validation rejects unknown items, self-pairs, bad sources and bad weights', async () => {
  await resetState();
  const cases = [
    {
      label: 'unknown recommended item',
      pairings: [{ menuItemId: 'item_margherita', recommendedMenuItemId: 'item_does_not_exist', weight: 50, source: 'manual' }],
    },
    {
      label: 'unknown source item',
      pairings: [{ menuItemId: 'item_does_not_exist', recommendedMenuItemId: 'item_garlic_bread', weight: 50, source: 'manual' }],
    },
    {
      label: 'self pair',
      pairings: [{ menuItemId: 'item_margherita', recommendedMenuItemId: 'item_margherita', weight: 50, source: 'manual' }],
    },
    {
      label: 'unknown source',
      pairings: [{ menuItemId: 'item_margherita', recommendedMenuItemId: 'item_garlic_bread', weight: 50, source: 'affinity' }],
    },
    {
      label: 'zero weight',
      pairings: [{ menuItemId: 'item_margherita', recommendedMenuItemId: 'item_garlic_bread', weight: 0, source: 'manual' }],
    },
    {
      label: 'over-limit weight',
      pairings: [{ menuItemId: 'item_margherita', recommendedMenuItemId: 'item_garlic_bread', weight: 101, source: 'manual' }],
    },
  ];
  for (const entry of cases) {
    const response = await mutateAs('manager', { type: 'UPDATE_PAIRINGS', pairings: entry.pairings });
    assert.equal(response.status, 400, `${entry.label}: ${JSON.stringify(response.data)}`);
    assert.equal(response.data.error.code, 'VALIDATION_ERROR', entry.label);
  }
  const current = await state();
  assert.ok(current.pairings.length > 0, 'rejected writes must not clear the seeded pairings');
  await resetState();
});

test('guests and kitchen staff cannot edit recommendation pairings', async () => {
  await resetState();
  const asGuest = await mutate({
    type: 'UPDATE_PAIRINGS',
    role: 'customer',
    pairings: [],
  });
  assert.equal(asGuest.status, 401, 'an anonymous guest has no staff session');
  assert.equal(asGuest.data.error.code, 'UNAUTHENTICATED');
  const asKitchen = await mutate({ type: 'UPDATE_PAIRINGS', role: 'kitchen', pairings: [] });
  assert.equal(asKitchen.status, 403, 'kitchen is signed in but not an admin role');
  assert.equal(asKitchen.data.error.code, 'FORBIDDEN');
  assert.ok((await state()).pairings.length > 0);
  await resetState();
});

test('recommendation telemetry records known items and ignores unknown or stale ids', async () => {
  await resetState();
  const recorded = await mutate({
    type: 'RECORD_RECOMMENDATION_EVENTS',
    role: 'customer',
    event: 'impression',
    menuItemIds: ['item_margherita', 'item_missing', 'item_margherita'],
    contextMenuItemIds: ['item_penne', 'item_missing'],
  });
  assert.equal(recorded.status, 200, JSON.stringify(recorded.data));

  let current = await state();
  assert.equal(current.recommendationEvents.length, 1, 'one event per distinct known item');
  assert.equal(current.recommendationEvents[0].menuItemId, 'item_margherita');
  assert.equal(current.recommendationEvents[0].event, 'impression');
  assert.deepEqual(current.recommendationEvents[0].contextMenuItemIds, ['item_penne']);
  assert.equal(current.recommendationEvents[0].restaurantId, current.restaurant.id);

  const accepted = await mutate({
    type: 'RECORD_RECOMMENDATION_EVENTS',
    role: 'customer',
    event: 'accept',
    menuItemIds: ['item_garlic_bread'],
    contextMenuItemIds: ['item_margherita'],
  });
  assert.equal(accepted.status, 200);
  current = await state();
  assert.equal(current.recommendationEvents.length, 2);
  assert.equal(current.recommendationEvents[0].event, 'accept');

  const guestView = await guestState();
  assert.deepEqual(guestView.recommendationEvents, [], 'guest snapshots never expose telemetry history');

  const invalid = await mutate({
    type: 'RECORD_RECOMMENDATION_EVENTS',
    role: 'customer',
    event: 'click',
    menuItemIds: ['item_margherita'],
  });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR');
  await resetState();
});

// ---------------------------------------------------------------------------
// Phase 7 — payment simulator (TF_DEMO_AUTH=on + PAYMENT_SIMULATOR_SECRET),
// reconciliation, and refunds
// ---------------------------------------------------------------------------

async function restartServer(envOverrides) {
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await stopped;
  }
  serverLog = '';
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  server = spawn(process.execPath, [nextBin, 'dev', '-p', String(PORT)], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      DATA_ADAPTER: 'local',
      ...envOverrides,
    },
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });
  await waitForServer();
}

test('payment simulator fails closed when PAYMENT_SIMULATOR_SECRET is missing', async () => {
  await restartServer({ TF_DEMO_AUTH: 'on', PAYMENT_SIMULATOR_SECRET: '' });
  await resetState();
  await enableSimulator();
  const order = await placeTestOrder(12);
  const intent = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(intent.status, 503, JSON.stringify(intent.data));
  assert.equal(intent.data.error.code, 'PAYMENT_CONFIG');
  await resetState();
});

test('verified sandbox payment settles the session bill exactly once', async () => {
  await restartServer({ TF_DEMO_AUTH: 'on', PAYMENT_SIMULATOR_SECRET: SIMULATOR_SECRET });
  await resetState();
  await enableSimulator();
  const order = await placeTestOrder(7);
  const bill = await api('GET', await sessionBillUrl(order.sessionId));
  assert.equal(bill.status, 200, JSON.stringify(bill.data));
  const expectedAmount = bill.data.amountPaise + 1000;

  const created = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 1000 });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal(created.data.amountPaise, expectedAmount);

  const simulated = await api('POST', '/api/payments/simulate', {
    intentId: created.data.intentId,
    outcome: 'success',
  });
  assert.equal(simulated.status, 200, JSON.stringify(simulated.data));

  const current = await state();
  const updated = current.orders.find((entry) => entry.id === order.id);
  assert.equal(updated.paymentStatus, 'paid');
  const payment = current.payments.find((entry) => entry.intentId === created.data.intentId);
  assert.ok(payment, 'no verified payment was recorded');
  assert.equal(payment.amountPaise, expectedAmount);
  assert.equal(payment.status, 'succeeded');
  assert.equal(payment.method, 'gateway_sandbox');
  assert.ok(payment.receiptNumber);

  const duplicate = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(duplicate.status, 409);
  await resetState();
});

test('a failed sandbox payment never becomes Paid', async () => {
  await resetState();
  await enableSimulator();
  const snapshot = await state();
  const order = snapshot.orders.find((entry) => entry.id === 'order_103');
  const created = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const simulated = await api('POST', '/api/payments/simulate', {
    intentId: created.data.intentId,
    outcome: 'failure',
  });
  assert.equal(simulated.status, 200, JSON.stringify(simulated.data));
  const current = await state();
  const updated = current.orders.find((entry) => entry.id === order.id);
  assert.equal(updated.paymentStatus, 'failed');
  assert.equal(updated.status, 'preparing');
  const payment = current.payments.find((entry) => entry.orderId === order.id);
  assert.equal(payment.status, 'failed');
  await resetState();
});

test('sandbox payment intent is server-priced and only settles through a verified event', async () => {
  await resetState();
  await enableSimulator();
  const order = await placeTestOrder(12);
  const bill = await api('GET', await sessionBillUrl(order.sessionId));
  assert.equal(bill.status, 200, JSON.stringify(bill.data));
  assert.equal(bill.data.amountPaise, order.totalPaise);
  assert.equal(bill.data.latestIntent, null);

  const created = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 1000 });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal(created.data.simulator, true);
  assert.equal(created.data.intent.gateway, 'local_simulator');
  assert.equal(created.data.amountPaise, order.totalPaise + 1000);
  const intentId = created.data.intentId;

  let current = await state();
  const intent = current.paymentIntents.find((entry) => entry.id === intentId);
  assert.equal(intent.status, 'created');
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'pending');

  const direct = await mutate({
    type: 'APPLY_PAYMENT_EVENT', eventId: 'test-direct', intentId, status: 'succeeded', amountPaise: intent.amountPaise,
  });
  assert.equal(direct.status, 403);
  assert.equal(direct.data.error.code, 'FORBIDDEN_DEMO_ACTION');

  const webhookBody = JSON.stringify({
    event_id: 'test-webhook-invalid',
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_invalid', order_id: intent.gatewayOrderId, amount: intent.amountPaise, currency: 'INR', status: 'captured' } } },
  });
  const invalidSignature = await rawPost('/api/payments/webhook', webhookBody, { 'x-tableflow-signature': 'deadbeef' });
  assert.equal(invalidSignature.status, 401);
  assert.equal(invalidSignature.data.error.code, 'INVALID_SIGNATURE');

  const mismatchBody = JSON.stringify({
    event_id: 'test-webhook-mismatch',
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_mismatch', order_id: intent.gatewayOrderId, amount: intent.amountPaise + 1, currency: 'INR', status: 'captured' } } },
  });
  const mismatch = await rawPost('/api/payments/webhook', mismatchBody, { 'x-tableflow-signature': signSimulator(mismatchBody) });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.data.error.code, 'VALIDATION_ERROR');

  const success = await api('POST', '/api/payments/simulate', { intentId, outcome: 'success' });
  assert.equal(success.status, 200, JSON.stringify(success.data));
  assert.equal(success.data.status, 'succeeded');

  current = await state();
  const paidOrder = current.orders.find((entry) => entry.id === order.id);
  assert.equal(paidOrder.paymentStatus, 'paid');
  assert.equal(paidOrder.status, 'new', 'payment does not change order preparation status');
  const payment = current.payments.find((entry) => entry.intentId === intentId);
  assert.equal(payment.method, 'gateway_sandbox');
  assert.equal(payment.status, 'succeeded');
  assert.equal(payment.amountPaise, order.totalPaise + 1000);
  assert.ok(payment.receiptNumber);

  const duplicate = await api('POST', '/api/payments/simulate', { intentId, outcome: 'success' });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.data.alreadySettled, true);

  const again = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(again.status, 409);
  const settledBill = await api('GET', await sessionBillUrl(order.sessionId));
  assert.equal(settledBill.data.amountPaise, 0);
  assert.equal(settledBill.data.paidPaise, order.totalPaise + 1000);
  await resetState();
});

test('failed sandbox payment allows a retry and never marks the order paid', async () => {
  await resetState();
  await enableSimulator();
  const order = await placeTestOrder(13);
  const first = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const failed = await api('POST', '/api/payments/simulate', { intentId: first.data.intentId, outcome: 'failure' });
  assert.equal(failed.status, 200, JSON.stringify(failed.data));
  assert.equal(failed.data.status, 'failed');

  let current = await state();
  const failedOrder = current.orders.find((entry) => entry.id === order.id);
  assert.equal(failedOrder.paymentStatus, 'failed');
  assert.equal(failedOrder.status, 'new');
  assert.ok(current.payments.some((entry) => entry.intentId === first.data.intentId && entry.status === 'failed'));

  const retry = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(retry.status, 200, JSON.stringify(retry.data));
  assert.notEqual(retry.data.intentId, first.data.intentId);
  const succeeded = await api('POST', '/api/payments/simulate', { intentId: retry.data.intentId, outcome: 'success' });
  assert.equal(succeeded.status, 200, JSON.stringify(succeeded.data));

  current = await state();
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'paid');
  assert.equal(current.paymentIntents.filter((entry) => entry.sessionId === order.sessionId).length, 2);
  await resetState();
});

test('parallel guests share one session and only one payment intent can reserve the bill', async () => {
  await resetState();
  await enableSimulator();

  const placed = await Promise.all([placeTestOrder(15), placeTestOrder(15), placeTestOrder(15)]);
  const sessionId = placed[0].sessionId;
  assert.ok(placed.every((order) => order.sessionId === sessionId), 'same table must reuse one open session');
  assert.equal((await state()).sessions.filter((entry) => entry.tableId === placed[0].tableId && entry.status === 'open').length, 1);

  const attempts = await Promise.all(
    Array.from({ length: 4 }, () => api('POST', '/api/payments/intent', { sessionId, tipPaise: 0 })),
  );
  const wins = attempts.filter((entry) => entry.status === 200);
  const conflicts = attempts.filter((entry) => entry.status === 409);
  assert.equal(wins.length, 1, JSON.stringify(attempts.map((entry) => entry.status)));
  assert.equal(conflicts.length, 3);

  const intentId = wins[0].data.intentId;
  const intent = (await state()).paymentIntents.find((entry) => entry.id === intentId);
  assert.ok(intent);

  // Delivering the same signed event twice must not create a second payment.
  const webhookBody = JSON.stringify({
    event_id: 'duplicate-delivery-test',
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_duplicate_delivery',
          order_id: intent.gatewayOrderId,
          amount: intent.amountPaise,
          currency: 'INR',
          status: 'captured',
        },
      },
    },
  });
  const signature = signSimulator(webhookBody);
  const firstDelivery = await rawPost('/api/payments/webhook', webhookBody, { 'x-tableflow-signature': signature });
  assert.equal(firstDelivery.status, 200, JSON.stringify(firstDelivery.data));
  const secondDelivery = await rawPost('/api/payments/webhook', webhookBody, { 'x-tableflow-signature': signature });
  assert.equal(secondDelivery.status, 200, JSON.stringify(secondDelivery.data));

  const current = await state();
  assert.equal(current.payments.filter((entry) => entry.intentId === intentId && entry.status === 'succeeded').length, 1);
  assert.ok(
    current.orders.filter((order) => order.sessionId === sessionId).every((order) => order.paymentStatus === 'paid'),
  );
  await resetState();
});

test('checkout payload, dismissal, pending verification, and /api/payments/verify enforce server verification', async () => {
  await resetState();
  await enableSimulator();
  const order = await placeTestOrder(16);

  // 1. Checkout payload contains only public fields (no secrets) and server-calculated amount.
  const first = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 500 });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.checkout.orderId, first.data.intent.gatewayOrderId);
  assert.equal(first.data.checkout.amountPaise, order.totalPaise + 500);
  assert.equal(first.data.checkout.currency, 'INR');
  assert.ok(first.data.checkout.keyId);
  assert.equal('keySecret' in first.data.checkout, false);

  // Direct CANCEL_PAYMENT_INTENT on /api/mutations is forbidden.
  const directCancel = await mutate({ type: 'CANCEL_PAYMENT_INTENT', role: 'customer', intentId: first.data.intentId });
  assert.equal(directCancel.status, 403);
  assert.equal(directCancel.data.error.code, 'FORBIDDEN_DEMO_ACTION');

  // 2. Dismissing checkout releases the 'created' intent so the customer can retry with a new tip.
  const dismissed = await api('POST', '/api/payments/cancel', { intentId: first.data.intentId, reason: 'User closed modal' });
  assert.equal(dismissed.status, 200, JSON.stringify(dismissed.data));
  assert.equal(dismissed.data.intent.status, 'cancelled');
  let current = await state();
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'unpaid');

  // 3. Retry after dismissal with a different tip succeeds and enters pending verification.
  const second = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(second.status, 200, JSON.stringify(second.data));
  const pendingRes = await api('POST', '/api/payments/simulate', { intentId: second.data.intentId, outcome: 'pending' });
  assert.equal(pendingRes.status, 200, JSON.stringify(pendingRes.data));
  assert.equal(pendingRes.data.status, 'pending');

  // Pending intents cannot be dismissed or duplicated.
  const cancelPending = await api('POST', '/api/payments/cancel', { intentId: second.data.intentId });
  assert.equal(cancelPending.status, 409);
  const dupIntent = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(dupIntent.status, 409);

  // 4. /api/payments/verify rejects missing fields and invalid signatures.
  const missingVerify = await api('POST', '/api/payments/verify', { razorpay_order_id: second.data.checkout.orderId });
  assert.equal(missingVerify.status, 400);

  const badVerify = await api('POST', '/api/payments/verify', {
    razorpay_order_id: second.data.checkout.orderId,
    razorpay_payment_id: 'pay_bad_sig',
    razorpay_signature: 'deadbeef',
  });
  assert.equal(badVerify.status, 401);
  assert.equal(badVerify.data.error.code, 'INVALID_SIGNATURE');

  // 5. Valid checkout signature settles the pending intent and records a receipt.
  const paymentId = 'pay_sim_verified_01';
  const validSignature = signSimulator(`${second.data.checkout.orderId}|${paymentId}`);
  const goodVerify = await api('POST', '/api/payments/verify', {
    razorpay_order_id: second.data.checkout.orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: validSignature,
  });
  assert.equal(goodVerify.status, 200, JSON.stringify(goodVerify.data));
  assert.equal(goodVerify.data.intent.status, 'succeeded');

  // Repeating /api/payments/verify for the same paymentId is idempotent.
  const repeatVerify = await api('POST', '/api/payments/verify', {
    razorpay_order_id: second.data.checkout.orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: validSignature,
  });
  assert.equal(repeatVerify.status, 200);

  current = await state();
  assert.equal(current.orders.find((entry) => entry.id === order.id).paymentStatus, 'paid');
  assert.equal(current.payments.filter((entry) => entry.intentId === second.data.intentId && entry.status === 'succeeded').length, 1);
  await resetState();
});

async function settleTestOrder(tableNumber) {
  await enableSimulator();
  const order = await placeTestOrder(tableNumber);
  const created = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const simulated = await api('POST', '/api/payments/simulate', {
    intentId: created.data.intentId,
    outcome: 'success',
  });
  assert.equal(simulated.status, 200, JSON.stringify(simulated.data));
  return { order, intentId: created.data.intentId, amountPaise: created.data.amountPaise };
}

test('reconciliation report matches a settled sandbox intent and is staff-only', async () => {
  await resetState();
  const settled = await settleTestOrder(8);

  const manager = await login('manager');
  const report = await api('GET', '/api/admin/reconciliation', undefined, manager);
  assert.equal(report.status, 200, JSON.stringify(report.data));
  assert.ok(Array.isArray(report.data.rows));
  const row = report.data.rows.find((entry) => entry.intentId === settled.intentId);
  assert.ok(row, 'settled intent must appear in the report');
  assert.equal(row.state, 'settled');
  assert.equal(row.expectedPaise, settled.amountPaise);
  assert.equal(row.settledPaise, settled.amountPaise);
  assert.equal(row.refundedPaise, 0);
  assert.ok(report.data.totals.intents >= 1);
  assert.ok(report.data.totals.settledPaise >= settled.amountPaise);

  const kitchen = await login('kitchen');
  const denied = await api('GET', '/api/admin/reconciliation', undefined, kitchen);
  assert.equal(denied.status, 403);

  const anonymous = await api('GET', '/api/admin/reconciliation');
  assert.equal(anonymous.status, 401);
  await resetState();
});

test('refunds are bounded, ledger-authoritative and reflected in reconciliation', async () => {
  await resetState();
  const settled = await settleTestOrder(9);

  const manager = await login('manager');
  const partial = await api('POST', '/api/payments/refund', {
    intentId: settled.intentId,
    amountPaise: 100,
    reason: 'Partial goodwill refund',
  }, manager);
  assert.equal(partial.status, 200, JSON.stringify(partial.data));
  assert.equal(partial.data.gatewayRefund, 'not_attempted');
  assert.equal(partial.data.intent.refundedPaise, 100);
  assert.equal(partial.data.intent.status, 'succeeded', 'partial refund keeps the intent settled');
  assert.equal(partial.data.intent.refunds.length, 1);
  assert.equal(partial.data.intent.refunds[0].reason, 'Partial goodwill refund');

  let current = await state();
  let payment = current.payments.find((entry) => entry.intentId === settled.intentId);
  assert.equal(payment.refundedPaise, 100);
  assert.equal(payment.status, 'succeeded');

  let report = await api('GET', '/api/admin/reconciliation', undefined, manager);
  let row = report.data.rows.find((entry) => entry.intentId === settled.intentId);
  assert.equal(row.state, 'partially_refunded');
  assert.equal(row.refundedPaise, 100);

  const overRefund = await api('POST', '/api/payments/refund', {
    intentId: settled.intentId,
    amountPaise: settled.amountPaise,
  }, manager);
  assert.equal(overRefund.status, 400, 'cannot refund more than the remaining amount');
  assert.equal(overRefund.data.error.code, 'VALIDATION_ERROR');

  const remainder = settled.amountPaise - 100;
  const full = await api('POST', '/api/payments/refund', {
    intentId: settled.intentId,
    amountPaise: remainder,
  }, manager);
  assert.equal(full.status, 200, JSON.stringify(full.data));
  assert.equal(full.data.intent.status, 'refunded');
  assert.equal(full.data.intent.refundedPaise, settled.amountPaise);

  current = await state();
  payment = current.payments.find((entry) => entry.intentId === settled.intentId);
  assert.equal(payment.status, 'refunded');
  assert.equal(current.orders.find((entry) => entry.id === settled.order.id).paymentStatus, 'refunded');

  report = await api('GET', '/api/admin/reconciliation', undefined, manager);
  row = report.data.rows.find((entry) => entry.intentId === settled.intentId);
  assert.equal(row.state, 'refunded');

  const duplicate = await api('POST', '/api/payments/refund', {
    intentId: settled.intentId,
    amountPaise: 1,
  }, manager);
  assert.equal(duplicate.status, 400, 'a fully refunded intent cannot be refunded again');
  await resetState();
});

test('refund endpoint rejects unauthorized staff, unknown intents and unsettled intents', async () => {
  await resetState();
  await enableSimulator();
  const kitchen = await login('kitchen');
  const denied = await api('POST', '/api/payments/refund', { intentId: 'intent_missing', amountPaise: 100 }, kitchen);
  assert.equal(denied.status, 403);

  const manager = await login('manager');
  const unknown = await api('POST', '/api/payments/refund', { intentId: 'intent_missing', amountPaise: 100 }, manager);
  assert.equal(unknown.status, 404);

  const order = await placeTestOrder(10);
  const created = await api('POST', '/api/payments/intent', { sessionId: order.sessionId, tipPaise: 0 });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const unsettled = await api('POST', '/api/payments/refund', {
    intentId: created.data.intentId,
    amountPaise: 100,
  }, manager);
  assert.equal(unsettled.status, 409);
  assert.equal(unsettled.data.error.code, 'CONFLICT');
  await resetState();
});

test('post-sign-in redirects and public landing/demo route behavior', async () => {
  await resetState();

  const ownerIncomplete = await api('POST', '/api/auth/login', STAFF_LOGIN.owner);
  assert.equal(ownerIncomplete.status, 200);
  assert.equal(ownerIncomplete.data.redirectTo, '/setup');

  const managerIncomplete = await api('POST', '/api/auth/login', STAFF_LOGIN.manager);
  assert.equal(managerIncomplete.status, 200);
  assert.equal(managerIncomplete.data.redirectTo, '/setup');

  const kitchenIncomplete = await api('POST', '/api/auth/login', STAFF_LOGIN.kitchen);
  assert.equal(kitchenIncomplete.status, 200);
  assert.equal(kitchenIncomplete.data.redirectTo, '/kitchen');

  const kitchenBlockedAdminNext = await api('POST', '/api/auth/login', {
    ...STAFF_LOGIN.kitchen,
    next: '/admin',
  });
  assert.equal(kitchenBlockedAdminNext.status, 200);
  assert.equal(kitchenBlockedAdminNext.data.redirectTo, '/kitchen');

  const landingBefore = await fetch(`${BASE}/`);
  assert.equal(landingBefore.status, 200);
  const landingBeforeHtml = await landingBefore.text();
  assert.match(landingBeforeHtml, /Scan\. Order\. Come back\./);
  assert.match(landingBeforeHtml, /DineLoop, by Syntex Flow/);
  assert.doesNotMatch(landingBeforeHtml, /Reset demo data|Sandbox payments only|Supabase connected|Current role:/);

  const demoRoute = await fetch(`${BASE}/demo`);
  assert.equal(demoRoute.status, 404);

  const savedProfile = await mutate({
    type: 'UPDATE_RESTAURANT_PROFILE',
    role: 'owner',
    profile: {
      name: 'Kaveri Roasters',
      slug: 'kaveri-roasters',
      tagline: 'Filter coffee and warm sourdough.',
      logoText: 'KAV',
      address: '42 Church Street, Bengaluru',
      phone: '+91 80 4111 2244',
      email: 'hello@kaveri.example',
      gstin: '',
    },
  });
  assert.equal(savedProfile.status, 200);

  const ownerComplete = await api('POST', '/api/auth/login', STAFF_LOGIN.owner);
  assert.equal(ownerComplete.status, 200);
  assert.equal(ownerComplete.data.redirectTo, '/admin');

  const managerComplete = await api('POST', '/api/auth/login', STAFF_LOGIN.manager);
  assert.equal(managerComplete.status, 200);
  assert.equal(managerComplete.data.redirectTo, '/admin');

  const kitchenComplete = await api('POST', '/api/auth/login', STAFF_LOGIN.kitchen);
  assert.equal(kitchenComplete.status, 200);
  assert.equal(kitchenComplete.data.redirectTo, '/kitchen');

  const landingAfter = await fetch(`${BASE}/`);
  assert.equal(landingAfter.status, 200);
  const landingAfterHtml = await landingAfter.text();
  assert.match(landingAfterHtml, /Kaveri Roasters/);

  await resetState();
});

test('SupabaseAdapter uses the service role and persists its JSONB snapshot', async () => {
  const snapshotA = await state('manager');
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await stopped;
  }

  const rows = new Map();
  rows.set('rest_olive_kitchen', {
    restaurant_id: 'rest_olive_kitchen',
    data: snapshotA,
    version: snapshotA.version,
    updated_at: snapshotA.generatedAt,
  });
  const staffRows = [];
  const authSessions = new Map();
  const authUsers = new Map();
  const rateLimits = new Map();
  const serviceApiKeys = [];
  const authApiKeys = [];
  const tenantFilters = [];
  const serviceRoleKey = 'test-service-role-key';
  const authAnonKey = 'test-auth-anon-key';
  postgrestServer = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const restaurantId = (url.searchParams.get('restaurant_id') ?? '').replace(/^eq\./, '');
    if (restaurantId) tenantFilters.push(restaurantId);

    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      const send = (status, data) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(data));
      };

      const requestBody = body ? JSON.parse(body) : {};
      if (url.pathname === '/auth/v1/token') {
        authApiKeys.push(request.headers.apikey);
        const user = authUsers.get(requestBody.email);
        if (request.headers.apikey !== authAnonKey) return send(401, { message: 'anon key required' });
        if (!user || requestBody.password !== user.password) {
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
            email: requestBody.email,
            email_confirmed_at: now,
            app_metadata: { provider: 'email', providers: ['email'] },
            user_metadata: {},
            created_at: now,
            updated_at: now,
            is_anonymous: false,
          },
        });
      }

      serviceApiKeys.push(request.headers.apikey);
      if (request.headers.apikey !== serviceRoleKey) {
        return send(401, { message: 'service role required' });
      }

      if (url.pathname === '/rest/v1/rpc/consume_staff_login_attempt') {
        const count = rateLimits.get(requestBody.p_key_hash) ?? 0;
        if (count >= 10) return send(200, false);
        rateLimits.set(requestBody.p_key_hash, count + 1);
        return send(200, true);
      }

      if (url.pathname === '/rest/v1/staff') {
        const authUserId = (url.searchParams.get('auth_user_id') ?? '').replace(/^eq\./, '');
        const accountStatus = (url.searchParams.get('account_status') ?? '').replace(/^eq\./, '');
        const selected = (url.searchParams.get('select') ?? '').split(',').map((field) => field.trim());
        const matches = staffRows.filter(
          (staff) =>
            staff.auth_user_id === authUserId &&
            staff.restaurant_id === restaurantId &&
            staff.account_status === accountStatus,
        );
        return send(200, matches.map((staff) => Object.fromEntries(selected.map((field) => [field, staff[field]]))));
      }

      if (url.pathname === '/rest/v1/staff_auth_sessions') {
        const sessionId = (url.searchParams.get('session_id') ?? '').replace(/^eq\./, '');
        const session = authSessions.get(sessionId);
        if (request.method === 'POST') {
          authSessions.set(requestBody.session_id, requestBody);
          return send(201, []);
        }
        if (request.method === 'PATCH') {
          if (!session || session.restaurant_id !== restaurantId || session.revoked_at) return send(200, []);
          Object.assign(session, requestBody);
          return send(200, []);
        }
        if (request.method === 'GET') {
          if (
            !session ||
            session.restaurant_id !== restaurantId ||
            session.revoked_at ||
            new Date(session.expires_at).getTime() <= Date.now()
          ) {
            return send(200, []);
          }
          const selected = (url.searchParams.get('select') ?? '').split(',').map((field) => field.trim());
          return send(200, [Object.fromEntries(selected.map((field) => [field, session[field]]))]);
        }
      }

      if (url.pathname !== '/rest/v1/app_states') return send(404, { message: 'not found' });
      const row = rows.get(restaurantId);
      if (request.method === 'GET') {
        if (!row) return send(200, []);
        const selected = (url.searchParams.get('select') ?? '').split(',').map((field) => field.trim());
        return send(200, [Object.fromEntries(selected.map((field) => [field, row[field]]))]);
      }

      if (request.method === 'POST') {
        const inserted = requestBody;
        rows.set(inserted.restaurant_id, inserted);
        return send(201, []);
      }

      if (request.method === 'PATCH') {
        const expectedVersion = Number((url.searchParams.get('version') ?? '').replace(/^eq\./, ''));
        if (!row || row.version !== expectedVersion) return send(200, []);
        Object.assign(row, requestBody);
        return send(200, [{ version: row.version }]);
      }

      return send(405, { message: 'method not allowed' });
    });
  });
  await new Promise((resolve) => postgrestServer.listen(0, '127.0.0.1', resolve));
  const address = postgrestServer.address();
  assert.ok(address && typeof address === 'object');
  const tenantBId = 'restaurant-b';
  const snapshotB = structuredClone(snapshotA);
  const replaceRestaurantIds = (value) => {
    if (Array.isArray(value)) return value.map(replaceRestaurantIds);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        key === 'restaurantId' ? tenantBId : replaceRestaurantIds(child),
      ]),
    );
  };
  const tenantBSnapshot = replaceRestaurantIds(snapshotB);
  tenantBSnapshot.restaurant.id = tenantBId;
  tenantBSnapshot.adapter = 'supabase';
  for (const table of tenantBSnapshot.tables) table.qrToken = randomBytes(32).toString('base64url');
  const managerBId = '00000000-0000-4000-8000-000000000002';
  const kitchenBId = '00000000-0000-4000-8000-000000000003';
  const ownerAId = '00000000-0000-4000-8000-000000000001';
  authUsers.set('manager-b@example.test', { id: managerBId, password: 'manager-b-secret' });
  authUsers.set('kitchen-b@example.test', { id: kitchenBId, password: 'kitchen-b-secret' });
  authUsers.set('owner-a@example.test', { id: ownerAId, password: 'owner-a-secret' });
  staffRows.push(
    { auth_user_id: managerBId, name: 'Tenant B Manager', role: 'manager', restaurant_id: tenantBId, account_status: 'active' },
    { auth_user_id: kitchenBId, name: 'Tenant B Kitchen', role: 'kitchen', restaurant_id: tenantBId, account_status: 'active' },
    { auth_user_id: ownerAId, name: 'Tenant A Owner', role: 'owner', restaurant_id: 'rest_olive_kitchen', account_status: 'active' },
  );
  rows.set(tenantBId, {
    restaurant_id: tenantBId,
    data: tenantBSnapshot,
    version: tenantBSnapshot.version,
    updated_at: tenantBSnapshot.generatedAt,
  });
  const tenantBTable = tenantBSnapshot.tables.find((table) => table.tableNumber === 7);
  assert.ok(tenantBTable);

  serverLog = '';
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  server = spawn(process.execPath, [nextBin, 'dev', '-p', String(PORT)], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      TF_DEMO_AUTH: 'off',
      DATA_ADAPTER: 'supabase',
      // Pin the tenant the in-process fake PostgREST serves; a developer's
      // `.env.local` may point at the live café.
      SUPABASE_RESTAURANT_ID: 'rest_olive_kitchen',
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
      SUPABASE_AUTH_ANON_KEY: authAnonKey,
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
    },
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });

  await waitForServer();
  const tableA = snapshotA.tables.find((table) => table.tableNumber === 7);
  assert.ok(tableA);
  const snapshotResponse = await api(
    'GET',
    `/api/state?table=7&k=${encodeURIComponent(tableA.qrToken)}`,
  );
  const snapshot = snapshotResponse.data;
  assert.equal(snapshotResponse.status, 200);
  assert.equal(snapshot.adapter, 'supabase');
  assert.equal(snapshot.restaurant.id, 'rest_olive_kitchen');
  assert.deepEqual(snapshot.tables.map((table) => table.tableNumber), [7]);

  const updated = await api('POST', '/api/mutations', {
    type: 'PLACE_ORDER',
    tableNumber: 7,
    tableToken: tableA.qrToken,
    lines: [{ key: 'tenant-a-order', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  assert.equal(updated.data.adapter, 'supabase');
  const persisted = rows.get('rest_olive_kitchen');
  assert.ok(persisted);
  assert.equal(persisted.data.restaurant.id, 'rest_olive_kitchen');
  assert.ok(persisted.version > snapshot.version);
  assert.ok(serviceApiKeys.length > 0);
  assert.ok(
    serviceApiKeys.every((key) => key === serviceRoleKey),
    'server-side persistence must use only the service-role key',
  );
  assert.deepEqual(new Set(tenantFilters), new Set(['rest_olive_kitchen']));

  const crossTenantRead = await api(
    'GET',
    `/api/state?table=7&k=${encodeURIComponent(tenantBTable.qrToken)}`,
  );
  assert.equal(crossTenantRead.status, 200);
  assert.equal(crossTenantRead.data.tables.length, 0, 'restaurant A must not return restaurant B table data');

  const ownerALogin = await api('POST', '/api/auth/login', {
    username: 'owner-a@example.test',
    password: 'owner-a-secret',
  });
  assert.equal(ownerALogin.status, 200, JSON.stringify(ownerALogin.data));
  const ownerASetCookies =
    typeof ownerALogin.headers.getSetCookie === 'function'
      ? ownerALogin.headers.getSetCookie()
      : [ownerALogin.headers.get('set-cookie') ?? ''];
  const ownerACookie = ownerASetCookies.map((value) => value.split(';')[0]).filter(Boolean).join('; ');
  const ownerResetBlocked = await api('POST', '/api/mutations', { type: 'RESET' }, ownerACookie);
  assert.equal(ownerResetBlocked.status, 403, 'owner RESET must be rejected under DATA_ADAPTER=supabase');
  assert.equal(ownerResetBlocked.data?.error?.code, 'FORBIDDEN_DEMO_ACTION');

  const stopped = new Promise((resolve) => server.once('exit', resolve));
  server.kill();
  await stopped;
  serverLog = '';
  server = spawn(process.execPath, [nextBin, 'dev', '-p', String(PORT)], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      TF_DEMO_AUTH: 'off',
      DATA_ADAPTER: 'supabase',
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${address.port}`,
      SUPABASE_AUTH_ANON_KEY: authAnonKey,
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
      SUPABASE_RESTAURANT_ID: tenantBId,
    },
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });
  await waitForServer();
  const tenantBRead = await api(
    'GET',
    `/api/state?table=7&k=${encodeURIComponent(tenantBTable.qrToken)}`,
  );
  assert.equal(tenantBRead.status, 200, JSON.stringify(tenantBRead.data));
  assert.deepEqual(tenantBRead.data.tables.map((table) => table.tableNumber), [7]);
  const tenantAVersion = rows.get('rest_olive_kitchen').version;
  const tenantBOrder = await api('POST', '/api/mutations', {
    type: 'PLACE_ORDER',
    tableNumber: 7,
    tableToken: tenantBTable.qrToken,
    lines: [{ key: 'tenant-b-order', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }],
  });
  assert.equal(tenantBOrder.status, 200, JSON.stringify(tenantBOrder.data));
  assert.ok(rows.get(tenantBId).version > tenantBSnapshot.version);
  assert.equal(rows.get('rest_olive_kitchen').version, tenantAVersion, 'restaurant B writes must not modify A');

  const managerLogin = await api('POST', '/api/auth/login', {
    username: 'manager-b@example.test',
    password: 'manager-b-secret',
  });
  assert.equal(managerLogin.status, 200, JSON.stringify(managerLogin.data));
  assert.equal(managerLogin.data.session.role, 'manager');
  assert.equal(managerLogin.data.session.restaurantId, tenantBId);
  const managerSetCookies =
    typeof managerLogin.headers.getSetCookie === 'function'
      ? managerLogin.headers.getSetCookie()
      : [managerLogin.headers.get('set-cookie') ?? ''];
  const managerCookie = managerSetCookies.map((value) => value.split(';')[0]).filter(Boolean).join('; ');
  assert.match(managerSetCookies.join('; '), /HttpOnly/i);
  assert.match(managerSetCookies.join('; '), /SameSite=Lax/i);
  assert.match(managerCookie, /tf_session=/);

  const managerSession = await api('GET', '/api/auth/session', undefined, managerCookie);
  assert.equal(managerSession.data.authenticated, true);
  assert.equal(managerSession.data.authMode, 'supabase');
  assert.equal(managerSession.data.session.role, 'manager');
  assert.equal((await api('GET', '/api/tables/qr', undefined, managerCookie)).status, 200);
  assert.equal(
    (await api('POST', '/api/mutations', { type: 'RESET' }, managerCookie)).status,
    403,
    'manager RESET must be rejected under DATA_ADAPTER=supabase',
  );
  assert.equal(
    (await api('POST', '/api/mutations', { type: 'RESET' })).status,
    403,
    'guest RESET must be rejected under DATA_ADAPTER=supabase',
  );

  const crossTenantLogin = await api('POST', '/api/auth/login', {
    username: 'owner-a@example.test',
    password: 'owner-a-secret',
  });
  assert.equal(crossTenantLogin.status, 401, 'tenant A staff identity must not authenticate in tenant B');

  const kitchenLogin = await api('POST', '/api/auth/login', {
    username: 'kitchen-b@example.test',
    password: 'kitchen-b-secret',
  });
  assert.equal(kitchenLogin.status, 200, JSON.stringify(kitchenLogin.data));
  const kitchenSetCookies =
    typeof kitchenLogin.headers.getSetCookie === 'function'
      ? kitchenLogin.headers.getSetCookie()
      : [kitchenLogin.headers.get('set-cookie') ?? ''];
  const kitchenCookie = kitchenSetCookies[0].split(';')[0];
  assert.equal((await api('GET', '/api/tables/qr', undefined, kitchenCookie)).status, 403);
  assert.equal(
    (await api('POST', '/api/mutations', { type: 'RESET' }, kitchenCookie)).status,
    403,
    'kitchen RESET must be rejected under DATA_ADAPTER=supabase',
  );
  assert.equal(
    (await api('POST', '/api/payments/simulate', { intentId: 'missing', outcome: 'success' })).status,
    404,
    'payment simulator must return 404 under DATA_ADAPTER=supabase',
  );

  const logout = await api('POST', '/api/auth/logout', undefined, managerCookie);
  assert.equal(logout.status, 200);
  assert.equal((await api('GET', '/api/tables/qr', undefined, managerCookie)).status, 401);

  for (let attempt = 0; attempt < 9; attempt += 1) {
    const invalid = await api('POST', '/api/auth/login', {
      username: 'manager-b@example.test',
      password: 'wrong-password',
    });
    assert.equal(invalid.status, 401);
  }
  const rateLimited = await api('POST', '/api/auth/login', {
    username: 'manager-b@example.test',
    password: 'manager-b-secret',
  });
  assert.equal(rateLimited.status, 429);

  assert.ok(authApiKeys.length > 0);
  assert.ok(authApiKeys.every((key) => key === authAnonKey), 'password verification must use the configured Auth key');
  assert.ok(serviceApiKeys.every((key) => key === serviceRoleKey));
  assert.deepEqual(new Set(tenantFilters), new Set(['rest_olive_kitchen', tenantBId]));
});
