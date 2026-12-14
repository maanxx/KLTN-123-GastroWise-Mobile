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
const {
  apiClient,
  normalizeEndpointPath,
  resolveRequestTimeout,
  DEFAULT_API_TIMEOUT_MS,
  RECOMMENDATION_API_TIMEOUT_MS,
  AI_OPERATION_TIMEOUT_MS,
} = require('../../../.temp/test-dist/lib/api/client.js');
const {
  classifyConnectivityError,
  deriveGatewayHealthUrl,
  runGatewayDiagnostics,
} = require('../../../.temp/test-dist/lib/api/diagnostics.js');
const { useAuthStore, deriveUsernameFromInput, normalizeAuthUser } =
  require('../../../.temp/test-dist/store/authStore.js');
const { buildMobileItineraryPayload } =
  require('../../../.temp/test-dist/lib/itinerary/payload.js');

describe('Mobile Gateway URL Resolution & Hardening', () => {
  it('routes Android emulator, iOS simulator, Web, and physical devices through /api/v1 on port 8080', () => {
    const prevEnvUrl = process.env.EXPO_PUBLIC_API_URL;
    delete process.env.EXPO_PUBLIC_API_URL;
    try {
      assert.equal(resolveGatewayBaseUrl('', 'android'), DEFAULT_ANDROID_GATEWAY_URL);
      assert.equal(resolveGatewayBaseUrl(undefined, 'android'), 'http://10.0.2.2:8080/api/v1');

      assert.equal(resolveGatewayBaseUrl('', 'ios'), DEFAULT_LOCAL_GATEWAY_URL);
      assert.equal(resolveGatewayBaseUrl(undefined, 'web'), 'http://127.0.0.1:8080/api/v1');

      assert.equal(
        resolveGatewayBaseUrl('http://192.168.1.42:8080', 'ios'),
        'http://192.168.1.42:8080/api/v1',
      );
      assert.equal(
        resolveGatewayBaseUrl('https://staging-gateway.example.com/api/v1///', 'android'),
        'https://staging-gateway.example.com/api/v1',
      );
    } finally {
      if (prevEnvUrl !== undefined) {
        process.env.EXPO_PUBLIC_API_URL = prevEnvUrl;
      }
    }
  });

  it('deduplicates repeated slashes and /api/v1 segments without replacing configured host', () => {
    assert.equal(
      resolveGatewayBaseUrl('http://192.168.1.42:8080///', 'ios'),
      'http://192.168.1.42:8080/api/v1',
    );
    assert.equal(
      resolveGatewayBaseUrl('http://192.168.1.42:8080//api/v1/api/v1/', 'ios'),
      'http://192.168.1.42:8080/api/v1',
    );
    assert.equal(normalizeEndpointPath('/api/v1/restaurants?page=1'), '/restaurants?page=1');
    assert.equal(normalizeEndpointPath('//restaurants//nearby'), '/restaurants/nearby');
  });

  it('rejects malformed or non-HTTP(S) URLs instead of silently falling back to localhost', () => {
    assert.throws(() => resolveGatewayBaseUrl('not-a-url', 'ios'), /Invalid EXPO_PUBLIC_API_URL/);
    assert.throws(() => resolveGatewayBaseUrl('192.168.1.42:8080/api/v1', 'ios'), /Invalid EXPO_PUBLIC_API_URL/);
    assert.throws(() => resolveGatewayBaseUrl('ftp://192.168.1.42:8080/api/v1', 'ios'), /Invalid EXPO_PUBLIC_API_URL/);
    assert.throws(() => resolveGatewayBaseUrl('http://', 'ios'), /Invalid EXPO_PUBLIC_API_URL/);
  });
});

describe('Mobile Tiered Timeout Strategy & Connectivity Diagnostics', () => {
  it('selects appropriate timeouts per endpoint class and preserves explicit overrides', () => {
    assert.equal(resolveRequestTimeout('/restaurants?page=1&limit=10'), DEFAULT_API_TIMEOUT_MS);
    assert.equal(resolveRequestTimeout('/auth/login'), DEFAULT_API_TIMEOUT_MS);
    assert.equal(resolveRequestTimeout('/taste-dna/me'), DEFAULT_API_TIMEOUT_MS);

    assert.equal(resolveRequestTimeout('/restaurants/weather-recommend'), RECOMMENDATION_API_TIMEOUT_MS);
    assert.equal(resolveRequestTimeout('/restaurants/recommended?lat=10.7&lon=106.6'), RECOMMENDATION_API_TIMEOUT_MS);

    assert.equal(resolveRequestTimeout('/restaurants/chat'), AI_OPERATION_TIMEOUT_MS);
    assert.equal(resolveRequestTimeout('/itineraries/generate'), AI_OPERATION_TIMEOUT_MS);
    assert.equal(resolveRequestTimeout('/itineraries/675a123/recalculate'), AI_OPERATION_TIMEOUT_MS);

    assert.equal(resolveRequestTimeout('/restaurants', 45000), 45000);
  });

  it('classifies timeout, network, auth, and HTTP errors accurately', () => {
    const timeoutErr = classifyConnectivityError({ code: 'ECONNABORTED', message: 'timeout of 15000ms exceeded' });
    assert.equal(timeoutErr.category, 'timeout');
    assert.ok(timeoutErr.troubleshootingSteps.some((s) => s.includes('--clear')));

    const networkErr = classifyConnectivityError({ code: 'ERR_NETWORK', message: 'Network Error', request: {} });
    assert.equal(networkErr.category, 'network');

    const authErr = classifyConnectivityError({ response: { status: 401, data: { message: 'Unauthorized' } } });
    assert.equal(authErr.category, 'auth');
    assert.equal(authErr.statusCode, 401);

    const httpErr = classifyConnectivityError({ response: { status: 502, data: { message: 'Bad Gateway' } } });
    assert.equal(httpErr.category, 'http');
    assert.equal(httpErr.statusCode, 502);
  });

  it('probes Gateway /health in dev mode and stays disabled in production mode', async () => {
    assert.equal(deriveGatewayHealthUrl('http://192.168.1.42:8080/api/v1'), 'http://192.168.1.42:8080/health');

    const prodResult = await runGatewayDiagnostics({
      isDev: false,
      baseUrl: 'http://192.168.1.42:8080/api/v1',
    });
    assert.equal(prodResult.enabled, false);
    assert.equal(prodResult.apiBaseUrl, '');

    const devOk = await runGatewayDiagnostics({
      isDev: true,
      baseUrl: 'http://192.168.1.42:8080/api/v1',
      fetcher: async (url) => {
        assert.equal(url, 'http://192.168.1.42:8080/health');
        return { status: 200, data: { status: 'UP' } };
      },
    });
    assert.equal(devOk.enabled, true);
    assert.equal(devOk.ok, true);
    assert.equal(devOk.statusCode, 200);
    assert.equal(typeof devOk.latencyMs, 'number');

    const devFail = await runGatewayDiagnostics({
      isDev: true,
      baseUrl: 'http://192.168.1.42:8080/api/v1',
      fetcher: async () => {
        const err = new Error('timeout of 5000ms exceeded');
        err.code = 'ECONNABORTED';
        throw err;
      },
    });
    assert.equal(devFail.enabled, true);
    assert.equal(devFail.ok, false);
    assert.equal(devFail.category, 'timeout');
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
      lat: 10.85,
      lng: 106.77,
    });

    assert.deepEqual(payload, {
      prompt: 'Lẩu nướng Thủ Đức',
      budget: 500000,
      start_time: '18:00',
      end_time: '21:30',
      desired_stops: 4,
      routing_mode: 'car',
      lat: 10.85,
      lng: 106.77,
    });
  });
});
