import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * Server-side session registry. The signed cookie alone is not enough: every
 * request checks that its session id still exists, has not expired, and has not
 * been revoked by logout. That is what makes logout invalidate access even if a
 * copy of the cookie was captured earlier.
 */
export interface SessionRecord {
  sid: string;
  staffId: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

const SESSIONS_PATH = path.join(process.cwd(), 'data', 'auth-sessions.json');
const MAX_RECORDS = 500;

let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => undefined);
  return run;
}

async function readAll(): Promise<SessionRecord[]> {
  try {
    const raw = await fs.readFile(SESSIONS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as SessionRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAll(records: SessionRecord[]) {
  const now = Date.now();
  const trimmed = records
    .filter((record) => new Date(record.expiresAt).getTime() > now - 60_000)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_RECORDS);
  await fs.mkdir(path.dirname(SESSIONS_PATH), { recursive: true });
  await fs.writeFile(SESSIONS_PATH, JSON.stringify(trimmed, null, 2), 'utf8');
}

export async function createSessionRecord(staffId: string, ttlSeconds: number): Promise<SessionRecord> {
  return serialize(async () => {
    const now = new Date();
    const record: SessionRecord = {
      sid: randomUUID(),
      staffId,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + ttlSeconds * 1000).toISOString(),
      revokedAt: null,
    };
    const records = await readAll();
    await writeAll([record, ...records]);
    return record;
  });
}

export async function findActiveSession(sid: string): Promise<SessionRecord | null> {
  const records = await serialize(readAll);
  const record = records.find((entry) => entry.sid === sid);
  if (!record) return null;
  if (record.revokedAt) return null;
  if (new Date(record.expiresAt).getTime() <= Date.now()) return null;
  return record;
}

export async function revokeSession(sid: string): Promise<void> {
  await serialize(async () => {
    const records = await readAll();
    const record = records.find((entry) => entry.sid === sid);
    if (!record || record.revokedAt) return;
    record.revokedAt = new Date().toISOString();
    await writeAll(records);
  });
}
