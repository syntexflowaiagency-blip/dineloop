import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveDataAdapterConfiguration } from '../lib/data/configuration.ts';
import { retryOptimisticUpdate } from '../lib/data/optimistic-retry.ts';
import { snapshotBelongsToTenant } from '../lib/data/tenant-scope.ts';

const DEMO_RESTAURANT_ID = 'rest_olive_kitchen';

test('Supabase mode requires a URL and server-only service-role key', () => {
  assert.throws(
    () =>
      resolveDataAdapterConfiguration(
        {
          DATA_ADAPTER: 'supabase',
          NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
          NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public-anon-key',
        },
        DEMO_RESTAURANT_ID,
      ),
    /SUPABASE_SERVICE_ROLE_KEY/,
  );

  const config = resolveDataAdapterConfiguration(
    {
      DATA_ADAPTER: 'supabase',
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'server-only-key',
      SUPABASE_RESTAURANT_ID: 'restaurant-a',
    },
    DEMO_RESTAURANT_ID,
  );
  assert.deepEqual(config, {
    mode: 'supabase',
    url: 'https://example.supabase.co',
    serviceRoleKey: 'server-only-key',
    restaurantId: 'restaurant-a',
  });
});

test('production defaults to Supabase while local mode remains explicit', () => {
  assert.throws(
    () => resolveDataAdapterConfiguration({ NODE_ENV: 'production' }, DEMO_RESTAURANT_ID),
    /SUPABASE_SERVICE_ROLE_KEY/,
  );
  assert.deepEqual(
    resolveDataAdapterConfiguration({ NODE_ENV: 'production', DATA_ADAPTER: 'local' }, DEMO_RESTAURANT_ID),
    { mode: 'local', restaurantId: DEMO_RESTAURANT_ID },
  );
  assert.deepEqual(
    resolveDataAdapterConfiguration(
      { DATA_ADAPTER: 'local', SUPABASE_RESTAURANT_ID: 'restaurant-b' },
      DEMO_RESTAURANT_ID,
    ),
    { mode: 'local', restaurantId: DEMO_RESTAURANT_ID },
  );
  assert.throws(
    () => resolveDataAdapterConfiguration({ DATA_ADAPTER: 'remote' }, DEMO_RESTAURANT_ID),
    /DATA_ADAPTER must be either/,
  );
});

test('app_states RLS migration revokes browser access and removes Realtime', async () => {
  const sql = await readFile(new URL('../supabase/migrations/0002_lock_down_app_states.sql', import.meta.url), 'utf8');
  const provider = await readFile(
    new URL('../components/providers/snapshot-provider.tsx', import.meta.url),
    'utf8',
  );
  assert.match(sql, /alter table public\.app_states enable row level security/i);
  assert.match(sql, /alter table public\.app_states force row level security/i);
  assert.match(sql, /revoke all on public\.app_states from anon/i);
  assert.match(sql, /revoke all on public\.app_states from authenticated/i);
  assert.match(sql, /grant select, insert, update, delete on public\.app_states to service_role/i);
  assert.match(sql, /alter publication supabase_realtime drop table public\.app_states/i);
  assert.doesNotMatch(provider, /@supabase\/supabase-js|postgres_changes|app_states/);
});

test('snapshot payloads and Supabase reads stay scoped to the configured restaurant', async () => {
  const tenantA = { restaurant: { id: 'restaurant-a' } };
  assert.equal(snapshotBelongsToTenant(tenantA, 'restaurant-a'), true);
  assert.equal(snapshotBelongsToTenant(tenantA, 'restaurant-b'), false);

  const adapter = await readFile(new URL('../lib/data/supabase-adapter.ts', import.meta.url), 'utf8');
  assert.match(adapter, /\.eq\('restaurant_id', this\.restaurantId\)/);
});

test('optimistic retries preserve concurrent order numbers without losing updates', async () => {
  const state = { version: 0, orderNumbers: [] };
  let firstReads = 0;
  let releaseFirstReadBarrier;
  const firstReadBarrier = new Promise((resolve) => {
    releaseFirstReadBarrier = resolve;
  });

  const placeOrder = () =>
    retryOptimisticUpdate(
      async (attempt) => {
        const expectedVersion = state.version;
        const orderNumbers = [...state.orderNumbers];
        if (attempt === 1) {
          firstReads += 1;
          if (firstReads === 2) releaseFirstReadBarrier();
          await firstReadBarrier;
        }
        if (state.version !== expectedVersion) return null;
        const orderNumber = Math.max(100, ...orderNumbers) + 1;
        state.orderNumbers.push(orderNumber);
        state.version += 1;
        return orderNumber;
      },
      5,
      async () => {},
    );

  const results = await Promise.all([placeOrder(), placeOrder()]);
  assert.deepEqual(results.sort(), [101, 102]);
  assert.deepEqual(state.orderNumbers.sort(), [101, 102]);
  assert.equal(state.version, 2);
});

test('optimistic updates stop after five conflicts', async () => {
  let attempts = 0;
  const result = await retryOptimisticUpdate(
    async () => {
      attempts += 1;
      return null;
    },
    5,
    async () => {},
  );
  assert.equal(result, null);
  assert.equal(attempts, 5);
});

test('Service-role grant migration opens server access and keeps client roles locked out', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/0010_service_role_grants.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /revoke all on public\.%I from anon, authenticated/i);
  assert.match(sql, /grant select, insert, update, delete on public\.%I to service_role/i);
  assert.match(sql, /tablename <> 'staff_login_rate_limits'/i);
  assert.match(sql, /revoke all on public\.staff_login_rate_limits from anon, authenticated, service_role/i);
});

test('production cut-over migration deletes the demo tenant without dropping real data', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/0009_remove_demo_tenant.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /delete from public\.restaurants/i);
  assert.match(sql, /rest_olive_kitchen/);
  assert.doesNotMatch(sql, /^\s*drop\s+table/im);
  assert.doesNotMatch(sql, /^\s*truncate/im);
  assert.match(sql, /alter publication supabase_realtime drop table public\.app_states/i);
  assert.match(sql, /revoke all on public\.app_states from anon, authenticated/i);
});
