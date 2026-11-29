import { create } from 'zustand';
import { apiClient, clearPersistedAuthSession, setUnauthorizedHandler } from '../lib/api/client';
import { getStorageItem, setStorageItem } from '../lib/storage/authStorage';
import { STORAGE_KEYS } from '../constants';

export interface User {
  _id: string;
  id?: string;
  email: string;
  username?: string;
  name: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  avatar?: string;
  picture?: string;
  phone?: string;
  role: string;
  status?: string;
  twoFactorEnabled?: boolean;
}

export function normalizeAuthUser(raw: any): User {
  const fullName =
    raw?.fullName ||
    raw?.name ||
    [raw?.firstName, raw?.lastName].filter(Boolean).join(' ').trim() ||
    raw?.username ||
    raw?.email ||
    'Người dùng GastroWise';

  return {
    ...raw,
    _id: String(raw?._id || raw?.id || ''),
    id: raw?.id || raw?._id,
    email: raw?.email || '',
    username: raw?.username,
    name: fullName,
    fullName,
    avatar: raw?.avatar || raw?.picture,
    role: raw?.role || 'user',
  };
}

export function deriveUsernameFromInput(email: string, name?: string): string {
  const baseSource = (name && name.trim()) || email.split('@')[0] || 'user';
  const sanitized = baseSource
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return sanitized.length >= 3 ? sanitized : `user_${Date.now().toString().slice(-6)}`;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isInitialized: boolean;
  authRedirectReason: 'expired' | null;

  setAuth: (user: any, token: string) => Promise<void>;
  clearSession: (reason?: 'expired' | null) => Promise<void>;
  clearAuthRedirectReason: () => void;
  login: (credentials: { email: string; password: string }) => Promise<any>;
  register: (payload: {
    username?: string;
    name?: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<any>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  isLoading: false,
  isInitialized: false,
  authRedirectReason: null,

  setAuth: async (rawUser, token) => {
    const user = normalizeAuthUser(rawUser);
    try {
      await setStorageItem(STORAGE_KEYS.ACCESS_TOKEN, token);
      await setStorageItem(STORAGE_KEYS.USER_INFO, JSON.stringify(user));
    } catch (e) {
      console.error('Lỗi lưu Auth Storage:', e);
    }
    set({ user, token, authRedirectReason: null, isInitialized: true });
  },

  clearSession: async (reason = null) => {
    await clearPersistedAuthSession();
    set({
      user: null,
      token: null,
      isInitialized: true,
      authRedirectReason: reason,
    });
  },

  clearAuthRedirectReason: () => set({ authRedirectReason: null }),

  login: async ({ email, password }) => {
    set({ isLoading: true });
    try {
      const res: any = await apiClient.post('/auth/login', { email, password });
      const token = res?.accessToken || res?.token;
      const user = res?.user;

      if (token && user) {
        await get().setAuth(user, token);
      }

      set({ isLoading: false });
      return res;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  register: async ({ username, name, email, password }) => {
    set({ isLoading: true });
    try {
      const resolvedUsername =
        username?.trim() || deriveUsernameFromInput(email, name);
      const res: any = await apiClient.post('/auth/register', {
        username: resolvedUsername,
        email: email.trim(),
        password,
      });
      const token = res?.accessToken || res?.token;
      const user = res?.user;

      if (token && user) {
        await get().setAuth(user, token);
      }

      set({ isLoading: false });
      return res;
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    try {
      const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (token) {
        await apiClient.post('/auth/logout');
      }
    } catch {
      // Best-effort token revocation; always clear local session fail-closed
    } finally {
      await get().clearSession(null);
    }
  },

  checkAuth: async () => {
    try {
      const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (!token) {
        set({ user: null, token: null, isInitialized: true });
        return;
      }

      const profileRes: any = await apiClient.get('/auth/profile');
      const profile = normalizeAuthUser(profileRes?.data || profileRes);
      await setStorageItem(STORAGE_KEYS.USER_INFO, JSON.stringify(profile));
      set({ user: profile, token, isInitialized: true, authRedirectReason: null });
    } catch (err: any) {
      if (err?.statusCode === 401 || err?.statusCode === 403) {
        await get().clearSession('expired');
        return;
      }
      // Network/offline fallback: hydrate cached user ONLY if token still present
      try {
        const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
        const userJson = await getStorageItem(STORAGE_KEYS.USER_INFO);
        if (token && userJson) {
          set({
            user: normalizeAuthUser(JSON.parse(userJson)),
            token,
            isInitialized: true,
          });
          return;
        }
      } catch {
        // Ignore parse error
      }
      await get().clearSession(null);
    }
  },
}));

setUnauthorizedHandler(() => {
  return useAuthStore.getState().clearSession('expired');
});
