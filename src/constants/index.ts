import { Platform } from 'react-native';

export const DEFAULT_ANDROID_GATEWAY_URL = 'http://10.0.2.2:8080/api/v1';
export const DEFAULT_LOCAL_GATEWAY_URL = 'http://127.0.0.1:8080/api/v1';
const API_PREFIX = '/api/v1';

function isDevEnvironment(): boolean {
  if (typeof __DEV__ !== 'undefined') {
    return Boolean(__DEV__);
  }
  return process.env.NODE_ENV !== 'production';
}

/**
 * Validates and normalizes the GastroWise API Gateway base URL.
 * - Preserves an explicitly configured URL (never silently falls back to localhost).
 * - Rejects malformed or non-HTTP(S) URLs with a descriptive Error.
 * - Collapses duplicate slashes and duplicate `/api/v1` path segments.
 * - Falls back to platform defaults only when `EXPO_PUBLIC_API_URL` is unset/empty.
 */
function normalizeHttpBaseUrl(trimmed: string, varName: string): string {
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `Invalid ${varName} "${trimmed}". Expected an http:// or https:// Gateway URL (e.g. http://<MAC_LAN_IP>:8080/api/v1).`,
    );
  }

  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
    throw new Error(
      `Invalid ${varName} "${trimmed}". Protocol must be http:// or https:// with a valid host.`,
    );
  }

  let pathname = parsed.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  while (pathname.endsWith(`${API_PREFIX}${API_PREFIX}`)) {
    pathname = pathname.slice(0, -API_PREFIX.length);
  }

  if (!pathname) {
    pathname = API_PREFIX;
  } else if (!pathname.endsWith(API_PREFIX)) {
    pathname = `${pathname}${API_PREFIX}`;
  }

  return `${parsed.origin}${pathname}`;
}

export function resolveGatewayBaseUrl(
  configuredUrl = process.env.EXPO_PUBLIC_API_URL,
  platformOs: string = Platform.OS,
): string {
  const trimmed = typeof configuredUrl === 'string' ? configuredUrl.trim() : '';
  if (trimmed.length > 0) {
    return normalizeHttpBaseUrl(trimmed, 'EXPO_PUBLIC_API_URL');
  }

  const fallback = platformOs === 'android' ? DEFAULT_ANDROID_GATEWAY_URL : DEFAULT_LOCAL_GATEWAY_URL;
  if (isDevEnvironment()) {
    console.info(
      `[GastroWise] EXPO_PUBLIC_API_URL is unset; using ${platformOs} default (${fallback}). Physical devices require http://<MAC_LAN_IP>:8080/api/v1.`,
    );
  }
  return fallback;
}

export function resolvePlanningBaseUrl(
  configuredPlanningUrl = process.env.EXPO_PUBLIC_PLANNING_API_URL,
  fallbackBaseUrl = API_BASE_URL,
): string {
  const trimmed =
    typeof configuredPlanningUrl === 'string' ? configuredPlanningUrl.trim() : '';
  if (trimmed.length > 0) {
    return normalizeHttpBaseUrl(trimmed, 'EXPO_PUBLIC_PLANNING_API_URL');
  }
  return fallbackBaseUrl;
}

// Tự động nhận diện API Base URL tùy thuộc môi trường chạy (Emulator/Simulator/Web/Staging)
export const getBaseUrl = () => resolveGatewayBaseUrl();

export const API_BASE_URL = getBaseUrl();
export const PLANNING_API_BASE_URL = resolvePlanningBaseUrl();

export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'gastrowise_mobile_access_token',
  USER_INFO: 'gastrowise_mobile_user_info',
  REMEMBER_ME: 'gastrowise_mobile_remember_me',
};

export type ColorScale = Record<number, string> & {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950?: string;
};

const primaryScale: ColorScale = {
  50: '#ecfdf5',
  100: '#d1fae5',
  200: '#a7f3d0',
  300: '#6ee7b7',
  400: '#34d399',
  500: '#10b981',
  600: '#059669',
  700: '#047857',
  800: '#065f46',
  900: '#064e3b',
  950: '#022c22',
};

const slateScale: ColorScale = {
  50: '#f8fafc',
  100: '#f1f5f9',
  200: '#e2e8f0',
  300: '#cbd5e1',
  400: '#94a3b8',
  500: '#64748b',
  600: '#475569',
  700: '#334155',
  800: '#1e293b',
  900: '#0f172a',
  950: '#020617',
};

const emeraldScale: ColorScale = {
  50: '#ecfdf5',
  100: '#d1fae5',
  200: '#a7f3d0',
  300: '#6ee7b7',
  400: '#34d399',
  500: '#10b981',
  600: '#059669',
  700: '#047857',
  800: '#065f46',
  900: '#064e3b',
};

const roseScale: ColorScale = {
  50: '#fff1f2',
  100: '#ffe4e6',
  200: '#fecdd3',
  300: '#fda4af',
  400: '#fb7185',
  500: '#f43f5e',
  600: '#e11d48',
  700: '#be123c',
  800: '#9f1239',
  900: '#881337',
};

const amberScale: ColorScale = {
  50: '#fffbeb',
  100: '#fef3c7',
  200: '#fde68a',
  300: '#fcd34d',
  400: '#fbbf24',
  500: '#f59e0b',
  600: '#d97706',
  700: '#b45309',
  800: '#92400e',
  900: '#78350f',
};

export const COLORS = {
  primary: primaryScale,
  slate: slateScale,
  emerald: emeraldScale,
  rose: roseScale,
  amber: amberScale,
};
