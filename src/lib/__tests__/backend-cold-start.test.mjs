import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';

const require = createRequire(import.meta.url);

// Distinct hosts so Core/Planning routing is observable (mirrors the Render Preview layout).
process.env.EXPO_PUBLIC_API_URL = 'https://core.test.invalid/api/v1';
process.env.EXPO_PUBLIC_PLANNING_API_URL = 'https://planning.test.invalid/api/v1';

const mockSecureStoreMap = new Map();
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return { Platform: { OS: 'ios' } };
  }
  if (request === 'expo-secure-store') {
    return {
      getItemAsync: async (key) => (mockSecureStoreMap.has(key) ? mockSecureStoreMap.get(key) : null),
      setItemAsync: async (key, val) => {
        mockSecureStoreMap.set(key, String(val));
      },
      deleteItemAsync: async (key) => {
        mockSecureStoreMap.delete(key);
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { AxiosError } = require('axios');
const { API_BASE_URL, PLANNING_API_BASE_URL } = require('../../../.temp/test-dist/constants/index.js');
const {
  apiClient,
  shouldRetryTransientError,
  resolveServiceForPath,
  transientRetryConfig,
  MAX_TRANSIENT_RETRIES,
} = require('../../../.temp/test-dist/lib/api/client.js');
const warmup = require('../../../.temp/test-dist/lib/api/warmup.js');
const planning = require('../../../.temp/test-dist/lib/api/planning.js');
const { setUnauthorizedHandler } = require('../../../.temp/test-dist/lib/api/client.js');
const { STORAGE_KEYS } = require('../../../.temp/test-dist/constants/index.js');
const {
  validatePublicApiEnv,
  isLocalOrPrivateHost,
} = require('../../../scripts/public-api-env.js');

const CORE_HEALTH = 'https://core.test.invalid/health';
const PLANNING_HEALTH = 'https://planning.test.invalid/health';

/** Fake clock + sleep so budget/backoff logic runs instantly and deterministically. */
function makeClock() {
  const clock = { t: 1_000_000, sleeps: [] };
  clock.now = () => clock.t;
  clock.sleep = async (ms) => {
    clock.sleeps.push(ms);
    clock.t += ms;
  };
  return clock;
}

function timeoutError(message = 'timeout of 60000ms exceeded') {
  const err = new Error(message);
  err.code = 'ECONNABORTED';
  return err;
}

function serviceState(name) {
  return warmup.useBackendStatusStore.getState().services[name];
}

describe('Backend warm-up (Render cold start, two independent services)', () => {
  let clock;
  beforeEach(() => {
    clock = makeClock();
  });

  it('pings Core and Planning /health in parallel and marks both ready', async () => {
    const calls = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url, timeoutMs) => {
        calls.push({ url, timeoutMs });
        await gate; // both requests must be in flight before either resolves
        return { status: 200 };
      },
    });

    const run = warmup.warmUpBackends();
    await Promise.resolve();
    assert.deepEqual(
      calls.map((c) => c.url).sort(),
      [CORE_HEALTH, PLANNING_HEALTH],
      'both health checks start before either finishes',
    );
    assert.equal(serviceState('core').status, 'checking');
    assert.equal(serviceState('planning').status, 'checking');
    release();
    await run;

    assert.equal(serviceState('core').status, 'ready');
    assert.equal(serviceState('planning').status, 'ready');
    assert.ok(calls.every((c) => c.timeoutMs === warmup.WARMUP_BUDGET_MS), 'first attempt gets the 60s budget');
  });

  it('keeps Core usable when only Planning fails, retrying Planning a bounded number of times', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => {
        calls.push(url);
        clock.t += 200;
        return { status: url === CORE_HEALTH ? 200 : 502 };
      },
    });

    await warmup.warmUpBackends();

    assert.equal(serviceState('core').status, 'ready');
    assert.equal(serviceState('planning').status, 'unavailable');
    assert.equal(serviceState('planning').statusCode, 502);
    assert.equal(serviceState('planning').failureReason, 'http');
    assert.equal(calls.filter((u) => u === CORE_HEALTH).length, 1);
    assert.equal(calls.filter((u) => u === PLANNING_HEALTH).length, warmup.WARMUP_MAX_ATTEMPTS);
    assert.deepEqual(clock.sleeps, [warmup.WARMUP_RETRY_GAP_MS, warmup.WARMUP_RETRY_GAP_MS]);
  });

  it('reports both services unavailable on network errors without throwing', async () => {
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async () => {
        clock.t += 100;
        const err = new Error('Network Error');
        err.code = 'ERR_NETWORK';
        throw err;
      },
    });

    await assert.doesNotReject(() => warmup.warmUpBackends());
    assert.equal(serviceState('core').status, 'unavailable');
    assert.equal(serviceState('planning').status, 'unavailable');
    assert.equal(serviceState('core').failureReason, 'network');
  });

  it('stops after a timeout instead of waiting past the 60s budget', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: API_BASE_URL,
      fetcher: async (url, timeoutMs) => {
        calls.push(timeoutMs);
        clock.t += timeoutMs;
        throw timeoutError();
      },
    });

    await warmup.ensureServiceReady('core');
    assert.equal(serviceState('core').status, 'unavailable');
    assert.equal(serviceState('core').failureReason, 'timeout');
    assert.deepEqual(calls, [warmup.WARMUP_BUDGET_MS], 'a single attempt that used the whole budget');
    assert.deepEqual(clock.sleeps, []);
  });

  it('never starts another attempt when the remaining budget is shorter than the retry gap', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: API_BASE_URL,
      fetcher: async () => {
        calls.push(clock.t);
        clock.t += warmup.WARMUP_BUDGET_MS - 1000; // slow 5xx near the end of the budget
        return { status: 503 };
      },
    });

    await warmup.ensureServiceReady('core');
    assert.equal(calls.length, 1);
    assert.equal(serviceState('core').status, 'unavailable');
  });

  it('becomes ready when a host that answered 503 while booting answers 200 on the next attempt', async () => {
    const statuses = [503, 200];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async () => ({ status: statuses.shift() }),
    });

    assert.equal(await warmup.ensureServiceReady('planning'), true);
    assert.equal(serviceState('planning').status, 'ready');
    assert.deepEqual(clock.sleeps, [warmup.WARMUP_RETRY_GAP_MS]);
  });

  it('runs warm-up once per session, reuses fresh readiness on screen changes, and re-checks after TTL or on force', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => {
        calls.push(url);
        return { status: 200 };
      },
    });

    const first = warmup.warmUpBackends();
    const second = warmup.warmUpBackends();
    assert.equal(first, second, 'second call reuses the same warm-up run');
    await first;
    assert.equal(calls.length, 2);

    // Switching to itinerary screens repeatedly: no extra health calls while fresh.
    assert.equal(await warmup.ensureServiceReady('planning'), true);
    assert.equal(await warmup.ensureServiceReady('planning'), true);
    assert.equal(calls.length, 2);

    clock.t += warmup.READY_TTL_MS + 1;
    assert.equal(await warmup.ensureServiceReady('planning'), true);
    assert.equal(calls.length, 3, 'stale readiness triggers exactly one new check');

    await warmup.ensureServiceReady('planning', { force: true });
    assert.equal(calls.length, 4, 'explicit retry forces a check');

    await warmup.warmUpBackends({ force: true });
    assert.equal(calls.length, 6, '"Thử lại" re-checks both services');
  });

  it('joins the in-flight warm-up instead of sending a duplicate health request', async () => {
    const calls = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => {
        calls.push(url);
        await gate;
        return { status: 200 };
      },
    });

    const run = warmup.warmUpBackends();
    const planningCheck = warmup.ensureServiceReady('planning');
    release();
    await run;
    assert.equal(await planningCheck, true);
    assert.equal(calls.filter((u) => u === PLANNING_HEALTH).length, 1);
  });

  it('sends a single health request when Core and Planning share one gateway', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: 'http://127.0.0.1:8080/api/v1',
      planningBaseUrl: 'http://127.0.0.1:8080/api/v1',
      fetcher: async (url) => {
        calls.push(url);
        return { status: 200 };
      },
    });

    await warmup.warmUpBackends();
    assert.deepEqual(calls, ['http://127.0.0.1:8080/health']);
    assert.equal(serviceState('core').status, 'ready');
    assert.equal(serviceState('planning').status, 'ready');
  });

  // Planning authenticates every request via Core auth-status (3s timeout) and answers
  // 401 when Core is asleep, which would log the user out: Planning calls need both.
  it('ensurePlanningReady wakes Core and Planning in parallel after both went to sleep', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => {
        calls.push(url);
        return { status: 200 };
      },
    });

    await warmup.warmUpBackends();
    assert.equal(calls.length, 2);

    // App resumed after both Render services slept: readiness is stale for both.
    clock.t += warmup.READY_TTL_MS + 1;
    assert.equal(await warmup.ensurePlanningReady(), true);
    assert.deepEqual(calls.slice(2).sort(), [CORE_HEALTH, PLANNING_HEALTH].sort());
    assert.equal(serviceState('core').status, 'ready');
    assert.equal(serviceState('planning').status, 'ready');
  });

  it('ensurePlanningReady is false (no Planning request should be sent) while Core is unreachable', async () => {
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => ({ status: url === CORE_HEALTH ? 503 : 200 }),
    });

    assert.equal(await warmup.ensurePlanningReady(), false);
    assert.equal(serviceState('core').status, 'unavailable');
    assert.equal(serviceState('planning').status, 'ready');
  });

  it('ensurePlanningReady reuses fresh Core readiness from real API responses (no extra health call)', async () => {
    const calls = [];
    warmup.__resetWarmupForTests({
      now: clock.now,
      sleep: clock.sleep,
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => {
        calls.push(url);
        return { status: 200 };
      },
    });

    warmup.markServiceReachable('core');
    warmup.markServiceReachable('planning');
    assert.equal(await warmup.ensurePlanningReady(), true);
    assert.deepEqual(calls, []);

    await warmup.ensurePlanningReady({ force: true });
    assert.deepEqual(calls.slice().sort(), [CORE_HEALTH, PLANNING_HEALTH].sort());
  });
});

describe('apiClient transient retry (GET only, at most once)', () => {
  let originalAdapter;
  beforeEach(() => {
    originalAdapter ??= apiClient.defaults.adapter;
    apiClient.defaults.adapter = originalAdapter;
    transientRetryConfig.backoffMs = 0;
    warmup.__resetWarmupForTests();
  });

  function adapterFrom(handler) {
    const seen = [];
    apiClient.defaults.adapter = async (config) => {
      seen.push({ method: config.method, url: config.url, baseURL: config.baseURL });
      return handler(config, seen.length);
    };
    return seen;
  }

  const ok = (config, data) => ({ data, status: 200, statusText: 'OK', headers: {}, config, request: {} });
  const noResponse = (config, code = 'ECONNABORTED') =>
    new AxiosError(code === 'ECONNABORTED' ? 'timeout of 15000ms exceeded' : 'Network Error', code, config, {});
  const httpError = (config, status) =>
    new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', config, {}, {
      data: { message: `HTTP ${status}` },
      status,
      statusText: String(status),
      headers: {},
      config,
    });

  it('retries a GET once after a cold-start timeout and returns the data', async () => {
    const seen = adapterFrom((config, n) => {
      if (n === 1) throw noResponse(config);
      return ok(config, { data: [{ id: 'r1' }] });
    });

    const res = await apiClient.get('/restaurants?limit=8');
    assert.deepEqual(res, { data: [{ id: 'r1' }] });
    assert.equal(seen.length, 2);
    assert.equal(MAX_TRANSIENT_RETRIES, 1);
  });

  it('retries a GET once after a network error, then surfaces the error', async () => {
    const seen = adapterFrom((config) => {
      throw noResponse(config, 'ERR_NETWORK');
    });

    await assert.rejects(() => apiClient.get('/itineraries'), (err) => {
      assert.equal(err.statusCode, undefined);
      assert.match(err.message, /Network Error/);
      return true;
    });
    assert.equal(seen.length, 2, 'exactly one retry');
  });

  for (const status of [400, 401, 403, 404, 422, 503]) {
    it(`does not retry a GET that received HTTP ${status}`, async () => {
      const seen = adapterFrom((config) => {
        throw httpError(config, status);
      });
      await assert.rejects(() => apiClient.get('/restaurants/weather-recommend'), (err) => {
        assert.equal(err.statusCode, status);
        return true;
      });
      assert.equal(seen.length, 1);
    });
  }

  const writes = [
    ['post', '/itineraries/generate', { prompt: 'x' }],
    ['post', '/restaurants/chat', { message: 'hi' }],
    ['post', '/restaurants/search-by-image', {}],
    ['post', '/reviews', { rating: 5 }],
    ['post', '/favorites/toggle', { restaurantId: 'r1' }],
    ['patch', '/itineraries/abc/reorder', { stop_ids: [] }],
    ['put', '/users/me', {}],
    ['delete', '/itineraries/abc/stops/s1', undefined],
  ];
  for (const [method, url, body] of writes) {
    it(`never retries ${method.toUpperCase()} ${url} on timeout (no duplicate writes)`, async () => {
      const seen = adapterFrom((config) => {
        throw noResponse(config);
      });
      const call = method === 'delete' ? apiClient.delete(url) : apiClient[method](url, body);
      await assert.rejects(() => call);
      assert.equal(seen.length, 1);
    });
  }

  it('does not retry cancelled requests', () => {
    assert.equal(
      shouldRetryTransientError({ code: 'ERR_CANCELED', message: 'canceled', config: { method: 'get' } }),
      false,
    );
    assert.equal(
      shouldRetryTransientError({ code: 'ECONNABORTED', config: { method: 'get', __gwRetryCount: 1 } }),
      false,
      'already retried once',
    );
    assert.equal(shouldRetryTransientError({ code: 'ECONNABORTED' }), false, 'no config');
  });

  it('marks the service reachable when a real API response arrives (no extra health call needed)', async () => {
    adapterFrom((config) => ok(config, []));
    assert.equal(serviceState('planning').status, 'idle');
    await apiClient.get('/itineraries');
    assert.equal(serviceState('planning').status, 'ready');
    assert.equal(serviceState('core').status, 'idle', 'Planning traffic says nothing about Core');
  });
});

// Planning answers 401 when Core is asleep (its JWT check calls Core auth-status), and a 401
// logs the user out. Itinerary detail and its actions must not send a JWT request until both
// services are reachable.
describe('Itinerary detail: Planning requests are gated on Core + Planning readiness', () => {
  let originalAdapter;
  let unauthorizedCalls;
  const clock = { t: 5_000_000 };

  beforeEach(() => {
    originalAdapter ??= apiClient.defaults.adapter;
    transientRetryConfig.backoffMs = 0;
    unauthorizedCalls = 0;
    setUnauthorizedHandler(() => {
      unauthorizedCalls += 1;
    });
    mockSecureStoreMap.clear();
    mockSecureStoreMap.set(STORAGE_KEYS.ACCESS_TOKEN, 'user-jwt');
    mockSecureStoreMap.set(STORAGE_KEYS.USER_INFO, JSON.stringify({ id: 'u1' }));
  });

  function useHealth(statusFor) {
    const healthCalls = [];
    warmup.__resetWarmupForTests({
      now: () => clock.t,
      sleep: async () => {},
      coreBaseUrl: API_BASE_URL,
      planningBaseUrl: PLANNING_API_BASE_URL,
      fetcher: async (url) => {
        healthCalls.push(url);
        return { status: statusFor(url) };
      },
    });
    return healthCalls;
  }

  function recordApi(handler) {
    const seen = [];
    apiClient.defaults.adapter = async (config) => {
      seen.push({ method: config.method, url: config.url, baseURL: config.baseURL, auth: config.headers?.Authorization });
      return handler(config);
    };
    return seen;
  }

  const ok = (config, data) => ({ data, status: 200, statusText: 'OK', headers: {}, config, request: {} });

  function assertSessionKept() {
    assert.equal(mockSecureStoreMap.get(STORAGE_KEYS.ACCESS_TOKEN), 'user-jwt', 'token must not be cleared');
    assert.ok(mockSecureStoreMap.has(STORAGE_KEYS.USER_INFO), 'user info must not be cleared');
    assert.equal(unauthorizedCalls, 0, 'session-expiry handler must not run');
  }

  for (const [label, down] of [
    ['Core is asleep', CORE_HEALTH],
    ['Planning is asleep', PLANNING_HEALTH],
  ]) {
    it(`does not send GET /itineraries/:id while ${label}, and keeps the session`, async () => {
      useHealth((url) => (url === down ? 503 : 200));
      const seen = recordApi((config) => ok(config, { _id: 'it1' }));

      await assert.rejects(
        () => planning.fetchItineraryDetail('it1'),
        (err) => {
          assert.equal(planning.isPlanningUnavailableError(err), true);
          assert.equal(err.statusCode, undefined, 'not an HTTP status: the 401 logout path cannot trigger');
          assert.equal(err.message, planning.PLANNING_UNAVAILABLE_MESSAGE);
          return true;
        },
      );
      assert.deepEqual(seen, [], 'no Planning request (and no JWT) was sent');
      assertSessionKept();
    });
  }

  it('does not send any detail action (reorder/add/remove stop, recalculate, status, delete) while Core is down', async () => {
    useHealth((url) => (url === CORE_HEALTH ? 503 : 200));
    const seen = recordApi((config) => ok(config, {}));
    const actions = [
      () => apiClient.patch('/itineraries/it1/reorder', { stop_ids: ['b', 'a'] }),
      () => apiClient.delete('/itineraries/it1/stops/s1'),
      () => apiClient.post('/itineraries/it1/stops', { restaurant_id: 'r1' }),
      () => apiClient.post('/itineraries/it1/recalculate', { budget: 300000, routing_mode: 'motorbike' }),
      () => apiClient.patch('/itineraries/it1', { status: 'completed' }),
      () => apiClient.delete('/itineraries/it1'),
    ];
    for (const action of actions) {
      await assert.rejects(() => planning.withPlanningReady(action), planning.PlanningUnavailableError);
    }
    assert.deepEqual(seen, []);
    assertSessionKept();
  });

  it('sends GET /itineraries/:id to Planning with the JWT once both services are ready', async () => {
    const healthCalls = useHealth(() => 200);
    const seen = recordApi((config) => ok(config, { _id: 'it1', budget: 250000, stops: [] }));

    const res = await planning.fetchItineraryDetail('it1');
    assert.deepEqual(res, { _id: 'it1', budget: 250000, stops: [] });
    assert.deepEqual(healthCalls.slice().sort(), [CORE_HEALTH, PLANNING_HEALTH].sort());
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, 'get');
    assert.equal(seen[0].url, '/itineraries/it1');
    assert.equal(seen[0].baseURL, PLANNING_API_BASE_URL);
    assert.equal(seen[0].auth, 'Bearer user-jwt');
    assertSessionKept();
  });

  it('"Thử lại" (force) re-checks both services and loads the detail once they wake up', async () => {
    let coreAwake = false;
    useHealth((url) => (url === CORE_HEALTH && !coreAwake ? 503 : 200));
    const seen = recordApi((config) => ok(config, { _id: 'it1' }));

    await assert.rejects(() => planning.fetchItineraryDetail('it1'), planning.PlanningUnavailableError);
    assert.equal(seen.length, 0);

    coreAwake = true;
    assert.deepEqual(await planning.fetchItineraryDetail('it1', { force: true }), { _id: 'it1' });
    assert.equal(seen.length, 1);
    assertSessionKept();
  });

  it('a connection error on the detail GET (no HTTP response) does not clear the session', async () => {
    useHealth(() => 200);
    const seen = recordApi((config) => {
      throw new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED', config, {});
    });

    await assert.rejects(() => planning.fetchItineraryDetail('it1'), (err) => {
      assert.equal(err.statusCode, undefined);
      return true;
    });
    assert.equal(seen.length, 2, 'GET retried once, then surfaced');
    assertSessionKept();
  });

  after(() => {
    apiClient.defaults.adapter = originalAdapter;
    setUnauthorizedHandler(null);
  });
});

describe('Core/Planning routing is unchanged', () => {
  beforeEach(() => {
    transientRetryConfig.backoffMs = 0;
  });

  it('resolves both base URLs from the two EXPO_PUBLIC variables', () => {
    assert.equal(API_BASE_URL, 'https://core.test.invalid/api/v1');
    assert.equal(PLANNING_API_BASE_URL, 'https://planning.test.invalid/api/v1');
  });

  it('classifies itinerary paths as Planning and everything else as Core', () => {
    assert.equal(resolveServiceForPath('/itineraries'), 'planning');
    assert.equal(resolveServiceForPath('/itineraries/generate'), 'planning');
    assert.equal(resolveServiceForPath('/itineraries/abc/stops/s1'), 'planning');
    assert.equal(resolveServiceForPath('/api/v1/itineraries?x=1'), 'planning');
    assert.equal(resolveServiceForPath('/restaurants'), 'core');
    assert.equal(resolveServiceForPath('/auth/profile'), 'core');
    assert.equal(resolveServiceForPath('/itineraries-archive'), 'core');
  });

  it('sends itinerary requests to Planning and other requests to Core', async () => {
    const seen = [];
    const original = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      seen.push(`${config.baseURL}${config.url}`);
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config, request: {} };
    };
    try {
      await apiClient.get('/itineraries');
      await apiClient.get('/api/v1/itineraries/abc');
      await apiClient.get('/restaurants?limit=8');
      await apiClient.get('/auth/profile');
    } finally {
      apiClient.defaults.adapter = original;
    }
    assert.deepEqual(seen, [
      'https://planning.test.invalid/api/v1/itineraries',
      'https://planning.test.invalid/api/v1/itineraries/abc',
      'https://core.test.invalid/api/v1/restaurants?limit=8',
      'https://core.test.invalid/api/v1/auth/profile',
    ]);
  });
});

describe('Preview publish guard (scripts/public-api-env.js)', () => {
  const render = {
    EXPO_PUBLIC_API_URL: 'https://gastrowise-core.onrender.com/api/v1',
    EXPO_PUBLIC_PLANNING_API_URL: 'https://gastrowise-planning.onrender.com/api/v1',
  };

  it('is inactive for local dev and the CI export (localhost allowed there)', () => {
    assert.deepEqual(validatePublicApiEnv({ EXPO_PUBLIC_API_URL: 'http://127.0.0.1:8080/api/v1', CI: 'true' }), {
      enforced: false,
      errors: [],
    });
    assert.equal(validatePublicApiEnv({}).enforced, false);
  });

  it('accepts the Render HTTPS URLs for EAS-managed exports', () => {
    assert.deepEqual(validatePublicApiEnv({ EXPO_NO_DOTENV: '1', ...render }), { enforced: true, errors: [] });
    assert.deepEqual(validatePublicApiEnv({ EAS_BUILD: 'true', ...render }), { enforced: true, errors: [] });
  });

  it('rejects missing, http, localhost and LAN URLs for EAS-managed exports', () => {
    const missing = validatePublicApiEnv({ EXPO_NO_DOTENV: '1' });
    assert.equal(missing.errors.length, 2);

    const local = validatePublicApiEnv({
      EXPO_NO_DOTENV: '1',
      EXPO_PUBLIC_API_URL: 'http://192.168.1.42:8080/api/v1',
      EXPO_PUBLIC_PLANNING_API_URL: 'https://localhost/api/v1',
    });
    assert.ok(local.errors.some((e) => e.includes('https://')));
    assert.ok(local.errors.some((e) => e.includes('192.168.1.42')));
    assert.ok(local.errors.some((e) => e.includes('localhost')));

    assert.equal(validatePublicApiEnv({ EXPO_NO_DOTENV: '1', GASTROWISE_ALLOW_LOCAL_API: '1' }).enforced, false);
  });

  it('classifies loopback, private, link-local and emulator hosts as local', () => {
    for (const host of ['localhost', '127.0.0.1', '10.0.2.2', '192.168.0.10', '172.20.1.1', '169.254.1.1', '100.100.1.1', '::1', 'mac.local']) {
      assert.equal(isLocalOrPrivateHost(host), true, host);
    }
    for (const host of ['gastrowise-core.onrender.com', '8.8.8.8', '172.32.0.1', 'fcbarcelona.com']) {
      assert.equal(isLocalOrPrivateHost(host), false, host);
    }
  });

  // eas-cli evaluates app.config.js with EXPO_NO_DOTENV=1 for `eas env:list` / `eas env:create`,
  // before the EAS variables exist: the guard must not run there, only when Metro bundles.
  it('runs in metro.config.js (bundling) and not in app.config.js (eas env:* commands)', () => {
    const keys = ['EXPO_NO_DOTENV', 'EAS_BUILD', 'GASTROWISE_ALLOW_LOCAL_API', 'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_PLANNING_API_URL'];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    const metroPath = require.resolve('../../../metro.config.js');
    try {
      for (const k of keys) delete process.env[k];
      process.env.EXPO_NO_DOTENV = '1';

      const appConfig = require('../../../app.config.js');
      const input = { name: 'GastroWise', slug: 'gastrowise-mobile' };
      assert.deepEqual(appConfig({ config: input }), input);

      delete require.cache[metroPath];
      assert.throws(() => require(metroPath), /Refusing to export/);

      process.env.EXPO_PUBLIC_API_URL = 'https://core.example.test/api/v1';
      process.env.EXPO_PUBLIC_PLANNING_API_URL = 'https://planning.example.test/api/v1';
      delete require.cache[metroPath];
      assert.doesNotThrow(() => require(metroPath));
    } finally {
      delete require.cache[metroPath];
      for (const k of keys) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    }
  });
});
