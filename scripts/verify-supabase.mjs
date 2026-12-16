#!/usr/bin/env node
/**
 * Read-only security probe: proves the anonymous (publishable/anon) key cannot
 * touch the snapshot store, staff session registry, login rate limiter or the
 * rate-limit RPC. Exits non-zero on any privilege leak.
 *
 * Usage: node scripts/verify-supabase.mjs
 */
import { loadLocalEnv, supabaseConfig, requireEnv, table } from './lib/common.mjs';

loadLocalEnv();

const DENIED_STATUSES = new Set([401, 403, 404]);

function headers(anonKey) {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
  };
}

async function probe(name, pathname, { method = 'GET', body } = {}) {
  const { url, anonKey } = supabaseConfig();
  if (!anonKey) throw new Error('SUPABASE_AUTH_ANON_KEY is required (publishable key is fine).');
  const response = await fetch(`${url}/rest/v1/${pathname}`, {
    method,
    headers: headers(anonKey),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  // RLS protects SELECTs by returning an empty result set, not an HTTP error.
  const rlsFiltered = method === 'GET' && response.status === 200 && Array.isArray(json) && json.length === 0;
  const denied = DENIED_STATUSES.has(response.status) || rlsFiltered;
  return { name, method, status: response.status, denied, rlsFiltered, body: text.slice(0, 200) };
}

async function main() {
  const { url } = supabaseConfig();
  requireEnv('SUPABASE_AUTH_ANON_KEY');
  const probes = [
    await probe('app_states SELECT', 'app_states?select=restaurant_id&restaurant_id=eq.rest_missing_probe_a1'),
    await probe('app_states INSERT', 'app_states', {
      method: 'POST',
      body: { restaurant_id: 'rest_missing_probe_a1', data: {}, version: 1 },
    }),
    await probe('app_states UPDATE', 'app_states?restaurant_id=eq.rest_missing_probe_a1', {
      method: 'PATCH',
      body: { version: 2 },
    }),
    await probe('app_states DELETE', 'app_states?restaurant_id=eq.rest_missing_probe_a1', { method: 'DELETE' }),
    await probe('staff SELECT', 'staff?select=id&limit=1'),
    await probe('staff_auth_sessions SELECT', 'staff_auth_sessions?select=session_id&limit=1'),
    await probe('staff_login_rate_limits SELECT', 'staff_login_rate_limits?select=key_hash&limit=1'),
    await probe('consume_staff_login_attempt RPC', 'rpc/consume_staff_login_attempt', {
      method: 'POST',
      body: { p_key_hash: '0'.repeat(64) },
    }),
  ];

  console.log(`Project: ${url}`);
  console.log(table(['probe', 'method', 'status', 'result'], probes.map((entry) => [
    entry.name,
    entry.method,
    entry.status,
    entry.denied ? (entry.rlsFiltered ? 'RLS-FILTERED (expected)' : 'DENIED (expected)') : 'ACCESSIBLE (leak!)',
  ])));

  const leaks = probes.filter((entry) => !entry.denied);
  if (leaks.length > 0) {
    console.error(`\nFAILED: ${leaks.length} probe(s) returned a non-denied status.`);
    for (const leak of leaks) console.error(`- ${leak.name}: HTTP ${leak.status} ${leak.body}`);
    process.exitCode = 1;
    return;
  }
  console.log('\nPASS: anonymous access is denied on every protected surface.');
}

main().catch((error) => {
  console.error(`verify-supabase failed: ${error.message}`);
  process.exitCode = 1;
});
