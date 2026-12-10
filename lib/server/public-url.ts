/**
 * Resolves the customer-facing base URL used inside QR codes.
 *
 * A QR printed on a table must never point at `localhost`. Deployments set one
 * of the documented environment variables (production domain or LAN address);
 * local development falls back to the incoming request origin for convenience.
 */
const BASE_URL_KEYS = ['PUBLIC_APP_URL', 'NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_MENU_BASE_URL'] as const;

function normalise(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function configuredBaseUrl(): string | null {
  for (const key of BASE_URL_KEYS) {
    const configured = process.env[key];
    if (!configured) continue;
    const safe = normalise(configured);
    if (safe) return safe;
  }
  return null;
}

export function publicBaseUrl(requestUrl: string): string {
  const configured = configuredBaseUrl();
  if (configured) return configured;
  return new URL(requestUrl).origin;
}

export function isLocalhostUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local');
  } catch {
    return false;
  }
}
