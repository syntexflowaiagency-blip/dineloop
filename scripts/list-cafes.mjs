#!/usr/bin/env node
/**
 * List provisioned cafés. Never prints secrets or credential file contents.
 * Health checks are opt-in so a plain run stays local.
 *
 * Usage: node scripts/list-cafes.mjs [--check-health]
 */
import { loadLocalEnv, parseArgs, table } from './lib/common.mjs';
import { readRegistry, updateRegistryCafe } from './lib/cafe-config.mjs';

loadLocalEnv();

const args = parseArgs();
const root = process.cwd();
const registry = readRegistry(root);

function formatHealth(entry) {
  if (!entry.lastHealth) return 'not checked';
  const { status, ok, at } = entry.lastHealth;
  return `${ok ? 'ok' : 'fail'} ${status ?? ''}${at ? ` @ ${at}` : ''}`.trim();
}

async function checkHealth(entry) {
  const url = `https://${entry.domain}/api/health`;
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    let body = null;
    try { body = await response.json(); } catch { /* non-JSON health response */ }
    // /api/health deliberately omits tenant data; it proves the Worker is alive
    // and its configured tenant snapshot is readable. Domain -> tenant mapping
    // is verified by cafes/<slug>.jsonc, not by this endpoint.
    const ok = response.ok && body?.ok === true && body?.adapter === 'supabase';
    return {
      ok,
      status: response.status,
      latencyMs: Date.now() - started,
      at: new Date().toISOString(),
    };
  } catch (error) {
    return { ok: false, status: 0, error: String(error.message ?? error).slice(0, 120), at: new Date().toISOString() };
  }
}

async function main() {
  if (registry.cafes.length === 0) {
    console.log('No cafés registered yet. Run scripts/new-cafe.mjs first.');
    return;
  }

  if (args.checkHealth) {
    for (const entry of registry.cafes) {
      const health = await checkHealth(entry);
      updateRegistryCafe(root, entry.slug, { lastHealth: health });
      entry.lastHealth = health;
    }
  }

  const rows = registry.cafes.map((entry) => [
    entry.slug,
    entry.domain,
    entry.restaurantId,
    entry.worker,
    entry.secretPushed ? 'yes' : 'no',
    formatHealth(entry),
  ]);
  console.log(table(['slug', 'domain', 'restaurant id', 'worker', 'secret', 'health'], rows));
}

main().catch((error) => {
  console.error(`list-cafes failed: ${error.message}`);
  process.exitCode = 1;
});
