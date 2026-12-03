import axios from 'axios';
import { API_BASE_URL, PLANNING_API_BASE_URL, STORAGE_KEYS } from '../../constants';
import { deleteStorageItem, getStorageItem } from '../storage/authStorage';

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
      if (config.url === '/itineraries' || config.url.startsWith('/itineraries/')) {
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
  (response) => response.data,
  async (error) => {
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
