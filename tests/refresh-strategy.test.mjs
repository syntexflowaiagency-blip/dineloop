import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPollingRefreshStrategy,
  createSubscriptionRefreshStrategy,
} from '../lib/client/refresh-strategy.ts';

function fakeEnvironment({ hidden = false } = {}) {
  const listeners = new Set();
  const state = {
    hidden,
    intervalMs: null,
    tick: null,
    cleared: false,
  };

  return {
    state,
    listeners,
    environment: {
      setInterval(handler, milliseconds) {
        state.tick = handler;
        state.intervalMs = milliseconds;
        return 'timer-1';
      },
      clearInterval(handle) {
        state.cleared = handle === 'timer-1';
      },
      addEventListener(handler) {
        listeners.add(handler);
      },
      removeEventListener(handler) {
        listeners.delete(handler);
      },
      isHidden() {
        return state.hidden;
      },
    },
    emitVisibilityChange() {
      for (const listener of [...listeners]) listener();
    },
  };
}

test('polling strategy starts an 1.8s refresh loop and cleans it up', () => {
  const fake = fakeEnvironment();
  const strategy = createPollingRefreshStrategy(1800, fake.environment);
  assert.equal(strategy.name, 'poll');

  let refreshes = 0;
  const stop = strategy.start(() => {
    refreshes += 1;
  });

  assert.equal(fake.state.intervalMs, 1800);
  assert.equal(fake.listeners.size, 1);

  fake.state.tick();
  fake.state.tick();
  assert.equal(refreshes, 2);

  stop();
  assert.equal(fake.state.cleared, true);
  assert.equal(fake.listeners.size, 0);
});

test('polling pauses while the tab is hidden and refreshes when it becomes visible', () => {
  const fake = fakeEnvironment({ hidden: true });
  const strategy = createPollingRefreshStrategy(1800, fake.environment);

  let refreshes = 0;
  const stop = strategy.start(() => {
    refreshes += 1;
  });

  fake.state.tick();
  fake.emitVisibilityChange();
  assert.equal(refreshes, 0, 'a hidden tab must not spend requests in the background');

  fake.state.hidden = false;
  fake.emitVisibilityChange();
  assert.equal(refreshes, 1, 'becoming visible triggers one immediate catch-up refresh');

  fake.state.tick();
  assert.equal(refreshes, 2, 'the normal interval resumes once visible');

  stop();
});

test('a subscription strategy forwards the refresh callback and unsubscribes on stop', () => {
  let subscribed = null;
  let unsubscribed = 0;
  const strategy = createSubscriptionRefreshStrategy('realtime', (onChange) => {
    subscribed = onChange;
    return () => {
      unsubscribed += 1;
    };
  });

  assert.equal(strategy.name, 'realtime');
  let refreshes = 0;
  const stop = strategy.start(() => {
    refreshes += 1;
  });

  assert.equal(typeof subscribed, 'function');
  subscribed();
  subscribed();
  assert.equal(refreshes, 2);

  stop();
  assert.equal(unsubscribed, 1, 'stopping must release the realtime channel');
});
