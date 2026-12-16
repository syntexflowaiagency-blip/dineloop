export function isDemoAuthenticationAllowed(
  env: Record<string, string | undefined>,
  adapterName: 'local' | 'supabase',
): boolean {
  return env.NODE_ENV !== 'production' && env.TF_DEMO_AUTH !== 'off' && adapterName === 'local';
}

export function isDemoResetAllowed(
  env: Record<string, string | undefined>,
  adapterName: 'local' | 'supabase',
): boolean {
  return (
    env.NODE_ENV !== 'production' &&
    env.DATA_ADAPTER?.trim() !== 'supabase' &&
    adapterName === 'local'
  );
}

export function isDemoEntryAllowed(env: Record<string, string | undefined>): boolean {
  return (
    env.NODE_ENV !== 'production' &&
    env.NEXT_PUBLIC_DEMO_MODE?.trim().toLowerCase() === 'true'
  );
}

export function isDemoBannerVisible(env: Record<string, string | undefined>): boolean {
  return isDemoEntryAllowed(env);
}

export function isPaymentSimulatorAllowed(
  env: Record<string, string | undefined>,
  adapterName: 'local' | 'supabase',
): boolean {
  return (
    env.NODE_ENV !== 'production' &&
    env.DATA_ADAPTER?.trim() !== 'supabase' &&
    adapterName === 'local' &&
    env.TF_DEMO_AUTH?.trim().toLowerCase() !== 'off'
  );
}
