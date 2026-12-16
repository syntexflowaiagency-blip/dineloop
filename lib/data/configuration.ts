export type AdapterMode = 'local' | 'supabase';

export type DataAdapterConfiguration =
  | {
      mode: 'local';
      restaurantId: string;
    }
  | {
      mode: 'supabase';
      url: string;
      serviceRoleKey: string;
      restaurantId: string;
    };

export function inferDataAdapterMode(env: Record<string, string | undefined>): AdapterMode {
  const requestedMode = env.DATA_ADAPTER?.trim();
  if (requestedMode === 'local' || requestedMode === 'supabase') return requestedMode;
  if (requestedMode) {
    throw new Error('DATA_ADAPTER must be either "local" or "supabase".');
  }
  return env.NODE_ENV === 'production' || Boolean(env.SUPABASE_SERVICE_ROLE_KEY)
    ? 'supabase'
    : 'local';
}

export function getConfiguredRestaurantId(
  env: Record<string, string | undefined>,
  defaultRestaurantId: string,
): string {
  const mode = inferDataAdapterMode(env);
  return mode === 'supabase' ? env.SUPABASE_RESTAURANT_ID?.trim() || defaultRestaurantId : defaultRestaurantId;
}

export function resolveDataAdapterConfiguration(
  env: Record<string, string | undefined>,
  defaultRestaurantId: string,
): DataAdapterConfiguration {
  const mode = inferDataAdapterMode(env);
  const restaurantId = getConfiguredRestaurantId(env, defaultRestaurantId);

  if (mode === 'local') return { mode, restaurantId };

  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error(
      'DATA_ADAPTER=supabase requires NEXT_PUBLIC_SUPABASE_URL and the server-only SUPABASE_SERVICE_ROLE_KEY.',
    );
  }
  if (!restaurantId) throw new Error('SUPABASE_RESTAURANT_ID must not be empty.');

  return { mode, url, serviceRoleKey, restaurantId };
}
