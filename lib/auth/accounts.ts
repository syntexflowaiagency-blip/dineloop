import { promises as fs } from 'node:fs';
import path from 'node:path';
import { DEMO_RESTAURANT_ID } from '@/lib/domain/seed';
import type { StaffRole } from '@/lib/domain/types';
import { hashPassword, verifyPassword } from './password';

/**
 * Server-only staff credential store.
 *
 * This is the local, credential-free implementation used while no Supabase
 * project is configured. It keeps salted scrypt hashes on the server and is the
 * single source of truth for a staff member's role and restaurant identity.
 * Swapping in Supabase Auth (or any hosted identity provider) means replacing
 * `authenticate()` / `findAccountById()` with provider calls; nothing else in
 * the authorization layer needs to change.
 *
 * The file is intentionally outside every public asset path and is gitignored.
 */
export interface StaffAccount {
  id: string;
  username: string;
  name: string;
  role: StaffRole;
  restaurantId: string;
  accountStatus: 'active' | 'disabled';
  passwordHash: string;
  createdAt: string;
}

const ACCOUNTS_PATH = path.join(process.cwd(), 'data', 'staff-accounts.json');

const DEFAULT_PASSWORDS: Record<StaffRole, string> = {
  owner: process.env.TF_SEED_OWNER_PASSWORD || 'demo-owner-pass',
  manager: process.env.TF_SEED_MANAGER_PASSWORD || 'demo-manager-pass',
  waiter: process.env.TF_SEED_MANAGER_PASSWORD || 'demo-manager-pass',
  kitchen: process.env.TF_SEED_KITCHEN_PASSWORD || 'demo-kitchen-pass',
};

function seedAccounts(): StaffAccount[] {
  const now = new Date().toISOString();
  const definitions: Array<{ role: StaffRole; username: string; name: string }> = [
    { role: 'owner', username: 'owner', name: 'Demo Owner' },
    { role: 'manager', username: 'manager', name: 'Demo Manager' },
    { role: 'kitchen', username: 'kitchen', name: 'Demo Kitchen' },
  ];
  return definitions.map((definition) => ({
    id: `staff_account_${definition.role}`,
    username: definition.username,
    name: definition.name,
    role: definition.role,
    restaurantId: DEMO_RESTAURANT_ID,
    accountStatus: 'active',
    passwordHash: hashPassword(DEFAULT_PASSWORDS[definition.role]),
    createdAt: now,
  }));
}

let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => undefined);
  return run;
}

async function readAll(): Promise<StaffAccount[]> {
  try {
    const raw = await fs.readFile(ACCOUNTS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StaffAccount[];
    if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('Empty staff store');
    return parsed;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      console.warn('[tableflow] staff account store unreadable; reseeding.', error);
    }
    const seeded = seedAccounts();
    await fs.mkdir(path.dirname(ACCOUNTS_PATH), { recursive: true });
    await fs.writeFile(ACCOUNTS_PATH, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
}

export function normalizeUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export async function findAccountByUsername(username: string): Promise<StaffAccount | null> {
  const accounts = await serialize(readAll);
  return accounts.find((account) => account.username === normalizeUsername(username)) ?? null;
}

export async function findAccountById(id: string): Promise<StaffAccount | null> {
  const accounts = await serialize(readAll);
  return accounts.find((account) => account.id === id) ?? null;
}

/** Verifies a password against the stored hash. A disabled account never authenticates. */
export async function authenticate(username: unknown, password: unknown): Promise<StaffAccount | null> {
  const account = await findAccountByUsername(normalizeUsername(username));
  if (!account) {
    // Perform a hash verification anyway so an unknown username and a wrong
    // password take comparable time.
    verifyPassword(typeof password === 'string' ? password : '', hashPassword('unknown-account'));
    return null;
  }
  if (account.accountStatus !== 'active') return null;
  if (typeof password !== 'string' || password.length === 0) return null;
  return verifyPassword(password, account.passwordHash) ? account : null;
}
