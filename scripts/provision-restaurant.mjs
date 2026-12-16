#!/usr/bin/env node
/**
 * Idempotent production provisioning for one restaurant tenant.
 *
 * Creates/updates the `restaurants` row, the neutral `app_states` snapshot with
 * per-table QR tokens, the three staff rows and their Supabase Auth users.
 *
 * Secrets are never printed. Generated passwords are written only to
 * `.local/staff-credentials.txt` (gitignored, owner-only).
 *
 * Usage:
 *   node scripts/provision-restaurant.mjs --name "Quill Dining" --slug quill-dining \
 *     --tables 15 --owner-email owner@example.com [--dry-run] [--rotate-passwords]
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  loadLocalEnv,
  rest,
  authAdmin,
  requireEnv,
  fail,
  randomPassword,
  parseArgs,
  table,
} from './lib/common.mjs';
import { buildSnapshot, buildRestaurantRow, buildStaffRecords, slugToRestaurantId } from './lib/snapshot.mjs';

loadLocalEnv();

const args = parseArgs();
const dryRun = Boolean(args.dryRun);

const name = String(args.name ?? process.env.CAFE_NAME ?? 'Quill Dining').trim();
const slug = String(args.slug ?? process.env.CAFE_SLUG ?? 'quill-dining').trim().toLowerCase();
const tableCount = Number(args.tables ?? process.env.TABLES ?? 15);
const ownerEmail = String(args.ownerEmail ?? process.env.OWNER_EMAIL ?? '').trim().toLowerCase();

if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
  throw new Error('Slug must use lowercase letters, numbers and single hyphens (max 60 chars).');
}
if (!Number.isInteger(tableCount) || tableCount < 1 || tableCount > 200) {
  throw new Error('Table count must be an integer between 1 and 200.');
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
  throw new Error('Provide a valid owner email with --owner-email or OWNER_EMAIL.');
}

const restaurantId = slugToRestaurantId(slug);
const [localPart, domain] = ownerEmail.split('@');
const managerEmail = String(args.managerEmail ?? `${localPart}+manager@${domain}`).toLowerCase();
const kitchenEmail = String(args.kitchenEmail ?? `${localPart}+kitchen@${domain}`).toLowerCase();
const rotatePasswords = Boolean(args.rotatePasswords);

const ownerPasswordFromEnv = process.env.TF_OWNER_PASSWORD?.trim() ?? '';
const ownerPassword = ownerPasswordFromEnv || randomPassword(30);
const managerPassword = randomPassword(30);
const kitchenPassword = randomPassword(30);

const staff = buildStaffRecords(name);
const credentialsPath = path.join(process.cwd(), '.local', 'staff-credentials.txt');

async function listAuthUsers() {
  const users = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await authAdmin(`users?page=${page}&per_page=200`);
    if (!result.ok) fail(`list auth users (page ${page})`, result);
    const batch = result.json?.users ?? [];
    users.push(...batch);
    if (batch.length < 200) break;
  }
  return users;
}

async function ensureAuthUser({ email, password, displayName, role }) {
  const users = await listAuthUsers();
  const existing = users.find((entry) => String(entry.email ?? '').toLowerCase() === email);
  if (existing) {
    if (rotatePasswords) {
      const updated = await authAdmin(`users/${existing.id}`, { method: 'PUT', body: { password } });
      if (!updated.ok) fail(`rotate password for ${email}`, updated);
      return { id: existing.id, created: false, passwordKnown: true, rotated: true };
    }
    return { id: existing.id, created: false, passwordKnown: false, rotated: false };
  }
  if (dryRun) {
    return { id: `<new:${email}>`, created: true, passwordKnown: true, rotated: false, dryRun: true };
  }
  const created = await authAdmin('users', {
    method: 'POST',
    body: {
      email,
      password,
      email_confirm: true,
      user_metadata: { name: displayName, role },
    },
  });
  if (created.ok) {
    return { id: created.json.id, created: true, passwordKnown: true, rotated: false };
  }
  const message = `${created.json?.msg ?? ''} ${created.json?.message ?? ''}`;
  if (created.status === 422 || /already/i.test(message)) {
    const retry = await listAuthUsers();
    const found = retry.find((entry) => String(entry.email ?? '').toLowerCase() === email);
    if (found) return { id: found.id, created: false, passwordKnown: false, rotated: false };
  }
  fail(`create auth user ${email}`, created);
  return null;
}

function setEnvLocal(key, value) {
  const target = path.join(process.cwd(), '.env.local');
  const lines = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').split(/\r?\n/) : [];
  let replaced = false;
  const updated = lines.map((line) => {
    if (new RegExp(`^#?\\s*${key}=`).test(line)) {
      replaced = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!replaced) updated.push(`${key}=${value}`);
  fs.writeFileSync(target, `${updated.filter((line, index) => line !== '' || index < updated.length - 1).join('\n').replace(/\n+$/, '')}\n`, 'utf8');
}

async function main() {
  requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  requireEnv('SUPABASE_SERVICE_ROLE_KEY');

  const existingTenant = await rest(
    `restaurants?select=id,slug,name&or=(id.eq.${encodeURIComponent(restaurantId)},slug.eq.${encodeURIComponent(slug)})`,
  );
  if (!existingTenant.ok) fail('read existing restaurant', existingTenant);
  const tenantExists = (existingTenant.json ?? []).length > 0;

  const existingState = await rest(
    `app_states?select=version&restaurant_id=eq.${encodeURIComponent(restaurantId)}`,
  );
  if (!existingState.ok) fail('read existing app_states', existingState);
  const stateExists = (existingState.json ?? []).length > 0;

  if (dryRun) {
    console.log('DRY RUN — no writes will be made.');
    console.log(table(['item', 'value'], [
      ['restaurant id', restaurantId],
      ['slug', slug],
      ['name', name],
      ['tables', tableCount],
      ['restaurants row exists', tenantExists ? 'yes' : 'no'],
      ['app_states row exists', stateExists ? 'yes' : 'no'],
      ['owner email', ownerEmail],
      ['manager email', managerEmail],
      ['kitchen email', kitchenEmail],
      ['owner password', ownerPasswordFromEnv ? 'TF_OWNER_PASSWORD (env)' : 'generated'],
      ['credentials file', path.relative(process.cwd(), credentialsPath)],
    ]));
    const users = await listAuthUsers();
    const emails = [ownerEmail, managerEmail, kitchenEmail];
    console.log('\nAuth users:');
    for (const email of emails) {
      const found = users.find((entry) => String(entry.email ?? '').toLowerCase() === email);
      console.log(`- ${email}: ${found ? 'exists' : 'would be created'}`);
    }
    return;
  }

  const snapshot = buildSnapshot({
    restaurantId,
    slug,
    name,
    tableCount,
    menu: { categories: [], items: [], groups: [] },
    tagline: 'Freshly brewed, served with care.',
    email: ownerEmail,
    staff,
  });
  const restaurantRow = buildRestaurantRow(snapshot);

  const upsertRestaurant = await rest('restaurants?on_conflict=id', {
    method: 'POST',
    body: [restaurantRow],
    prefer: 'resolution=merge-duplicates,return=representation',
  });
  if (!upsertRestaurant.ok) fail('upsert restaurant', upsertRestaurant);

  if (stateExists) {
    console.log(`app_states already provisioned for ${restaurantId}; leaving the live snapshot untouched.`);
  } else {
    const inserted = await rest('app_states', {
      method: 'POST',
      body: [{ restaurant_id: restaurantId, data: snapshot, version: snapshot.version, updated_at: snapshot.generatedAt }],
      prefer: 'return=representation',
    });
    if (!inserted.ok) fail('insert app_states snapshot', inserted);
    console.log(`Created app_states snapshot for ${restaurantId} with ${tableCount} tables.`);
  }

  const accounts = [];
  const plan = [
    { email: ownerEmail, password: ownerPassword, role: 'owner', displayName: `${name} Owner` },
    { email: managerEmail, password: managerPassword, role: 'manager', displayName: `${name} Manager` },
    { email: kitchenEmail, password: kitchenPassword, role: 'kitchen', displayName: `${name} Kitchen` },
  ];

  for (const account of plan) {
    const result = await ensureAuthUser(account);
    accounts.push({ ...account, ...result });
  }

  const staffRows = staff.map((member) => {
    const email = member.role === 'owner' ? ownerEmail : member.role === 'manager' ? managerEmail : kitchenEmail;
    const account = accounts.find((entry) => entry.email === email);
    return {
      id: member.id,
      restaurant_id: restaurantId,
      name: member.name,
      role: member.role,
      account_status: 'active',
      auth_user_id: account?.id ?? null,
    };
  });
  const upsertStaff = await rest('staff?on_conflict=id', {
    method: 'POST',
    body: staffRows,
    prefer: 'resolution=merge-duplicates,return=representation',
  });
  if (!upsertStaff.ok) fail('upsert staff rows', upsertStaff);

  const lines = [
    '# DineLoop staff credentials — private. This file is gitignored (mode 600).',
    `# Generated: ${new Date().toISOString()}`,
    `# Restaurant: ${restaurantId} (${slug})`,
    '# Sign in with the staff email + password below at /staff (Supabase Auth).',
    '',
  ];
  const render = (role, email, password, known) => `${role.padEnd(8)} ${email}  ${known ? password : '(unchanged — use the existing password)'}`;
  const ownerAccount = accounts.find((a) => a.email === ownerEmail);
  lines.push(render('owner', ownerEmail, ownerPassword, ownerAccount?.passwordKnown ?? false));
  lines.push(render('manager', managerEmail, managerPassword, accounts.find((a) => a.email === managerEmail)?.passwordKnown ?? false));
  lines.push(render('kitchen', kitchenEmail, kitchenPassword, accounts.find((a) => a.email === kitchenEmail)?.passwordKnown ?? false));
  lines.push('');
  fs.mkdirSync(path.dirname(credentialsPath), { recursive: true });
  fs.writeFileSync(credentialsPath, lines.join('\n'), { mode: 0o600, encoding: 'utf8' });
  try {
    fs.chmodSync(credentialsPath, 0o600);
  } catch {
    // Windows may ignore POSIX mode; the file is still gitignored.
  }

  setEnvLocal('SUPABASE_RESTAURANT_ID', restaurantId);

  console.log(table(['item', 'value'], [
    ['restaurant id', restaurantId],
    ['slug', slug],
    ['tables', tableCount],
    ['owner auth user', accounts.find((a) => a.email === ownerEmail)?.created ? 'created' : 'existing'],
    ['manager auth user', accounts.find((a) => a.email === managerEmail)?.created ? 'created' : 'existing'],
    ['kitchen auth user', accounts.find((a) => a.email === kitchenEmail)?.created ? 'created' : 'existing'],
    ['rotation', rotatePasswords ? 'yes' : 'no (existing passwords preserved)'],
    ['credentials file', path.relative(process.cwd(), credentialsPath)],
    ['env update', `SUPABASE_RESTAURANT_ID=${restaurantId}`],
  ]));
  console.log('\nProvisioning complete. Next: node scripts/import-menu.mjs');
}

main().catch((error) => {
  console.error(`provision-restaurant failed: ${error.message}`);
  process.exitCode = 1;
});
