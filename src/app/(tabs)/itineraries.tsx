import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Route, Plus, MapPin, Sparkles, Navigation, Clock, Leaf, ChevronRight } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../../lib/api/client';
import { ensurePlanningReady, useBackendStatusStore } from '../../lib/api/warmup';
import { COLORS } from '../../constants';

export default function ItinerariesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [itineraries, setItineraries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const planningStatus = useBackendStatusStore((state) => state.services.planning.status);

  useEffect(() => {
    fetchItineraries();
  }, []);

  const fetchItineraries = async (options: { forceHealthCheck?: boolean } = {}) => {
    try {
      setIsLoading(true);
      setLoadError(null);
      // Planning is a separate Render service that may still be asleep, and it
      // authenticates every request through Core: wait for both (bounded, shared
      // with the app-start warm-up) before the 15s list request.
      const planningReady = await ensurePlanningReady({
        force: options.forceHealthCheck,
      });
      if (!planningReady) {
        setItineraries([]);
        setLoadError('Máy chủ lộ trình chưa phản hồi. Vui lòng thử lại sau ít phút.');
        return;
      }
      const res: any = await apiClient.get('/itineraries');
      const data = Array.isArray(res) ? res : res?.data || [];
      setItineraries(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.log('Lỗi lấy danh sách lộ trình:', e);
      setItineraries([]);
      // 401/403 is handled by the global session-expiry flow; other failures get a retry.
      if (e?.statusCode !== 401 && e?.statusCode !== 403) {
        setLoadError(e?.message || 'Không thể tải danh sách lộ trình lúc này.');
      }
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchItineraries();
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      {/* Top Header */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingTop: Math.max(insets.top + 8, 46),
          paddingBottom: 16,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Route size={24} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 22, fontWeight: 'bold', color: COLORS.slate[900] }}>
            Lộ Trình Food Tour
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => router.push('/ai-planner')}
          style={{
            backgroundColor: COLORS.primary[600],
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 12,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Plus size={16} color="#ffffff" style={{ marginRight: 4 }} />
          <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: 'bold' }}>Tạo Mới</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary[600]]} />}
      >
        {/* Banner Create AI Itinerary */}
        <TouchableOpacity
          onPress={() => router.push('/ai-planner')}
          style={{
            backgroundColor: COLORS.slate[900],
            borderRadius: 18,
            padding: 18,
            marginBottom: 20,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor: 'rgba(16, 185, 129, 0.2)',
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 14,
            }}
          >
            <Sparkles size={24} color={COLORS.primary[500]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: 'bold' }}>
              Lên Lộ Trình AI Tự Động
            </Text>
            <Text style={{ color: COLORS.slate[400], fontSize: 12, marginTop: 2 }}>
              Nhập khẩu vị &amp; ngân sách → AI tự động tối ưu hóa đường đi ngắn nhất
            </Text>
          </View>
        </TouchableOpacity>

        {/* List of Itineraries */}
        <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 12 }}>
          Lịch Sử Chuyến Đi Của Bạn
        </Text>

        {isLoading ? (
          <View style={{ alignItems: 'center', marginVertical: 40 }}>
            <ActivityIndicator size="large" color={COLORS.primary[600]} />
            {planningStatus === 'checking' ? (
              <Text style={{ fontSize: 13, color: COLORS.slate[500], marginTop: 12, textAlign: 'center' }}>
                Máy chủ lộ trình đang khởi động...
              </Text>
            ) : null}
          </View>
        ) : loadError ? (
          <View
            style={{
              alignItems: 'center',
              paddingVertical: 32,
              paddingHorizontal: 16,
              backgroundColor: '#fff7ed',
              borderRadius: 16,
              borderWidth: 1,
              borderColor: '#fdba74',
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: 'bold', color: '#9a3412', textAlign: 'center' }}>
              Chưa tải được lộ trình
            </Text>
            <Text style={{ fontSize: 13, color: '#9a3412', textAlign: 'center', marginTop: 6 }}>
              {loadError}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => fetchItineraries({ forceHealthCheck: true })}
              style={{
                marginTop: 14,
                backgroundColor: '#ea580c',
                borderRadius: 12,
                paddingHorizontal: 18,
                paddingVertical: 9,
              }}
            >
              <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: 'bold' }}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        ) : itineraries.length > 0 ? (
          itineraries.map((item) => (
            <TouchableOpacity
              key={item._id || item.id}
              onPress={() => router.push(`/itinerary/${item._id || item.id}`)}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 18,
                padding: 16,
                marginBottom: 16,
                borderWidth: 1,
                borderColor: COLORS.slate[200],
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], flex: 1, marginRight: 8 }}>
                  {item.title || 'Hành trình khám phá ẩm thực'}
                </Text>
                <ChevronRight size={20} color={COLORS.slate[400]} />
              </View>

              <Text style={{ fontSize: 13, color: COLORS.slate[500], marginBottom: 12 }}>
                💬 "{item.prompt || 'Trải nghiệm ẩm thực tự do'}"
              </Text>

              {/* Stops overview */}
              <View style={{ backgroundColor: COLORS.slate[50], padding: 12, borderRadius: 12, marginBottom: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: 'bold', color: COLORS.slate[700], marginBottom: 6 }}>
                  📍 Các điểm dừng ({item.stops?.length || 0} địa điểm):
                </Text>
                {(item.stops || []).map((stop: any, idx: number) => (
                  <Text key={idx} style={{ fontSize: 12, color: COLORS.slate[600], marginBottom: 3 }}>
                    {idx + 1}. {stop.restaurant_name || 'Điểm dừng ẩm thực'}
                  </Text>
                ))}
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                {typeof (item.co2SavedKg ?? item.co2_saved_kg) === 'number' &&
                Number.isFinite(item.co2SavedKg ?? item.co2_saved_kg) &&
                (item.co2SavedKg ?? item.co2_saved_kg) > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.emerald[50], paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>
                    <Leaf size={12} color={COLORS.emerald[600]} style={{ marginRight: 4 }} />
                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: COLORS.emerald[700] }}>
                      Giảm ~{item.co2SavedKg ?? item.co2_saved_kg}kg CO2
                    </Text>
                  </View>
                ) : (
                  <View />
                )}

                {item.budget ? (
                  <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.primary[600] }}>
                    Dự kiến: {item.budget.toLocaleString('vi-VN')}đ
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 40 }}>
            <View
              style={{
                width: 70,
                height: 70,
                borderRadius: 35,
                backgroundColor: COLORS.primary[50],
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <Route size={32} color={COLORS.primary[600]} />
            </View>
            <Text style={{ fontSize: 17, fontWeight: 'bold', color: COLORS.slate[900], textAlign: 'center' }}>
              Chưa có lộ trình Food Tour nào
            </Text>
            <Text style={{ fontSize: 13, color: COLORS.slate[500], textAlign: 'center', marginTop: 6, maxWidth: 280 }}>
              Hãy bấm "Tạo Mới" để AI tự động thiết kế chuyến đi ăn uống tối ưu quãng đường di chuyển cho bạn!
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
