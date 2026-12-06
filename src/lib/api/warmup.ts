import axios from 'axios';
import { create } from 'zustand';
import { API_BASE_URL, PLANNING_API_BASE_URL } from '../../constants';
import { deriveGatewayHealthUrl } from './diagnostics';

/**
 * Backend warm-up for free-tier hosts (Render) that sleep when idle.
 *
 * Core and Planning are deployed as two independent services, and each one can
 * take ~30s to wake up (measured: Core 32.8s, Planning 28.0s), longer than the
 * ordinary request timeout. On app start we ping both `/health` endpoints in
 * parallel with a bounded budget so the first real request does not time out,
 * and expose a per-service status the UI can show.
 *
 * Rules:
 * - Health checks never go through `apiClient` (no auth header, no retry).
 * - One in-flight check per health URL; screens reuse it instead of re-pinging.
 * - A service seen healthy recently (health or any successful API response) is
 *   not re-checked when the user switches screens.
 */

export type BackendService = 'core' | 'planning';
export type BackendServiceStatus = 'idle' | 'checking' | 'ready' | 'unavailable';

export interface BackendServiceState {
  status: BackendServiceStatus;
  /** Epoch ms when the current check started (status `checking`). */
  checkStartedAt: number | null;
  /** Epoch ms of the last evidence the service was reachable. */
  lastReadyAt: number | null;
  latencyMs: number | null;
  statusCode?: number;
  /** Short machine-readable reason of the last failure (`timeout`, `network`, `http`). */
  failureReason?: string;
}

export interface HealthFetchResult {
  status: number;
}

export type HealthFetcher = (url: string, timeoutMs: number) => Promise<HealthFetchResult>;

export interface WarmupDeps {
  fetcher: HealthFetcher;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  coreBaseUrl: string;
  planningBaseUrl: string;
}

/** Total time one service check may take, across attempts. */
export const WARMUP_BUDGET_MS = 60000;
/** Pause before re-trying a health check that failed fast (e.g. 502 while booting). */
export const WARMUP_RETRY_GAP_MS = 3000;
/** Upper bound on health requests per check, so a dead host is never polled forever. */
export const WARMUP_MAX_ATTEMPTS = 3;
/** A service seen healthy within this window is trusted without a new health call. */
export const READY_TTL_MS = 10 * 60 * 1000;

const defaultDeps: WarmupDeps = {
  fetcher: async (url, timeoutMs) => {
    const res = await axios.get(url, {
      timeout: timeoutMs,
      // Resolve every HTTP status so the caller can tell "server answered 5xx" from "no answer".
      validateStatus: () => true,
    });
    return { status: res.status };
  },
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  coreBaseUrl: API_BASE_URL,
  planningBaseUrl: PLANNING_API_BASE_URL,
};

let deps: WarmupDeps = { ...defaultDeps };

const inFlightByHealthUrl = new Map<string, Promise<HealthCheckOutcome>>();
let warmupPromise: Promise<void> | null = null;

interface HealthCheckOutcome {
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  failureReason?: string;
}

const initialServiceState = (): BackendServiceState => ({
  status: 'idle',
  checkStartedAt: null,
  lastReadyAt: null,
  latencyMs: null,
});

interface BackendStatusState {
  services: Record<BackendService, BackendServiceState>;
}

export const useBackendStatusStore = create<BackendStatusState>(() => ({
  services: {
    core: initialServiceState(),
    planning: initialServiceState(),
  },
}));

function patchService(service: BackendService, patch: Partial<BackendServiceState>) {
  useBackendStatusStore.setState((state) => ({
    services: {
      ...state.services,
      [service]: { ...state.services[service], ...patch },
    },
  }));
}

export function getHealthUrl(service: BackendService): string {
  return deriveGatewayHealthUrl(service === 'planning' ? deps.planningBaseUrl : deps.coreBaseUrl);
}

function classifyFailure(error: unknown): string {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || msg.includes('timeout')) {
    return 'timeout';
  }
  return 'network';
}

async function probeHealth(healthUrl: string): Promise<HealthCheckOutcome> {
  const startedAt = deps.now();
  let last: HealthCheckOutcome = { ok: false, latencyMs: 0, failureReason: 'network' };

  for (let attempt = 1; attempt <= WARMUP_MAX_ATTEMPTS; attempt += 1) {
    const remaining = WARMUP_BUDGET_MS - (deps.now() - startedAt);
    if (remaining <= 0) {
      break;
    }

    try {
      const res = await deps.fetcher(healthUrl, remaining);
      const latencyMs = deps.now() - startedAt;
      if (res.status >= 200 && res.status < 300) {
        return { ok: true, latencyMs, statusCode: res.status };
      }
      last = { ok: false, latencyMs, statusCode: res.status, failureReason: 'http' };
    } catch (error) {
      last = { ok: false, latencyMs: deps.now() - startedAt, failureReason: classifyFailure(error) };
      // A timeout already consumed the remaining budget: do not start another wait.
      if (last.failureReason === 'timeout') {
        break;
      }
    }

    const afterAttempt = WARMUP_BUDGET_MS - (deps.now() - startedAt);
    if (attempt < WARMUP_MAX_ATTEMPTS && afterAttempt > WARMUP_RETRY_GAP_MS) {
      await deps.sleep(WARMUP_RETRY_GAP_MS);
    } else {
      break;
    }
  }

  return last;
}

function sharedProbe(healthUrl: string): Promise<HealthCheckOutcome> {
  const existing = inFlightByHealthUrl.get(healthUrl);
  if (existing) {
    return existing;
  }
  const promise = probeHealth(healthUrl).finally(() => {
    inFlightByHealthUrl.delete(healthUrl);
  });
  inFlightByHealthUrl.set(healthUrl, promise);
  return promise;
}

async function checkService(service: BackendService): Promise<boolean> {
  const startedAt = deps.now();
  patchService(service, { status: 'checking', checkStartedAt: startedAt });

  const outcome = await sharedProbe(getHealthUrl(service));

  if (outcome.ok) {
    patchService(service, {
      status: 'ready',
      checkStartedAt: null,
      lastReadyAt: deps.now(),
      latencyMs: outcome.latencyMs,
      statusCode: outcome.statusCode,
      failureReason: undefined,
    });
    return true;
  }

  patchService(service, {
    status: 'unavailable',
    checkStartedAt: null,
    latencyMs: outcome.latencyMs,
    statusCode: outcome.statusCode,
    failureReason: outcome.failureReason,
  });
  return false;
}

function isFreshlyReady(service: BackendService): boolean {
  const state = useBackendStatusStore.getState().services[service];
  return (
    state.status === 'ready' &&
    state.lastReadyAt !== null &&
    deps.now() - state.lastReadyAt < READY_TTL_MS
  );
}

const pendingServiceChecks = new Map<BackendService, Promise<boolean>>();

function runServiceCheck(service: BackendService): Promise<boolean> {
  const existing = pendingServiceChecks.get(service);
  if (existing) {
    return existing;
  }
  const promise = checkService(service).finally(() => {
    pendingServiceChecks.delete(service);
  });
  pendingServiceChecks.set(service, promise);
  return promise;
}

/**
 * Wakes Core and Planning in parallel. Called once at app start; later calls
 * reuse the same run unless `force` is set (explicit "Thử lại").
 * Never rejects and never blocks longer than the warm-up budget.
 */
export function warmUpBackends(options: { force?: boolean } = {}): Promise<void> {
  if (warmupPromise && !options.force) {
    return warmupPromise;
  }
  warmupPromise = Promise.all([runServiceCheck('core'), runServiceCheck('planning')]).then(
    () => undefined,
  );
  return warmupPromise;
}

/**
 * Resolves `true` when the service is reachable. Uses recent evidence first,
 * then joins an in-flight check, and only then runs one bounded check.
 */
export async function ensureServiceReady(
  service: BackendService,
  options: { force?: boolean } = {},
): Promise<boolean> {
  if (!options.force && isFreshlyReady(service)) {
    return true;
  }
  return runServiceCheck(service);
}

/**
 * Readiness for any Planning request. Planning authenticates every request by
 * calling Core (`/internal/users/:id/auth-status`, 3s timeout) and answers 401
 * when Core does not reply in time, which the app treats as an expired session
 * and logs the user out. So a Planning call is only safe once BOTH services are
 * awake: Core and Planning are checked in parallel (fresh readiness is reused,
 * so this adds no health call when Core answered recently).
 */
export async function ensurePlanningReady(options: { force?: boolean } = {}): Promise<boolean> {
  const [coreReady, planningReady] = await Promise.all([
    ensureServiceReady('core', options),
    ensureServiceReady('planning', options),
  ]);
  return coreReady && planningReady;
}

/** Records that a real API response came back from the service (keeps it "ready" without health calls). */
export function markServiceReachable(service: BackendService): void {
  patchService(service, {
    status: 'ready',
    checkStartedAt: null,
    lastReadyAt: deps.now(),
    failureReason: undefined,
  });
}

/** Test hook: swap timers/fetcher/base URLs and reset all state. */
export function __resetWarmupForTests(overrides: Partial<WarmupDeps> = {}): void {
  deps = { ...defaultDeps, ...overrides };
  inFlightByHealthUrl.clear();
  pendingServiceChecks.clear();
  warmupPromise = null;
  useBackendStatusStore.setState({
    services: { core: initialServiceState(), planning: initialServiceState() },
  });
}
