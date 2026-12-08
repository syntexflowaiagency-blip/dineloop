import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { reduceMutation, type Mutation } from '@/lib/domain/reducer';
import { DomainError } from '@/lib/domain/rules';
import { createSeedSnapshot, DEMO_RESTAURANT_ID } from '@/lib/domain/seed';
import type { Snapshot } from '@/lib/domain/types';
import { liveSnapshot, type DataAdapter } from './adapter';

/**
 * Prototype bridge: a restaurant's full snapshot is stored as JSONB in
 * `app_states`. Uses optimistic version locking (`version` column check) on
 * updates so concurrent server instances do not silently overwrite each other.
 * Note: runtime behavior against a live Supabase project requires Supabase env vars.
 */
export class SupabaseAdapter implements DataAdapter {
  readonly name = 'supabase' as const;
  private client: SupabaseClient;

  constructor(url: string, key: string) {
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async ping() {
    const { error } = await this.client
      .from('app_states')
      .select('restaurant_id')
      .eq('restaurant_id', DEMO_RESTAURANT_ID)
      .limit(1);
    if (error) throw error;
  }

  private async readRow(): Promise<{ snapshot: Snapshot; version: number }> {
    const { data, error } = await this.client
      .from('app_states')
      .select('data, version')
      .eq('restaurant_id', DEMO_RESTAURANT_ID)
      .maybeSingle();

    if (error) throw error;
    if (!data?.data) {
      const seeded = { ...createSeedSnapshot(), adapter: 'supabase' as const };
      const { error: insertError } = await this.client.from('app_states').insert({
        restaurant_id: DEMO_RESTAURANT_ID,
        data: seeded,
        version: seeded.version,
        updated_at: seeded.generatedAt,
      });
      if (insertError) {
        // Another instance may have raced the initial seed insert; re-read once.
        const retry = await this.client
          .from('app_states')
          .select('data, version')
          .eq('restaurant_id', DEMO_RESTAURANT_ID)
          .maybeSingle();
        if (retry.error || !retry.data?.data) throw insertError;
        const raw = retry.data.data as Snapshot;
        const ver = typeof retry.data.version === 'number' ? retry.data.version : raw.version;
        return { snapshot: liveSnapshot({ ...raw, version: ver, adapter: 'supabase' }), version: ver };
      }
      return { snapshot: seeded, version: seeded.version };
    }
    const raw = data.data as Snapshot;
    const version = typeof data.version === 'number' ? data.version : raw.version;
    return {
      snapshot: liveSnapshot({ ...raw, version, adapter: 'supabase' }),
      version,
    };
  }

  async getSnapshot(): Promise<Snapshot> {
    const { snapshot } = await this.readRow();
    return snapshot;
  }

  async apply(mutation: Mutation): Promise<Snapshot> {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const { snapshot: current, version: expectedVersion } = await this.readRow();
      const next = reduceMutation(current, mutation);
      const withAdapter: Snapshot = { ...next, adapter: 'supabase' as const };

      const { data, error } = await this.client
        .from('app_states')
        .update({
          data: withAdapter,
          version: withAdapter.version,
          updated_at: withAdapter.generatedAt,
        })
        .eq('restaurant_id', DEMO_RESTAURANT_ID)
        .eq('version', expectedVersion)
        .select('version')
        .maybeSingle();

      if (error) throw error;
      if (data) return withAdapter;
    }

    throw new DomainError('CONFLICT', 'Another update happened at the same time. Please try again.', 409);
  }
}
