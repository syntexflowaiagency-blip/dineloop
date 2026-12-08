import type { DataAdapter } from './adapter';
import { LocalDemoAdapter } from './local-adapter';
import { SupabaseAdapter } from './supabase-adapter';

let adapterPromise: Promise<DataAdapter> | null = null;

async function createAdapter(): Promise<DataAdapter> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return new LocalDemoAdapter();

  try {
    const adapter = new SupabaseAdapter(url, key);
    await adapter.ping();
    console.info('[tableflow] Supabase adapter connected.');
    return adapter;
  } catch (error) {
    console.warn('[tableflow] Supabase unavailable; using local demo adapter.', error);
    return new LocalDemoAdapter();
  }
}

export function getAdapter(): Promise<DataAdapter> {
  if (!adapterPromise) adapterPromise = createAdapter();
  return adapterPromise;
}
