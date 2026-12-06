import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from '../store/authStore';
import { warmUpBackends } from '../lib/api/warmup';
import { BackendStatusBanner } from '../components/BackendStatusBanner';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const authRedirectReason = useAuthStore((state) => state.authRedirectReason);
  const clearAuthRedirectReason = useAuthStore((state) => state.clearAuthRedirectReason);

  useEffect(() => {
    // Wake Core and Planning (separate Render services) in parallel with the auth
    // check; neither blocks rendering, and warm-up runs once per app session.
    void warmUpBackends();
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (authRedirectReason === 'expired') {
      const inAuthGroup = segments[0] === '(auth)';
      clearAuthRedirectReason();
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
    }
  }, [authRedirectReason, clearAuthRedirectReason, router, segments]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#f8fafc' },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack>
      <BackendStatusBanner />
    </SafeAreaProvider>
  );
}
