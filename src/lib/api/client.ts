import axios from 'axios';
import { API_BASE_URL, PLANNING_API_BASE_URL, STORAGE_KEYS } from '../../constants';
import { deleteStorageItem, getStorageItem } from '../storage/authStorage';
import { markServiceReachable, type BackendService } from './warmup';

type UnauthorizedHandler = () => void | Promise<void>;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

export async function clearPersistedAuthSession(): Promise<void> {
  try {
    await deleteStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
    await deleteStorageItem(STORAGE_KEYS.USER_INFO);
  } catch (e) {
    console.log('Lỗi xóa token phiên:', e);
  }
}

export const DEFAULT_API_TIMEOUT_MS = 15000;
export const RECOMMENDATION_API_TIMEOUT_MS = 20000;
export const AI_OPERATION_TIMEOUT_MS = 30000;

export function normalizeEndpointPath(url?: string): string {
  if (!url || typeof url !== 'string') return '';
  let normalized = url.trim().replace(/\/{2,}/g, '/');
  if (normalized === '/api/v1' || normalized === '/api/v1/') {
    return '/';
  }
  if (normalized.startsWith('/api/v1/')) {
    normalized = normalized.slice('/api/v1'.length);
  }
  return normalized;
}

/**
 * Selects an appropriate timeout per endpoint class without bloating ordinary calls:
 * - AI chat, itinerary generation, and TSPTW recalculation: 30s (matches Nginx proxy_read_timeout)
 * - Weather & personalized recommendations: 20s
 * - Ordinary discovery, auth, profile, and CRUD endpoints: 15s
 */
export function resolveRequestTimeout(url?: string, explicitTimeout?: number): number {
  if (
    typeof explicitTimeout === 'number' &&
    explicitTimeout > 0 &&
    explicitTimeout !== DEFAULT_API_TIMEOUT_MS
  ) {
    return explicitTimeout;
  }

  const path = normalizeEndpointPath(url).split('?')[0].toLowerCase();
  if (
    path.includes('/restaurants/chat') ||
    path.includes('/itineraries/generate') ||
    /\/itineraries\/[^/]+\/recalculate$/.test(path)
  ) {
    return AI_OPERATION_TIMEOUT_MS;
  }

  if (
    path.includes('/restaurants/weather-recommend') ||
    path.includes('/restaurants/recommended')
  ) {
    return RECOMMENDATION_API_TIMEOUT_MS;
  }

  return DEFAULT_API_TIMEOUT_MS;
}

/** Methods safe to repeat: reading never creates or changes data on the server. */
const RETRYABLE_METHODS = new Set(['get', 'head']);

/** Max automatic retries per request (cold start / transient network only). */
export const MAX_TRANSIENT_RETRIES = 1;

/** Short pause before the single retry; tests set it to 0. */
export const transientRetryConfig = { backoffMs: 800 };

type RetryableConfig = { method?: string; __gwRetryCount?: number };

/**
 * A request is retried only when ALL hold:
 * - it is a GET/HEAD (POST/PUT/PATCH/DELETE are never replayed: generate itinerary,
 *   AI chat, image upload, review, favorite, auth… must not run twice);
 * - no HTTP response came back (timeout or connection error). Any status code,
 *   including 401/403/404/4xx validation and 5xx, is a real answer and is not retried;
 * - the request was not cancelled and has not been retried already.
 */
export function shouldRetryTransientError(error: unknown): boolean {
  const err = error as {
    code?: string;
    message?: string;
    response?: unknown;
    config?: RetryableConfig;
  } | null;
  if (!err?.config) return false;
  if (err.response) return false;

  const method = String(err.config.method || 'get').toLowerCase();
  if (!RETRYABLE_METHODS.has(method)) return false;
  if ((err.config.__gwRetryCount ?? 0) >= MAX_TRANSIENT_RETRIES) return false;

  const code = String(err.code || '').toUpperCase();
  if (code === 'ERR_CANCELED') return false;

  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'ECONNABORTED' ||
    code === 'ETIMEDOUT' ||
    code === 'ERR_NETWORK' ||
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    msg.includes('timeout') ||
    msg.includes('network error')
  );
}

/** Which deployed service a (normalized) request path belongs to. */
export function resolveServiceForPath(url?: string): BackendService {
  const path = normalizeEndpointPath(url).split('?')[0];
  return path === '/itineraries' || path.startsWith('/itineraries/') ? 'planning' : 'core';
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: DEFAULT_API_TIMEOUT_MS,
});

// Interceptor: Chuẩn hóa path, áp dụng timeout theo endpoint & đính kèm Bearer Token
apiClient.interceptors.request.use(
  async (config) => {
    if (typeof config.url === 'string' && !/^https?:\/\//i.test(config.url)) {
      config.url = normalizeEndpointPath(config.url);
      if (resolveServiceForPath(config.url) === 'planning') {
        config.baseURL = PLANNING_API_BASE_URL;
      }
    }
    config.timeout = resolveRequestTimeout(config.url, config.timeout);

    try {
      const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      console.log('Lỗi đọc Token từ Storage:', error);
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Interceptor: Bắt lỗi Response & xử lý 401 Unauthorized fail-closed
apiClient.interceptors.response.use(
  (response) => {
    if (!/^https?:\/\//i.test(String(response.config?.url || ''))) {
      markServiceReachable(resolveServiceForPath(response.config?.url));
    }
    return response.data;
  },
  async (error) => {
    if (error?.response && !/^https?:\/\//i.test(String(error.config?.url || ''))) {
      // Any HTTP answer (even 4xx/5xx) proves the host is awake.
      markServiceReachable(resolveServiceForPath(error.config?.url));
    }

    if (shouldRetryTransientError(error)) {
      const config = error.config as typeof error.config & RetryableConfig;
      config.__gwRetryCount = (config.__gwRetryCount ?? 0) + 1;
      if (transientRetryConfig.backoffMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, transientRetryConfig.backoffMs));
      }
      return apiClient.request(config);
    }

    const rawMessage = error.response?.data?.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage.join(', ')
      : rawMessage || error.message || 'Không thể kết nối tới máy chủ GastroWise';

    const customError = {
      ...(typeof error.response?.data === 'object' && error.response?.data ? error.response.data : {}),
      statusCode: error.response?.status,
      message,
    };

    const requestUrl = String(error?.config?.url || '');
    const isAuthAttempt = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (error.response?.status === 401 && !isAuthAttempt) {
      await clearPersistedAuthSession();
      if (unauthorizedHandler) {
        try {
          await unauthorizedHandler();
        } catch {
          // Ignore UI callback failures during cleanup
        }
      }
    }

    return Promise.reject(customError);
  },
);
