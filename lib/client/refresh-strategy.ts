/**
 * Client refresh strategies.
 *
 * The UI needs one behaviour today: re-read the snapshot when something may
 * have changed. The transport differs by deployment:
 *
 *  - `poll` (default): a timer re-reads the snapshot. It pauses while the tab
 *    is hidden and refreshes once when the tab becomes visible again.
 *  - `realtime`: a subscription (currently the Supabase `postgres_changes`
 *    channel) triggers the same refresh callback.
 *
 * Keeping this behind an interface means the tracking/kitchen screens do not
 * care which transport is active, and there is still only one realtime stack.
 */
export interface RefreshStrategy {
  readonly name: 'poll' | 'realtime';
  /** Starts refreshing. Returns a cleanup function. */
  start(refresh: () => void): () => void;
}

export interface PollingEnvironment {
  setInterval(handler: () => void, milliseconds: number): unknown;
  clearInterval(handle: unknown): void;
  addEventListener(handler: () => void): void;
  removeEventListener(handler: () => void): void;
  isHidden(): boolean;
}

function browserEnvironment(): PollingEnvironment {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      setInterval: () => 0,
      clearInterval: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      isHidden: () => true,
    };
  }

  return {
    setInterval: (handler, milliseconds) => window.setInterval(handler, milliseconds),
    clearInterval: (handle) => window.clearInterval(handle as number),
    addEventListener: (handler) => document.addEventListener('visibilitychange', handler),
    removeEventListener: (handler) => document.removeEventListener('visibilitychange', handler),
    isHidden: () => document.visibilityState === 'hidden',
  };
}

/** Polling keeps working everywhere; it is the fallback when no realtime keys exist. */
export function createPollingRefreshStrategy(
  intervalMs = 1800,
  environment: PollingEnvironment = browserEnvironment(),
): RefreshStrategy {
  return {
    name: 'poll',
    start(refresh) {
      const tick = () => {
        if (!environment.isHidden()) refresh();
      };
      const handle = environment.setInterval(tick, intervalMs);
      const onVisibilityChange = () => {
        if (!environment.isHidden()) refresh();
      };
      environment.addEventListener(onVisibilityChange);
      return () => {
        environment.clearInterval(handle);
        environment.removeEventListener(onVisibilityChange);
      };
    },
  };
}

/**
 * Adapter for a push transport. `subscribe` receives the same callback the
 * polling strategy calls; it must return an unsubscribe function.
 */
export function createSubscriptionRefreshStrategy(
  name: 'realtime',
  subscribe: (onChange: () => void) => () => void,
): RefreshStrategy {
  return {
    name,
    start(refresh) {
      return subscribe(refresh);
    },
  };
}
