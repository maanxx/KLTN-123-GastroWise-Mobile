import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react-native';
import { COLORS } from '../constants';
import { apiClient } from '../lib/api/client';
import { ensurePlanningReady } from '../lib/api/warmup';
import {
  BUDGET_STEP_VND,
  DEFAULT_BUDGET_VND,
  MIN_BUDGET_VND,
  buildMobileItineraryPayload,
  formatBudgetVnd,
  parseBudgetInput,
  stepBudgetValue,
  MOBILE_TIME_OPTIONS as TIME_OPTIONS,
} from '../lib/itinerary/payload';
import { requestCurrentUserLocation } from '../lib/location/userLocation';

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

const CUISINE_PREFS = [
  'Món Việt',
  'Lẩu & Nướng',
  'Hải sản',
  'Đồ chay',
  'Cafe & Trà sữa',
  'Món Á/Âu',
];
const DIETARY_PREFS = ['Không cay', 'Ít đường', 'Thuần chay', 'Không hải sản'];

export default function AiPlannerScreen() {
  const router = useRouter();
  const { initialPrompt, budget: budgetParam } = useLocalSearchParams<{
    initialPrompt?: string;
    budget?: string;
  }>();

  const initialBudget =
    (typeof budgetParam === 'string' ? parseBudgetInput(budgetParam) : null) ?? DEFAULT_BUDGET_VND;

  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [budgetText, setBudgetText] = useState(String(initialBudget));
  const parsedBudget = parseBudgetInput(budgetText);
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([]);
  const [selectedDietary, setSelectedDietary] = useState<string[]>([]);
  const [selectedStops, setSelectedStops] = useState(3);
  const [routingMode, setRoutingMode] = useState('motorbike');
  const [selectedTime, setSelectedTime] = useState(TIME_OPTIONS[2].label);

  const [deviceCoords, setDeviceCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [areaLabel, setAreaLabel] = useState<string | null>(null);
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isWakingPlanning, setIsWakingPlanning] = useState(false);

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleFetchGpsLocation = async (): Promise<{ lat: number; lon: number } | null> => {
    if (isFetchingLocation) return deviceCoords;
    setIsFetchingLocation(true);
    setLocationNotice(null);

    try {
      const loc = await requestCurrentUserLocation();
      if (loc.status !== 'granted') {
        setDeviceCoords(null);
        setAreaLabel(null);
        setLocationNotice(loc.message);
        return null;
      }

      setDeviceCoords(loc.coords);

      try {
        const places = await Location.reverseGeocodeAsync({
          latitude: loc.coords.lat,
          longitude: loc.coords.lon,
        });
        const first = places?.[0];
        if (first) {
          const parts = [first.district || first.subregion, first.city || first.region].filter(
            (p): p is string => typeof p === 'string' && p.trim().length > 0,
          );
          setAreaLabel(parts.length > 0 ? parts.join(', ') : null);
        }
      } catch {
        setAreaLabel(null);
      }

      return loc.coords;
    } finally {
      setIsFetchingLocation(false);
    }
  };

  const handleStepBudget = (delta: 1 | -1) => {
    if (isLoading) return;
    const next = stepBudgetValue(parsedBudget, delta);
    setBudgetText(String(next));
  };

  const handleGenerateItinerary = async () => {
    if (isLoading) return;

    if (parsedBudget === null) {
      Alert.alert(
        'Ngân sách không hợp lệ',
        `Vui lòng nhập ngân sách là số nguyên dương (tối thiểu ${formatBudgetVnd(MIN_BUDGET_VND)}).`,
      );
      return;
    }

    try {
      setIsLoading(true);
      setLocationNotice(null);

      let coords = deviceCoords;
      if (!coords) {
        coords = await handleFetchGpsLocation();
        if (!coords) {
          setIsLoading(false);
          Alert.alert(
            'Chưa có vị trí xuất phát',
            'Vui lòng nhấn "Lấy vị trí hiện tại" và cấp quyền GPS để hệ thống tối ưu đường đi.',
          );
          return;
        }
      }

      // Wake Planning & Core before non-idempotent POST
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
        budget: parsedBudget,
        selectedStops,
        routingMode,
        selectedTimeLabel: selectedTime,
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
                Tối ưu điểm dừng ẩm thực theo vị trí GPS, ngân sách & khung giờ của bạn
              </Text>
            </View>
          </View>

          {/* Section 1: Starting GPS Location */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              📍 1. Điểm xuất phát của bạn
            </Text>
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 16,
                padding: 14,
                borderWidth: 1,
                borderColor: deviceCoords ? COLORS.emerald[200] : COLORS.slate[200],
              }}
            >
              {deviceCoords ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 10 }}>
                    <CheckCircle2 size={20} color={COLORS.emerald[600]} style={{ marginRight: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.emerald[700] }}>
                        Đã xác định vị trí hiện tại
                      </Text>
                      {areaLabel ? (
                        <Text style={{ fontSize: 12, color: COLORS.slate[600], marginTop: 2 }}>
                          Khu vực: {areaLabel}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <TouchableOpacity
                    onPress={() => void handleFetchGpsLocation()}
                    disabled={isFetchingLocation}
                    style={{
                      backgroundColor: COLORS.slate[100],
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                  >
                    {isFetchingLocation ? (
                      <ActivityIndicator size="small" color={COLORS.slate[700]} />
                    ) : (
                      <>
                        <RefreshCw size={13} color={COLORS.slate[700]} style={{ marginRight: 5 }} />
                        <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.slate[700] }}>
                          Cập nhật vị trí
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                <View>
                  <Text style={{ fontSize: 12, color: COLORS.slate[600], marginBottom: 10, lineHeight: 18 }}>
                    Hệ thống sử dụng vị trí GPS thực tế của bạn để tìm quán phù hợp và tối ưu lộ trình di chuyển.
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleFetchGpsLocation()}
                    disabled={isFetchingLocation}
                    style={{
                      backgroundColor: COLORS.primary[600],
                      paddingVertical: 12,
                      borderRadius: 12,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {isFetchingLocation ? (
                      <>
                        <ActivityIndicator size="small" color="#ffffff" style={{ marginRight: 8 }} />
                        <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                          Đang xác định vị trí GPS...
                        </Text>
                      </>
                    ) : (
                      <>
                        <MapPin size={16} color="#ffffff" style={{ marginRight: 6 }} />
                        <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                          Lấy vị trí hiện tại
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {locationNotice && (
                <View
                  style={{
                    marginTop: 10,
                    backgroundColor: '#fffbeb',
                    borderRadius: 10,
                    padding: 10,
                    borderWidth: 1,
                    borderColor: '#fde68a',
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                  }}
                >
                  <AlertCircle size={15} color="#d97706" style={{ marginRight: 6, marginTop: 2 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, color: '#92400e', lineHeight: 17 }}>
                      {locationNotice}
                    </Text>
                    <TouchableOpacity
                      onPress={() => void handleFetchGpsLocation()}
                      style={{ marginTop: 6 }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#b45309' }}>
                        Thử lấy vị trí lại →
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          </View>

          {/* Section 2: Flexible Budget Stepper & Direct Input */}
          <View style={{ marginBottom: 20 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                💵 2. Ngân sách dự kiến
              </Text>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: 'bold',
                  color: parsedBudget !== null ? COLORS.primary[700] : '#e11d48',
                }}
              >
                {parsedBudget !== null ? formatBudgetVnd(parsedBudget) : 'Chưa hợp lệ'}
              </Text>
            </View>

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                borderRadius: 14,
                padding: 8,
                borderWidth: 1,
                borderColor: parsedBudget !== null ? COLORS.slate[200] : '#fda4af',
                gap: 8,
              }}
            >
              <TouchableOpacity
                onPress={() => handleStepBudget(-1)}
                disabled={isLoading || (parsedBudget !== null && parsedBudget <= MIN_BUDGET_VND)}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor:
                    isLoading || (parsedBudget !== null && parsedBudget <= MIN_BUDGET_VND)
                      ? COLORS.slate[100]
                      : COLORS.slate[900],
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Minus
                  size={18}
                  color={
                    isLoading || (parsedBudget !== null && parsedBudget <= MIN_BUDGET_VND)
                      ? COLORS.slate[400]
                      : '#ffffff'
                  }
                />
              </TouchableOpacity>

              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: COLORS.slate[50],
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  height: 44,
                }}
              >
                <TextInput
                  style={{
                    flex: 1,
                    fontSize: 16,
                    fontWeight: 'bold',
                    color: COLORS.slate[900],
                    textAlign: 'center',
                  }}
                  keyboardType="number-pad"
                  value={budgetText}
                  onChangeText={setBudgetText}
                  editable={!isLoading}
                  placeholder="Nhập số tiền..."
                  placeholderTextColor={COLORS.slate[400]}
                />
                <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[500], marginLeft: 6 }}>
                  VNĐ
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => handleStepBudget(1)}
                disabled={isLoading}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: isLoading ? COLORS.slate[100] : COLORS.primary[600],
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Plus size={18} color={isLoading ? COLORS.slate[400] : '#ffffff'} />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 11, color: COLORS.slate[500], marginTop: 6 }}>
              Mỗi lần nhấn +/− thay đổi {formatBudgetVnd(BUDGET_STEP_VND)} • Tối thiểu {formatBudgetVnd(MIN_BUDGET_VND)}
            </Text>
          </View>

          {/* Section 3: Stop Count */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              🍽️ 3. Số lượng chặng dừng ẩm thực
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

          {/* Section 4: Transport Mode */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              🛵 4. Phương tiện di chuyển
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

          {/* Section 5: Time of Day */}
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

          {/* Section 6: Optional Preferences & Extra Request */}
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 8 }}>
              ✨ 6. Yêu cầu thêm (không bắt buộc)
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
                minHeight: 72,
                textAlignVertical: 'top',
              }}
              placeholder="Ví dụ: Ưu tiên quán địa phương, không quá đông hoặc có món tráng miệng..."
              placeholderTextColor={COLORS.slate[400]}
              value={prompt}
              onChangeText={setPrompt}
              multiline
            />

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
            onPress={() => void handleGenerateItinerary()}
            disabled={isLoading}
            style={{
              backgroundColor: COLORS.primary[600],
              height: 52,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              shadowColor: COLORS.primary[600],
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.25,
              shadowRadius: 8,
              elevation: 4,
            }}
          >
            {isLoading ? (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <ActivityIndicator color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: 'bold' }}>
                  {isWakingPlanning ? 'Đang đánh thức máy chủ lộ trình...' : 'Đang tối ưu hóa...'}
                </Text>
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
