import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';

const require = createRequire(import.meta.url);

// Mock React Native Platform & Expo SecureStore cleanly before importing compiled Mobile modules
const mockSecureStoreMap = new Map();
const mockPlatform = { OS: 'ios' };

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return { Platform: mockPlatform };
  }
  if (request === 'expo-secure-store') {
    return {
      getItemAsync: async (key) =>
        mockSecureStoreMap.has(key) ? mockSecureStoreMap.get(key) : null,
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

const { resolveGatewayBaseUrl, DEFAULT_ANDROID_GATEWAY_URL, DEFAULT_LOCAL_GATEWAY_URL, STORAGE_KEYS } =
  require('../../../.temp/test-dist/constants/index.js');
const { getStorageItem, setStorageItem, deleteStorageItem } =
  require('../../../.temp/test-dist/lib/storage/authStorage.js');
const { apiClient } =
  require('../../../.temp/test-dist/lib/api/client.js');
const { useAuthStore, deriveUsernameFromInput, normalizeAuthUser } =
  require('../../../.temp/test-dist/store/authStore.js');
const { buildMobileItineraryPayload } =
  require('../../../.temp/test-dist/lib/itinerary/payload.js');

describe('Mobile Gateway URL Resolution', () => {
  it('routes Android emulator, iOS simulator, Web, and physical devices through /api/v1 on port 8080', () => {
    assert.equal(resolveGatewayBaseUrl('', 'android'), DEFAULT_ANDROID_GATEWAY_URL);
    assert.equal(resolveGatewayBaseUrl('', 'android'), 'http://10.0.2.2:8080/api/v1');

    assert.equal(resolveGatewayBaseUrl('', 'ios'), DEFAULT_LOCAL_GATEWAY_URL);
    assert.equal(resolveGatewayBaseUrl('', 'web'), 'http://127.0.0.1:8080/api/v1');

    assert.equal(
      resolveGatewayBaseUrl('http://192.168.1.42:8080', 'ios'),
      'http://192.168.1.42:8080/api/v1',
    );
    assert.equal(
      resolveGatewayBaseUrl('https://staging-gateway.example.com/api/v1/', 'android'),
      'https://staging-gateway.example.com/api/v1',
    );
  });
});

describe('Cross-Platform Auth Storage (Native SecureStore & Web localStorage Fallback)', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    mockPlatform.OS = 'ios';
    mockSecureStoreMap.clear();
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  });

  it('uses SecureStore on iOS/Android and window.localStorage on Expo Web', async () => {
    mockPlatform.OS = 'ios';
    await setStorageItem(STORAGE_KEYS.ACCESS_TOKEN, 'native-jwt');
    assert.equal(mockSecureStoreMap.get(STORAGE_KEYS.ACCESS_TOKEN), 'native-jwt');
    assert.equal(await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN), 'native-jwt');
    await deleteStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
    assert.equal(await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN), null);

    const webMap = new Map();
    globalThis.window = {
      localStorage: {
        getItem: (k) => (webMap.has(k) ? webMap.get(k) : null),
        setItem: (k, v) => webMap.set(k, v),
        removeItem: (k) => webMap.delete(k),
      },
    };
    mockPlatform.OS = 'web';

    await setStorageItem(STORAGE_KEYS.ACCESS_TOKEN, 'web-jwt');
    assert.equal(webMap.get(STORAGE_KEYS.ACCESS_TOKEN), 'web-jwt');
    assert.equal(await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN), 'web-jwt');
    await deleteStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
    assert.equal(await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN), null);
  });
});

describe('Mobile Registration, User Normalization, Itinerary, Expiry & Fail-Closed Logout', () => {
  const originalAdapter = apiClient.defaults.adapter;

  afterEach(async () => {
    apiClient.defaults.adapter = originalAdapter;
    mockPlatform.OS = 'ios';
    mockSecureStoreMap.clear();
    useAuthStore.setState({
      user: null,
      token: null,
      isLoading: false,
      isInitialized: false,
      authRedirectReason: null,
    });
  });

  it('derives valid usernames and normalizes backend user fields cleanly', () => {
    assert.equal(deriveUsernameFromInput('minh@example.com', 'Nguyễn Văn Minh'), 'nguyen_van_minh');
    assert.equal(deriveUsernameFromInput('ngoc@example.com', ''), 'ngoc');

    const user = normalizeAuthUser({
      _id: 'u123',
      email: 'ngoc@example.com',
      firstName: 'Ngoc',
      lastName: 'Tran',
      username: 'ngoctran',
    });
    assert.equal(user.name, 'Ngoc Tran');
    assert.equal(user.username, 'ngoctran');
  });

  it('sends canonical RegisterDto { username, email, password } on registration', async () => {
    let sentUrl = '';
    let sentBody;

    apiClient.defaults.adapter = async (config) => {
      sentUrl = String(config.url);
      sentBody = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      return {
        status: 201,
        statusText: 'Created',
        headers: {},
        config,
        data: {
          accessToken: 'reg-jwt',
          user: { _id: 'u1', email: 'm12@gastrowise.test', username: 'minh_le', role: 'user' },
        },
      };
    };

    await useAuthStore.getState().register({
      name: 'Minh Lê',
      email: 'm12@gastrowise.test',
      phone: '0901234567',
      password: 'Password123!',
    });

    assert.equal(sentUrl, '/auth/register');
    assert.deepEqual(sentBody, {
      username: 'minh_le',
      email: 'm12@gastrowise.test',
      password: 'Password123!',
    });
    assert.equal(useAuthStore.getState().token, 'reg-jwt');
    assert.equal(useAuthStore.getState().user?.name, 'minh_le');
  });

  it('clears persisted storage and Zustand auth state on 401 token expiration', async () => {
    await useAuthStore.getState().setAuth({ _id: 'u2', email: 'e@t.com', username: 'tester' }, 'expired-tok');

    apiClient.defaults.adapter = async (config) => {
      const err = new Error('Unauthorized');
      err.config = config;
      err.response = {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: { message: 'Token expired' },
      };
      throw err;
    };

    await assert.rejects(() => apiClient.get('/auth/profile'));

    assert.equal(useAuthStore.getState().token, null);
    assert.equal(useAuthStore.getState().user, null);
    assert.equal(useAuthStore.getState().authRedirectReason, 'expired');
    assert.equal(await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN), null);
  });

  it('clears local Mobile session even if POST /auth/logout fails', async () => {
    await useAuthStore.getState().setAuth({ _id: 'u3', email: 'u3@t.com', username: 'user3' }, 'active-tok');

    apiClient.defaults.adapter = async (config) => {
      const err = new Error('Gateway unavailable');
      err.config = config;
      err.response = {
        status: 500,
        statusText: 'Internal Server Error',
        headers: {},
        config,
        data: { message: 'Logout backend error' },
      };
      throw err;
    };

    await useAuthStore.getState().logout();

    assert.equal(useAuthStore.getState().token, null);
    assert.equal(useAuthStore.getState().user, null);
    assert.equal(await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN), null);
  });

  it('builds canonical GenerateItineraryDto with HH:MM start_time/end_time and desired_stops', () => {
    const payload = buildMobileItineraryPayload({
      prompt: '  Lẩu nướng Thủ Đức  ',
      budget: 500000,
      selectedStops: 4,
      routingMode: 'car',
      selectedTimeLabel: 'Buổi Tối (18:00 - 21:30)',
    });

    assert.deepEqual(payload, {
      prompt: 'Lẩu nướng Thủ Đức',
      budget: 500000,
      start_time: '18:00',
      end_time: '21:30',
      desired_stops: 4,
      routing_mode: 'car',
      lat: 10.8354,
      lng: 106.666,
    });
  });
});
