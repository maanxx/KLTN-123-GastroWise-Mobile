import axios from 'axios';
import { API_BASE_URL, STORAGE_KEYS } from '../../constants';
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

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Interceptor: Đính kèm Authorization Bearer Token từ SecureStore / Web localStorage
apiClient.interceptors.request.use(
  async (config) => {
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
