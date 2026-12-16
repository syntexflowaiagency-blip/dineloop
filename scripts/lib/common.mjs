import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Shared helpers for the operational scripts (no secrets are ever printed).
 *
 * The scripts read configuration from `.env.local` for local operator runs and
 * from the process environment in CI. Explicit environment variables always win
 * over the file so a throwaway tenant can be injected without editing it.
 */

export function loadLocalEnv(root = process.cwd()) {
  for (const file of ['.env.local', '.env']) {
    const target = path.join(root, file);
    if (!fs.existsSync(target)) continue;
    const content = fs.readFileSync(target, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (key in process.env) continue;
      let value = rawValue.trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}

export function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. Set it in .env.local (gitignored).`);
  }
  return value;
}

export function supabaseConfig() {
  return {
    url: requireEnv('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, ''),
    serviceKey: requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    anonKey: process.env.SUPABASE_AUTH_ANON_KEY?.trim() || '',
  };
}

function serviceHeaders(extra = {}) {
  const { serviceKey } = supabaseConfig();
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  };
}

/** PostgREST call with the server-only service role. */
export async function rest(pathname, { method = 'GET', body, prefer, headers = {} } = {}) {
  const { url } = supabaseConfig();
  const response = await fetch(`${url}/rest/v1/${pathname}`, {
    method,
    headers: serviceHeaders({
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
      ...headers,
    }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: response.ok, status: response.status, json, text };
}

/** Supabase Auth admin API call with the server-only service role. */
export async function authAdmin(pathname, { method = 'GET', body } = {}) {
  const { url } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/admin/${pathname.replace(/^\//, '')}`, {
    method,
    headers: serviceHeaders({ 'Content-Type': 'application/json' }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: response.ok, status: response.status, json, text };
}

export function fail(scope, result) {
  const detail = result?.json ?? result?.text ?? '';
  const message = typeof detail === 'string' ? detail.slice(0, 600) : JSON.stringify(detail).slice(0, 600);
  throw new Error(`${scope} failed (HTTP ${result?.status}): ${message}`);
}

export function createId(prefix) {
  return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
}

/** 32 random bytes as base64url: exactly the 43-char shape the QR validator expects. */
export function createQrToken() {
  return crypto.randomBytes(32).toString('base64url');
}

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export function randomPassword(length = 28) {
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += PASSWORD_ALPHABET[crypto.randomInt(0, PASSWORD_ALPHABET.length)];
  }
  // Guarantee at least one digit and mixed case without biasing the rest.
  return `${value.slice(0, length - 3)}${String(crypto.randomInt(10, 99))}${value.slice(-1).toUpperCase()}`;
}

export function parseArgs(argv = process.argv.slice(2)) {
  const args = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const [rawKey, inlineValue] = token.slice(2).split('=', 2);
    const key = rawKey.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    if (inlineValue !== undefined) {
      args[key] = inlineValue;
    } else if (argv[index + 1] && !argv[index + 1].startsWith('--')) {
      args[key] = argv[index + 1];
      index += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

export function compact(value) {
  return JSON.stringify(value);
}

export function table(headers, rows) {
  const widths = headers.map((header, index) =>
    Math.max(String(header).length, ...rows.map((row) => String(row[index] ?? '').length)),
  );
  const line = (cells) => cells.map((cell, index) => String(cell ?? '').padEnd(widths[index])).join('  ');
  return [line(headers), widths.map((width) => '-'.repeat(width)).join('  '), ...rows.map(line)].join('\n');
}

export function holdSecureFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, { mode: 0o600, encoding: 'utf8' });
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Best effort on platforms without POSIX permissions.
  }
}
