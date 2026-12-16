import fs from 'node:fs';
import path from 'node:path';

/**
 * Local-first helpers for per-café Worker configuration.
 *
 * No secret is ever returned by read functions or printed by scripts. The
 * registry and Worker configs contain only non-secret identifiers and URLs.
 */

export const CAFES_DIR = 'cafes';
export const REGISTRY_FILE = path.join(CAFES_DIR, 'registry.json');
export const CAFE_TYPES = ['restaurant', 'cafe', 'bakery'];

export function normalizeDomain(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  const host = raw.replace(/^https?:\/\//, '').replace(/^[^/]*\//, '').replace(/\/.*$/, '');
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(host)) {
    throw new Error('Domain must be a hostname such as cafe.example.com (no protocol or path).');
  }
  return host;
}

/** Parse our generated JSONC: strip full-line // comments, then JSON.parse. */
export function parseCafeConfig(text) {
  const cleaned = String(text)
    .split(/\r?\n/)
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
  return JSON.parse(cleaned);
}

export function readCafeConfig(root, slug) {
  const target = path.join(root, CAFES_DIR, `${slug}.jsonc`);
  if (!fs.existsSync(target)) return null;
  return { path: target, ...parseCafeConfig(fs.readFileSync(target, 'utf8')) };
}

export function readRegistry(root = process.cwd()) {
  const target = path.join(root, REGISTRY_FILE);
  if (!fs.existsSync(target)) return { version: 1, cafes: [] };
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
  return { version: 1, cafes: Array.isArray(parsed.cafes) ? parsed.cafes : [] };
}

export function writeRegistry(root, registry) {
  const target = path.join(root, REGISTRY_FILE);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify({ version: 1, cafes: registry.cafes }, null, 2)}\n`, 'utf8');
}

export function upsertRegistryCafe(root, entry) {
  const registry = readRegistry(root);
  const index = registry.cafes.findIndex((cafe) => cafe.slug === entry.slug);
  const previous = index >= 0 ? registry.cafes[index] : null;
  const merged = {
    ...(previous ?? {}),
    ...entry,
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (index >= 0) registry.cafes[index] = merged;
  else registry.cafes.push(merged);
  registry.cafes.sort((a, b) => a.slug.localeCompare(b.slug));
  writeRegistry(root, registry);
  return merged;
}

export function updateRegistryCafe(root, slug, patch) {
  const registry = readRegistry(root);
  const index = registry.cafes.findIndex((cafe) => cafe.slug === slug);
  if (index < 0) return null;
  registry.cafes[index] = {
    ...registry.cafes[index],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  writeRegistry(root, registry);
  return registry.cafes[index];
}

/** Credentials are private and mode 600. This parser never returns them to callers by default. */
export function readCredentials(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const text = fs.readFileSync(filePath, 'utf8');
  const accounts = {};
  let sessionSecret = '';
  const generatedAt = /^# Generated:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? '';
  for (const line of text.split(/\r?\n/)) {
    const secret = /^session_secret\s+(\S+)\s*$/.exec(line.trim());
    if (secret) {
      sessionSecret = secret[1];
      continue;
    }
    const match = /^(owner|manager|kitchen)\s+(\S+)\s+(.+)$/.exec(line.trim());
    if (match) accounts[match[1]] = { email: match[2], password: match[3] };
  }
  return { accounts, sessionSecret, generatedAt };
}

export function writeCredentials(filePath, { slug, restaurantId, accounts, sessionSecret, generatedAt }) {
  const lines = [
    '# DineLoop café credentials - PRIVATE. Gitignored (.local/), mode 600.',
    `# Generated: ${generatedAt ?? new Date().toISOString()}`,
    `# Café: ${slug} (${restaurantId})`,
    '# Give these to the café owner over a secure channel. Require password change at first login.',
    '',
  ];
  for (const role of ['owner', 'manager', 'kitchen']) {
    const account = accounts[role];
    if (!account) continue;
    lines.push(`${role.padEnd(8)} ${account.email}  ${account.password}`);
  }
  lines.push('', `session_secret ${sessionSecret}`, '');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, lines.join('\n'), { mode: 0o600, encoding: 'utf8' });
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Windows ignores POSIX mode; .local/ is gitignored.
  }
}

export function cafeConfigPath(root, slug) {
  return path.join(root, CAFES_DIR, `${slug}.jsonc`);
}

export function credentialsPath(root, slug) {
  return path.join(root, '.local', `${slug}-credentials.txt`);
}
