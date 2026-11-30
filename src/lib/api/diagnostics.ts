import axios from 'axios';
import { API_BASE_URL } from '../../constants';

export type ConnectivityErrorCategory = 'timeout' | 'network' | 'auth' | 'http' | 'unknown';

export interface ClassifiedConnectivityError {
  category: ConnectivityErrorCategory;
  statusCode?: number;
  message: string;
  troubleshootingSteps: string[];
}

export interface GatewayDiagnosticsResult {
  enabled: boolean;
  ok: boolean;
  apiBaseUrl: string;
  healthUrl: string;
  statusCode?: number;
  latencyMs: number;
  category?: ConnectivityErrorCategory;
  message: string;
  troubleshootingSteps: string[];
}

export interface GatewayDiagnosticsOptions {
  baseUrl?: string;
  timeoutMs?: number;
  isDev?: boolean;
  fetcher?: (url: string, timeoutMs: number) => Promise<{ status: number; data?: unknown }>;
}

function defaultIsDev(): boolean {
  if (typeof __DEV__ !== 'undefined') {
    return Boolean(__DEV__);
  }
  return process.env.NODE_ENV !== 'production';
}

export function deriveGatewayHealthUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  const root = clean.endsWith('/api/v1') ? clean.slice(0, -'/api/v1'.length) : clean;
  return `${root}/health`;
}

export function classifyConnectivityError(error: unknown): ClassifiedConnectivityError {
  const err = error as {
    code?: string;
    message?: string;
    statusCode?: number;
    response?: { status?: number; data?: { message?: unknown } };
    request?: unknown;
  } | null;

  const statusCode = err?.response?.status ?? err?.statusCode;
  const rawMsg =
    (typeof err?.response?.data?.message === 'string' ? err.response.data.message : undefined) ||
    err?.message ||
    'Unknown connectivity error';
  const lowerMsg = rawMsg.toLowerCase();
  const code = String(err?.code || '').toUpperCase();

  if (statusCode === 401 || statusCode === 403) {
    return {
      category: 'auth',
      statusCode,
      message: `Authentication or authorization failed (HTTP ${statusCode}): ${rawMsg}`,
      troubleshootingSteps: [
        'Sign in again to obtain a fresh access token, or verify the endpoint allows unauthenticated access.',
        'If testing from Web/CORS, ensure the client origin is listed in Gateway ALLOWED_ORIGINS.',
      ],
    };
  }

  if (typeof statusCode === 'number' && statusCode >= 400) {
    return {
      category: 'http',
      statusCode,
      message: `Gateway or upstream returned HTTP ${statusCode}: ${rawMsg}`,
      troubleshootingSteps: [
        'Verify Docker containers (nginx-gateway, core-service, planning-service) are healthy.',
        'Check Gateway logs with: docker logs --tail 50 gastrowise-nginx-gateway.',
      ],
    };
  }

  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || lowerMsg.includes('timeout')) {
    return {
      category: 'timeout',
      message: `Connection timed out reaching Gateway (${rawMsg})`,
      troubleshootingSteps: [
        'Verify EXPO_PUBLIC_API_URL in .env matches the current MacBook LAN IP (or 127.0.0.1 / 10.0.2.2 for simulators).',
        'Restart Metro with cache cleared: npx expo start --clear.',
        'On physical iPhone, enable Settings -> Privacy & Security -> Local Network -> Expo Go.',
        'Test http://<MAC_LAN_IP>:8080/health in iPhone Safari to rule out Wi-Fi Client Isolation.',
      ],
    };
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EHOSTUNREACH' ||
    code === 'ERR_NETWORK' ||
    lowerMsg.includes('network error') ||
    (err?.request !== undefined && err?.response === undefined)
  ) {
    return {
      category: 'network',
      message: `Network unreachable or connection refused (${rawMsg})`,
      troubleshootingSteps: [
        'Confirm Nginx Gateway is running and bound to host port 8080 (docker ps).',
        'Ensure physical device and MacBook are on the same Wi-Fi network without Client Isolation.',
        'Confirm macOS firewall is not blocking incoming connections on port 8080.',
      ],
    };
  }

  return {
    category: 'unknown',
    message: rawMsg,
    troubleshootingSteps: [
      'Inspect EXPO_PUBLIC_API_URL in .env and restart Metro with npx expo start --clear.',
    ],
  };
}

/**
 * Development-only Gateway connectivity probe.
 * Disabled in production builds to avoid exposing internal topology details.
 */
export async function runGatewayDiagnostics(
  options: GatewayDiagnosticsOptions = {},
): Promise<GatewayDiagnosticsResult> {
  const isDev = options.isDev ?? defaultIsDev();
  const apiBaseUrl = options.baseUrl ?? API_BASE_URL;
  const healthUrl = deriveGatewayHealthUrl(apiBaseUrl);

  if (!isDev) {
    return {
      enabled: false,
      ok: false,
      apiBaseUrl: '',
      healthUrl: '',
      latencyMs: 0,
      message: 'Connectivity diagnostics are disabled in production builds.',
      troubleshootingSteps: [],
    };
  }

  const timeoutMs = options.timeoutMs ?? 5000;
  const fetcher =
    options.fetcher ??
    ((url: string, timeout: number) => axios.get(url, { timeout }));

  const startedAt = Date.now();
  try {
    const res = await fetcher(healthUrl, timeoutMs);
    const latencyMs = Date.now() - startedAt;
    return {
      enabled: true,
      ok: res.status >= 200 && res.status < 300,
      apiBaseUrl,
      healthUrl,
      statusCode: res.status,
      latencyMs,
      message: `Gateway reachable (HTTP ${res.status}) in ${latencyMs}ms`,
      troubleshootingSteps: [],
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const classified = classifyConnectivityError(error);
    return {
      enabled: true,
      ok: false,
      apiBaseUrl,
      healthUrl,
      statusCode: classified.statusCode,
      latencyMs,
      category: classified.category,
      message: classified.message,
      troubleshootingSteps: classified.troubleshootingSteps,
    };
  }
}
