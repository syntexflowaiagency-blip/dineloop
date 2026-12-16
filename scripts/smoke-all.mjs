#!/usr/bin/env node
/**
 * Run the live smoke suite against every configured café Worker.
 *
 * Usage: node scripts/smoke-all.mjs [--cycles 20] [--slug one-cafe]
 *
 * For each café in cafes/*.jsonc this calls scripts/smoke.mjs once per cycle.
 * Any failure makes the process exit non-zero. Results are printed as a table;
 * secrets are never printed. No deployment is performed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadLocalEnv, parseArgs, table } from './lib/common.mjs';
import {
  CAFES_DIR,
  credentialsPath,
  parseCafeConfig,
  updateRegistryCafe,
} from './lib/cafe-config.mjs';

loadLocalEnv();

const args = parseArgs();
const root = process.cwd();
const cycles = Number(args.cycles ?? 20);
if (!Number.isInteger(cycles) || cycles < 1 || cycles > 100) {
  throw new Error('--cycles must be an integer between 1 and 100.');
}
const onlySlug = String(args.slug ?? '').trim();
const cafesDir = path.join(root, CAFES_DIR);
const smokeScript = path.join(root, 'scripts', 'smoke.mjs');

if (!fs.existsSync(cafesDir)) {
  console.log('No cafes/ directory yet. Run scripts/new-cafe.mjs first.');
  process.exit(1);
}

const configs = fs.readdirSync(cafesDir)
  .filter((file) => file.endsWith('.jsonc'))
  .filter((file) => !onlySlug || file === `${onlySlug}.jsonc`)
  .sort();

if (configs.length === 0) {
  console.log(onlySlug ? `No config found for café "${onlySlug}".` : 'No café configs found.');
  process.exit(1);
}

function runCycle(slug, baseUrl, credentials) {
  const result = spawnSync(
    process.execPath,
    [smokeScript, '--base-url', baseUrl, '--credentials', credentials],
    { cwd: root, encoding: 'utf8', timeout: 5 * 60 * 1000 },
  );
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const failure = result.error?.message
    ?? (result.status !== 0 ? (output.match(/SMOKE FAILED: (.+)/)?.[1] ?? `exit ${result.status}`) : '');
  return { ok: result.status === 0 && !result.error, failure: String(failure).slice(0, 200) };
}

const rows = [];
let anyFailure = false;

for (const file of configs) {
  const slug = file.replace(/\.jsonc$/, '');
  const config = parseCafeConfig(fs.readFileSync(path.join(cafesDir, file), 'utf8'));
  const baseUrl = String(config?.vars?.PUBLIC_APP_URL ?? '').replace(/\/$/, '');
  const restaurantId = String(config?.vars?.SUPABASE_RESTAURANT_ID ?? '');
  const credentials = credentialsPath(root, slug);

  if (!baseUrl || !restaurantId) {
    rows.push([slug, 'CONFIG', `0/${cycles}`, 'missing PUBLIC_APP_URL or SUPABASE_RESTAURANT_ID']);
    anyFailure = true;
    continue;
  }
  if (!fs.existsSync(credentials)) {
    rows.push([slug, 'CREDS', `0/${cycles}`, `missing ${path.relative(root, credentials)}`]);
    anyFailure = true;
    continue;
  }

  let passed = 0;
  let firstFailure = '';
  for (let cycle = 1; cycle <= cycles; cycle += 1) {
    const result = runCycle(slug, baseUrl, credentials);
    if (result.ok) passed += 1;
    else if (!firstFailure) firstFailure = `cycle ${cycle}: ${result.failure}`;
  }
  const ok = passed === cycles;
  if (!ok) anyFailure = true;
  const health = {
    ok,
    status: ok ? 'smoke' : 'smoke-failed',
    cycles: { passed, total: cycles },
    at: new Date().toISOString(),
  };
  updateRegistryCafe(root, slug, { lastHealth: health });
  rows.push([slug, restaurantId, `${passed}/${cycles}`, ok ? 'PASS' : firstFailure]);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${slug}  ${passed}/${cycles} cycles`);
  if (!ok && firstFailure) console.log(`      ${firstFailure}`);
}

console.log('');
console.log(table(['café', 'restaurant id', 'cycles', 'result'], rows));
console.log(`\nSMOKE-ALL ${anyFailure ? 'FAILED' : 'PASSED'} - ${configs.length} café(s), ${cycles} cycles each.`);
if (anyFailure) process.exitCode = 1;
