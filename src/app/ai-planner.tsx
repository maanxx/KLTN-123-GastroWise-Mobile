import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Sparkles, MapPin, DollarSign, Clock, Compass, CheckCircle2, Navigation, Layers } from 'lucide-react-native';
import { apiClient } from '../lib/api/client';
import { ensurePlanningReady } from '../lib/api/warmup';
import { requestCurrentUserLocation } from '../lib/location/userLocation';
import { COLORS } from '../constants';
import {
  buildMobileItineraryPayload,
  MOBILE_TIME_OPTIONS as TIME_OPTIONS,
} from '../lib/itinerary/payload';

const BUDGET_OPTIONS = [
  { label: '150.000đ', value: 150000 },
  { label: '300.000đ', value: 300000 },
  { label: '500.000đ', value: 500000 },
  { label: '1.000.000đ', value: 1000000 },
];

const STOP_OPTIONS = [
  { count: 2, label: '2 Chặng', desc: 'Ăn nhanh gọn' },
  { count: 3, label: '3 Chặng', desc: 'Khai vị - Chính - Tráng miệng' },
  { count: 4, label: '4 Chặng', desc: 'Food Tour đầy đủ' },
  { count: 5, label: '5 Chặng', desc: 'Khám phá chuyên sâu' },
];

const MODE_OPTIONS = [
  { mode: 'motorbike', label: '🛵 Xe máy', desc: 'Nhanh chóng & tiện lợi' },
  { mode: 'car', label: '🚗 Ô tô / Taxi', desc: 'Thoải mái nhóm bạn' },
  { mode: 'walking', label: '🚶 Đi bộ', desc: 'Dạo phố ẩm thực' },
];

const CUISINE_PREFS = ['Món Việt', 'Lẩu & Nướng', 'Hải sản', 'Đồ chay', 'Cafe & Trà sữa', 'Món Á/Âu'];
const DIETARY_PREFS = ['Không cay', 'Ít đường', 'Thuần chay', 'Không hải sản'];

export default function AiPlannerScreen() {
  const router = useRouter();
  const { initialPrompt, district, budget: budgetParam } = useLocalSearchParams<{
    initialPrompt?: string;
    district?: string;
    budget?: string;
  }>();

  const parsedBudget = Number(budgetParam);
  const [prompt, setPrompt] = useState(
    initialPrompt || (district ? `Food tour ẩm thực tại ${district}` : 'Lẩu nướng & trà sữa ở Gò Vấp'),
  );
  const [budget, setBudget] = useState(
    Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : 300000,
  );
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([]);
  const [selectedDietary, setSelectedDietary] = useState<string[]>([]);
  const [selectedStops, setSelectedStops] = useState(3);
  const [routingMode, setRoutingMode] = useState('motorbike');
  const [selectedTime, setSelectedTime] = useState(TIME_OPTIONS[2].label);
  const [startLocation, setStartLocation] = useState(district || '');
  const [deviceCoords, setDeviceCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isWakingPlanning, setIsWakingPlanning] = useState(false);

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleGenerateItinerary = async () => {
    if (isLoading) return;
    if (!prompt.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập mong muốn hoặc món ăn bạn tìm kiếm!');
      return;
    }

    try {
      setIsLoading(true);
      setLocationNotice(null);

      let coords = deviceCoords;
      if (!coords) {
        const loc = await requestCurrentUserLocation();
        if (loc.status !== 'granted') {
          setIsLoading(false);
          const msg = `${loc.message} Dịch vụ lập lộ trình yêu cầu tọa độ GPS thực của thiết bị (không hỗ trợ tự động định vị từ tên đường/quận).`;
          setLocationNotice(msg);
          Alert.alert('Cần quyền vị trí để tối ưu lộ trình', msg);
          return;
        }
        coords = loc.coords;
        setDeviceCoords(coords);
      }

      // Make sure Planning AND Core (Planning checks the session through Core) are
      // awake BEFORE sending the (non-idempotent) generate request: a cold start
      // would otherwise time it out or be answered 401, and POSTs are never
      // retried automatically to avoid creating duplicate itineraries.
      setIsWakingPlanning(true);
      const planningReady = await ensurePlanningReady();
      setIsWakingPlanning(false);
      if (!planningReady) {
        setIsLoading(false);
        Alert.alert(
          'Máy chủ lộ trình chưa sẵn sàng',
          'Máy chủ đang khởi động hoặc tạm thời không phản hồi. Lộ trình chưa được tạo, vui lòng thử lại sau ít phút.',
        );
        return;
      }

      const payload = buildMobileItineraryPayload({
        prompt,
        budget,
        selectedStops,
        routingMode,
        selectedTimeLabel: selectedTime,
        startLocation,
        cuisines: selectedCuisines,
        dietaryRestrictions: selectedDietary,
        lat: coords.lat,
        lng: coords.lon,
      });

      const res: any = await apiClient.post('/itineraries/generate', payload);
      setIsLoading(false);

      const itineraryId = res?._id || res?.id;
      if (itineraryId) {
        Alert.alert('Thành Công! 🎉', 'AI đã tối ưu hóa xong lộ trình Food Tour cho bạn!', [
          {
            text: 'Xem Lộ Trình',
            onPress: () => router.replace(`/itinerary/${itineraryId}`),
          },
        ]);
      } else {
        router.replace('/(tabs)/itineraries');
      }
    } catch (err: any) {
      setIsLoading(false);
      setIsWakingPlanning(false);
      console.log('Lỗi sinh lộ trình AI:', err);
      Alert.alert(
        'Tạo lộ trình thất bại',
        err?.message || 'Không thể khởi tạo lộ trình lúc này. Vui lòng kiểm tra đăng nhập hoặc thử lại.',
      );
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#ffffff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
        {/* Top Header */}
        <View
          style={{
            backgroundColor: '#ffffff',
            paddingTop: 50,
            paddingBottom: 16,
            paddingHorizontal: 20,
            flexDirection: 'row',
            alignItems: 'center',
            borderBottomWidth: 1,
            borderBottomColor: COLORS.slate[200],
          }}
        >
          <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
            <ArrowLeft size={22} color={COLORS.slate[800]} />
          </TouchableOpacity>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
            Lên Lộ Trình Food Tour AI
          </Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 100 }}>
          {/* Header Banner */}
          <View
            style={{
              backgroundColor: COLORS.slate[900],
              borderRadius: 18,
              padding: 16,
              marginBottom: 20,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Sparkles size={28} color={COLORS.primary[500]} style={{ marginRight: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15 }}>
                AI Smart Route & Journey Optimizer
              </Text>
              <Text style={{ color: COLORS.slate[400], fontSize: 12, marginTop: 2 }}>
                Google OR-Tools TSPTW + Tiến trình ẩm thực thực tế tại Sài Gòn
              </Text>
            </View>
          </View>

          {/* Section 1: User Prompt / Wish */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              ✨ 1. Bạn muốn ăn gì & ở khu vực nào?
            </Text>
            <TextInput
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 14,
                padding: 14,
                borderWidth: 1,
                borderColor: COLORS.slate[200],
                fontSize: 14,
                color: COLORS.slate[900],
                minHeight: 70,
                textAlignVertical: 'top',
              }}
              placeholder="VD: Tìm quán lẩu nướng & cafe trà sữa quanh Gò Vấp..."
              placeholderTextColor={COLORS.slate[400]}
              value={prompt}
              onChangeText={setPrompt}
              multiline
            />

            {/* Optional Cuisine & Dietary Preferences (Web PreferenceWizard parity) */}
            <View style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.slate[600], marginBottom: 6 }}>
                Ẩm thực ưu tiên (tùy chọn):
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {CUISINE_PREFS.map((c) => {
                  const active = selectedCuisines.includes(c);
                  return (
                    <TouchableOpacity
                      key={c}
                      onPress={() => toggleItem(selectedCuisines, setSelectedCuisines, c)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: active ? COLORS.primary[600] : COLORS.slate[200],
                        backgroundColor: active ? COLORS.primary[600] : '#ffffff',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#ffffff' : COLORS.slate[700] }}>
                        {c}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={{ marginTop: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.slate[600], marginBottom: 6 }}>
                Chế độ ăn / Lưu ý (tùy chọn):
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {DIETARY_PREFS.map((d) => {
                  const active = selectedDietary.includes(d);
                  return (
                    <TouchableOpacity
                      key={d}
                      onPress={() => toggleItem(selectedDietary, setSelectedDietary, d)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: active ? '#f97316' : COLORS.slate[200],
                        backgroundColor: active ? '#fff7ed' : '#ffffff',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#c2410c' : COLORS.slate[700] }}>
                        {d}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Section 2: Stop Count Selector (TASK-BIZ-02-01) */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              📍 2. Số lượng chặng dừng ẩm thực (Desired Stops)
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {STOP_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.count}
                  onPress={() => setSelectedStops(opt.count)}
                  style={{
                    width: '48%',
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: selectedStops === opt.count ? COLORS.primary[50] : '#ffffff',
                    borderWidth: 1.5,
                    borderColor: selectedStops === opt.count ? COLORS.primary[600] : COLORS.slate[200],
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: 'bold',
                      color: selectedStops === opt.count ? COLORS.primary[700] : COLORS.slate[800],
                    }}
                  >
                    {opt.label}
                  </Text>
                  <Text style={{ fontSize: 11, color: COLORS.slate[500], marginTop: 2 }}>
                    {opt.desc}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Section 3: Transport Mode Selector (TASK-BIZ-02-02) */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              🛵 3. Phương tiện di chuyển (Routing Mode)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {MODE_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.mode}
                  onPress={() => setRoutingMode(opt.mode)}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    backgroundColor: routingMode === opt.mode ? COLORS.slate[900] : '#ffffff',
                    borderWidth: 1,
                    borderColor: routingMode === opt.mode ? COLORS.slate[900] : COLORS.slate[200],
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: 'bold',
                      color: routingMode === opt.mode ? '#ffffff' : COLORS.slate[800],
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Section 4: Budget Selector (TASK-BIZ-02-04) */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              💵 4. Ngân sách dự kiến cho chuyến đi
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {BUDGET_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setBudget(opt.value)}
                  style={{
                    width: '48%',
                    paddingVertical: 12,
                    borderRadius: 12,
                    alignItems: 'center',
                    backgroundColor: budget === opt.value ? COLORS.primary[50] : '#ffffff',
                    borderWidth: 1.5,
                    borderColor: budget === opt.value ? COLORS.primary[600] : COLORS.slate[200],
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: 'bold',
                      color: budget === opt.value ? COLORS.primary[700] : COLORS.slate[700],
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Section 5: Time of Day (TASK-BIZ-02-03) */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              ⏰ 5. Khoảng thời gian di chuyển
            </Text>
            {TIME_OPTIONS.map((timeOpt) => (
              <TouchableOpacity
                key={timeOpt.label}
                onPress={() => setSelectedTime(timeOpt.label)}
                style={{
                  backgroundColor: selectedTime === timeOpt.label ? COLORS.slate[900] : '#ffffff',
                  padding: 14,
                  borderRadius: 12,
                  marginBottom: 8,
                  borderWidth: 1,
                  borderColor: selectedTime === timeOpt.label ? COLORS.slate[900] : COLORS.slate[200],
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: 'bold',
                    color: selectedTime === timeOpt.label ? '#ffffff' : COLORS.slate[800],
                  }}
                >
                  {timeOpt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Section 6: Start Location */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              📍 6. Vị trí xuất phát của bạn
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                borderRadius: 12,
                paddingHorizontal: 12,
                height: 48,
                borderWidth: 1,
                borderColor: COLORS.slate[200],
              }}
            >
              <MapPin size={18} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
              <TextInput
                style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
                value={startLocation}
                onChangeText={setStartLocation}
                placeholder="VD: Quận 1, Gò Vấp (làm ngữ cảnh khu vực)..."
              />
            </View>
            {locationNotice && (
              <Text style={{ marginTop: 8, fontSize: 12, color: '#b45309', lineHeight: 17 }}>
                {locationNotice}
              </Text>
            )}
          </View>
        </ScrollView>

        {/* Fixed Bottom Submit Button */}
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: '#ffffff',
            padding: 20,
            borderTopWidth: 1,
            borderTopColor: COLORS.slate[200],
          }}
        >
          <TouchableOpacity
            onPress={handleGenerateItinerary}
            disabled={isLoading}
            style={{
              backgroundColor: COLORS.primary[600],
              height: 52,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
            }}
          >
            {isLoading ? (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <ActivityIndicator color="#ffffff" />
                {isWakingPlanning ? (
                  <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '600', marginLeft: 10 }}>
                    Đang kết nối máy chủ lộ trình...
                  </Text>
                ) : null}
              </View>
            ) : (
              <>
                <Sparkles size={20} color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: 'bold' }}>
                  TẠO LỘ TRÌNH VÀ TỐI ƯU ĐƯỜNG ĐI
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
