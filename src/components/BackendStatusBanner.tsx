import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants';
import { useBackendStatusStore, warmUpBackends } from '../lib/api/warmup';

/** After this long without an answer the copy switches to "server is starting". */
export const SLOW_WAKE_THRESHOLD_MS = 4000;

/**
 * Non-blocking status card for the Core service warm-up. It floats above the tab
 * bar and never covers the whole screen, so cached/offline parts of the app stay
 * usable. Planning status is shown by the itinerary screens themselves.
 */
export function BackendStatusBanner() {
  const insets = useSafeAreaInsets();
  const core = useBackendStatusStore((state) => state.services.core);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (core.status !== 'checking') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [core.status]);

  if (core.status !== 'checking' && core.status !== 'unavailable') {
    return null;
  }

  const isSlow =
    core.status === 'checking' &&
    core.checkStartedAt !== null &&
    now - core.checkStartedAt >= SLOW_WAKE_THRESHOLD_MS;

  const title =
    core.status === 'unavailable'
      ? 'Chưa kết nối được máy chủ GastroWise'
      : isSlow
        ? 'Máy chủ đang khởi động...'
        : 'Đang kết nối máy chủ GastroWise...';

  const subtitle =
    core.status === 'unavailable'
      ? 'Kiểm tra kết nối mạng rồi thử lại.'
      : isSlow
        ? 'Lần mở đầu tiên có thể mất khoảng 30 giây.'
        : null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: Math.max(insets.bottom, 8) + 64,
      }}
    >
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{
          backgroundColor: core.status === 'unavailable' ? '#fff7ed' : COLORS.slate[900],
          borderRadius: 14,
          paddingVertical: 10,
          paddingHorizontal: 14,
          flexDirection: 'row',
          alignItems: 'center',
          borderWidth: core.status === 'unavailable' ? 1 : 0,
          borderColor: '#fdba74',
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 4,
        }}
      >
        {core.status === 'checking' ? (
          <ActivityIndicator size="small" color="#ffffff" style={{ marginRight: 10 }} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: core.status === 'unavailable' ? '#9a3412' : '#ffffff',
              fontSize: 13,
              fontWeight: '700',
            }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={{
                color: core.status === 'unavailable' ? '#9a3412' : COLORS.slate[300],
                fontSize: 12,
                marginTop: 2,
              }}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {core.status === 'unavailable' ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              void warmUpBackends({ force: true });
            }}
            style={{
              marginLeft: 10,
              backgroundColor: '#ea580c',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 7,
            }}
          >
            <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>Thử lại</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
