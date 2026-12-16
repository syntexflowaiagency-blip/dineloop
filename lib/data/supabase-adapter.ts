import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { reduceMutation, type Mutation } from '@/lib/domain/reducer';
import { DomainError } from '@/lib/domain/rules';
import { createSeedSnapshot, DEMO_RESTAURANT_ID } from '@/lib/domain/seed';
import type { Snapshot } from '@/lib/domain/types';
import { liveSnapshot, migrateSnapshotQrTokens, type DataAdapter } from './adapter';
import { retryOptimisticUpdate } from './optimistic-retry';
import { snapshotBelongsToTenant } from './tenant-scope';

/** Server-only JSONB adapter scoped to one configured restaurant. */
export class SupabaseAdapter implements DataAdapter {
  readonly name = 'supabase' as const;
  private client: SupabaseClient;

  constructor(
    url: string,
    serviceRoleKey: string,
    private readonly restaurantId = DEMO_RESTAURANT_ID,
  ) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async ping() {
    const { error } = await this.client
      .from('app_states')
      .select('restaurant_id')
      .eq('restaurant_id', this.restaurantId)
      .limit(1);
    if (error) throw error;
  }

  private async readRow(): Promise<{ snapshot: Snapshot; version: number }> {
    const { data, error } = await this.client
      .from('app_states')
      .select('data, version')
      .eq('restaurant_id', this.restaurantId)
      .maybeSingle();

    if (error) throw error;
    if (!data?.data) {
      if (this.restaurantId !== DEMO_RESTAURANT_ID) {
        throw new DomainError(
          'TENANT_NOT_INITIALIZED',
          `No app_states snapshot is provisioned for restaurant ${this.restaurantId}.`,
          503,
        );
      }
      const seeded = { ...createSeedSnapshot(), adapter: 'supabase' as const };
      const { error: insertError } = await this.client.from('app_states').insert({
        restaurant_id: this.restaurantId,
        data: seeded,
        version: seeded.version,
        updated_at: seeded.generatedAt,
      });
      if (insertError) {
        // Another instance may have raced the initial seed insert; re-read once.
        const retry = await this.client
          .from('app_states')
          .select('data, version')
          .eq('restaurant_id', this.restaurantId)
          .maybeSingle();
        if (retry.error || !retry.data?.data) throw insertError;
        const raw = retry.data.data as Snapshot;
        if (!snapshotBelongsToTenant(raw, this.restaurantId)) {
          throw new DomainError('TENANT_MISMATCH', 'The stored snapshot belongs to a different restaurant.', 500);
        }
        const ver = typeof retry.data.version === 'number' ? retry.data.version : raw.version;
        return { snapshot: liveSnapshot({ ...raw, version: ver, adapter: 'supabase' }), version: ver };
      }
      return { snapshot: seeded, version: seeded.version };
    }
    const raw = data.data as Snapshot;
    if (!snapshotBelongsToTenant(raw, this.restaurantId)) {
      throw new DomainError('TENANT_MISMATCH', 'The stored snapshot belongs to a different restaurant.', 500);
    }
    const version = typeof data.version === 'number' ? data.version : raw.version;
    const migrated = migrateSnapshotQrTokens(raw);
    if (migrated.changed) {
      const migratedSnapshot = { ...migrated.snapshot, version: version + 1, adapter: 'supabase' as const };
      const { data: updated, error: updateError } = await this.client
        .from('app_states')
        .update({
          data: migratedSnapshot,
          version: migratedSnapshot.version,
          updated_at: migratedSnapshot.generatedAt,
        })
        .eq('restaurant_id', this.restaurantId)
        .eq('version', version)
        .select('version')
        .maybeSingle();
      if (updateError) throw updateError;
      if (!updated) return this.readRow();
      return { snapshot: liveSnapshot(migratedSnapshot), version: migratedSnapshot.version };
    }
    return {
      snapshot: liveSnapshot({ ...migrated.snapshot, version, adapter: 'supabase' }),
      version,
    };
  }

  async getSnapshot(): Promise<Snapshot> {
    const { snapshot } = await this.readRow();
    return snapshot;
  }

  async apply(mutation: Mutation): Promise<Snapshot> {
    if (mutation.type === 'RESET') {
      throw new DomainError(
        'FORBIDDEN_DEMO_ACTION',
        'Demo reset is disabled on the Supabase adapter.',
        403,
      );
    }
    // A busy service can have many tables submitting at once; every conflicting
    // writer still only needs one successful round, so allow enough retries for
    // a full 20-table burst to serialize instead of surfacing a 409.
    const result = await retryOptimisticUpdate(async () => {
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
        .eq('restaurant_id', this.restaurantId)
        .eq('version', expectedVersion)
        .select('version')
        .maybeSingle();

      if (error) throw error;
      return data ? withAdapter : null;
    }, 24);

    if (result) return result;
    throw new DomainError('CONFLICT', 'Another update happened at the same time. Please try again.', 409);
  }
}
