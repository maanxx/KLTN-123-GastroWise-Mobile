import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  FlatList,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Search, MapPin, Flame, Sparkles, SlidersHorizontal, Bell } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../../store/authStore';
import { apiClient } from '../../lib/api/client';
import { getOptionalUserLocationIfPermitted } from '../../lib/location/userLocation';
import { tracker } from '../../lib/analytics/tracker';
import { COLORS } from '../../constants';
import { RestaurantImage } from '../../components/RestaurantImage';
import { PriceText, RatingInline } from '../../components/RestaurantMeta';
import {
  RESTAURANT_CLOSED_LABEL,
  RESTAURANT_MISSING_LABELS,
  formatDistanceKm,
  getRestaurantAddress,
  getRestaurantCuisineLabel,
  getRestaurantImageUrl,
  getRestaurantName,
  getRestaurantOperatingStatus,
} from '../../lib/restaurant/display';

const CATEGORIES = [
  { id: '1', name: 'Lẩu & Nướng', icon: '🍲' },
  { id: '2', name: 'Nhật Bản', icon: '🍣' },
  { id: '3', name: 'Buffet', icon: '🥩' },
  { id: '4', name: 'Hải Sản', icon: '🦀' },
  { id: '5', name: 'Món Việt', icon: '🍜' },
  { id: '6', name: 'Cà Phê & Bánh', icon: '☕' },
];

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((state) => state.user);

  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [personalizedRestaurants, setPersonalizedRestaurants] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPersonalizedLoading, setIsPersonalizedLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [weatherData, setWeatherData] = useState<any>(null);

  useEffect(() => {
    void loadAllData();
  }, []);

  const loadAllData = async () => {
    const restaurantsPromise = fetchRestaurants();
    const loc = await getOptionalUserLocationIfPermitted();
    const coords = loc.status === 'granted' ? loc.coords : null;
    await Promise.all([
      restaurantsPromise,
      fetchWeather(coords),
      fetchPersonalized(coords),
    ]);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAllData();
    setRefreshing(false);
  };

  const fetchWeather = async (coords: { lat: number; lon: number } | null) => {
    try {
      const params = coords ? { lat: String(coords.lat), lon: String(coords.lon) } : undefined;
      const res: any = await apiClient.get('/restaurants/weather-recommend', { params });
      if (
        res?.weather &&
        typeof res.weather.temperature === 'number' &&
        Number.isFinite(res.weather.temperature)
      ) {
        setWeatherData(res.weather);
      } else {
        setWeatherData(null);
      }
    } catch {
      setWeatherData(null);
    }
  };

  const fetchPersonalized = async (coords: { lat: number; lon: number } | null) => {
    try {
      setIsPersonalizedLoading(true);
      const params: Record<string, number> = { limit: 8 };
      if (coords) {
        params.lat = coords.lat;
        params.lon = coords.lon;
      }
      const res: any = await apiClient.get('/restaurants/recommended', { params });
      const list = res?.data || (Array.isArray(res) ? res : []);
      setPersonalizedRestaurants(Array.isArray(list) ? list : []);
    } catch {
      setPersonalizedRestaurants([]);
    } finally {
      setIsPersonalizedLoading(false);
    }
  };

  const fetchRestaurants = async () => {
    try {
      setIsLoading(true);
      setListError(null);
      const res: any = await apiClient.get('/restaurants');
      const data = Array.isArray(res) ? res : res?.data || [];
      setRestaurants(Array.isArray(data) ? data : []);
    } catch (e: any) {
      const msg = e?.response?.data?.message || e?.message || 'Không thể tải danh sách nhà hàng.';
      setListError(typeof msg === 'string' ? msg : 'Không thể tải danh sách nhà hàng.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRestaurantPress = (item: any, source: string = 'featured') => {
    const id = item._id || item.id;
    tracker.track({
      eventType: 'click',
      targetType: 'restaurant',
      targetId: String(id),
      metadata: {
        source,
        score: item.aiScore,
        explanation: item.explanation,
      },
    });
    router.push(`/restaurant/${id}`);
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
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: 13, color: COLORS.slate[500], fontWeight: '500' }}>
              Vị trí của bạn
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
              <MapPin size={16} color={COLORS.primary[600]} style={{ marginRight: 4 }} />
              <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                {weatherData?.city || 'Khám phá quanh bạn'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => router.push('/notifications')}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: COLORS.slate[100],
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Bell size={20} color={COLORS.slate[700]} />
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: COLORS.slate[100],
            borderRadius: 14,
            paddingHorizontal: 14,
            height: 46,
            marginTop: 14,
          }}
        >
          <Search size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
          <TextInput
            style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
            placeholder="Tìm nhà hàng, món ăn, khu vực..."
            placeholderTextColor={COLORS.slate[400]}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={() => {
              if (searchQuery.trim()) {
                router.push({ pathname: '/(tabs)/explore', params: { search: searchQuery } });
              }
            }}
          />
          <TouchableOpacity 
            style={{ padding: 4 }}
            onPress={() => router.push('/(tabs)/explore')}
          >
            <SlidersHorizontal size={18} color={COLORS.primary[600]} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView 
        contentContainerStyle={{ paddingBottom: 30 }} 
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary[600]]} />
        }
      >
        {/* Banner AI Gợi ý */}
        <TouchableOpacity
          onPress={() => router.push('/ai-planner')}
          style={{
            marginHorizontal: 20,
            marginTop: 20,
            marginBottom: 12,
            padding: 16,
            borderRadius: 18,
            backgroundColor: COLORS.slate[900],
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
              AI Food Tour Planner
            </Text>
            <Text style={{ color: COLORS.slate[400], fontSize: 12, marginTop: 2 }}>
              Lên lịch trình ăn uống + tự động tối ưu đường đi ngắn nhất
            </Text>
          </View>
        </TouchableOpacity>

        {/* Dynamic Weather & Context Recommendation (only when real weather data is returned) */}
        {weatherData?.banner_title ? (
          <View style={{ marginHorizontal: 20, marginBottom: 20, padding: 14, backgroundColor: weatherData.weather_type === 'rainy' ? '#e0f2fe' : '#fef3c7', borderRadius: 16, borderWidth: 1, borderColor: weatherData.weather_type === 'rainy' ? '#bae6fd' : '#fde68a', flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 24, marginRight: 12 }}>
              {weatherData.weather_type === 'rainy' ? '🌧️' : (weatherData.weather_type === 'hot' ? '☀️' : '🌤️')}
            </Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: weatherData.weather_type === 'rainy' ? '#0369a1' : '#b45309' }}>
                {weatherData.banner_title}
              </Text>
              {weatherData.banner_desc ? (
                <Text style={{ fontSize: 12, color: weatherData.weather_type === 'rainy' ? '#075985' : '#92400e', marginTop: 2 }}>
                  {weatherData.banner_desc}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Category Horizontal Slider */}
        <View style={{ marginBottom: 20 }}>
          <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], paddingHorizontal: 20, marginBottom: 12 }}>
            Danh Mục Ẩm Thực
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
            {CATEGORIES.map((cat) => (
              <TouchableOpacity
                key={cat.id}
                onPress={() => router.push({ pathname: '/(tabs)/explore', params: { category: cat.name } })}
                style={{
                  alignItems: 'center',
                  backgroundColor: '#ffffff',
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 14,
                  marginHorizontal: 4,
                  borderWidth: 1,
                  borderColor: COLORS.slate[200],
                  flexDirection: 'row',
                }}
              >
                <Text style={{ fontSize: 18, marginRight: 6 }}>{cat.icon}</Text>
                <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.slate[800] }}>{cat.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* [TASK-P2-01 & TASK-P2-02] DÀNH RIÊNG CHO KHẨU VỊ (TASTE DNA MATCH) */}
        <View style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Sparkles size={18} color={COLORS.primary[600]} style={{ marginRight: 6 }} />
              <Text style={{ fontSize: 17, fontWeight: 'bold', color: COLORS.slate[900] }}>
                Dành Riêng Cho Khẩu Vị
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/profile/taste-dna')}
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 12,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.primary[700] }}>
                DNA của bạn →
              </Text>
            </TouchableOpacity>
          </View>

          {isPersonalizedLoading ? (
            <ActivityIndicator size="small" color={COLORS.primary[600]} style={{ marginVertical: 20 }} />
          ) : personalizedRestaurants.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {personalizedRestaurants.map((item) => (
                <TouchableOpacity
                  key={`pers_${item._id || item.id}`}
                  onPress={() => handleRestaurantPress(item, 'taste_dna_carousel')}
                  style={{
                    width: 250,
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    marginHorizontal: 6,
                    overflow: 'hidden',
                    borderWidth: 1,
                    borderColor: COLORS.slate[200],
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.05,
                    shadowRadius: 6,
                    elevation: 2,
                  }}
                >
                  <View style={{ position: 'relative' }}>
                    <RestaurantImage uri={getRestaurantImageUrl(item)} style={{ width: '100%', height: 130 }} />
                    {item.tasteScore ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          backgroundColor: 'rgba(16, 185, 129, 0.95)',
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 8,
                          flexDirection: 'row',
                          alignItems: 'center',
                        }}
                      >
                        <Sparkles size={11} color="#ffffff" style={{ marginRight: 3 }} />
                        <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#ffffff' }}>
                          {Math.round(item.tasteScore * 100)}% Hợp gu
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={{ padding: 12 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900], flex: 1, marginRight: 6 }} numberOfLines={1}>
                        {getRestaurantName(item) ?? RESTAURANT_MISSING_LABELS.name}
                      </Text>
                      <RatingInline restaurant={item} />
                    </View>

                    {/* Explainability Pill */}
                    <View
                      style={{
                        marginTop: 6,
                        backgroundColor: '#f0fdf4',
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: '#bbf7d0',
                      }}
                    >
                      <Text style={{ fontSize: 11, color: '#15803d', fontWeight: '500' }} numberOfLines={1}>
                        {item.explanation || '✨ Gợi ý phù hợp khẩu vị của bạn'}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.slate[100] }}>
                      <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>
                        {formatDistanceKm(item.distance) ? `📍 ${formatDistanceKm(item.distance)}` : ''}
                      </Text>
                      <PriceText restaurant={item} />
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
        </View>

        {/* Featured Restaurants List */}
        <View style={{ paddingHorizontal: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Flame size={20} color={COLORS.primary[600]} style={{ marginRight: 6 }} />
              <Text style={{ fontSize: 17, fontWeight: 'bold', color: COLORS.slate[900] }}>
                Nhà Hàng Nổi Bật
              </Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/(tabs)/explore')}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.primary[600] }}>Xem tất cả</Text>
            </TouchableOpacity>
          </View>

          {isLoading ? (
            <ActivityIndicator size="large" color={COLORS.primary[600]} style={{ marginVertical: 30 }} />
          ) : listError ? (
            <View style={{ backgroundColor: '#fff1f2', borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#fecdd3', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#9f1239' }}>Không tải được nhà hàng nổi bật</Text>
              <Text style={{ fontSize: 12, color: '#be123c', marginTop: 4, textAlign: 'center' }}>{listError}</Text>
              <TouchableOpacity
                onPress={() => void fetchRestaurants()}
                style={{ marginTop: 12, backgroundColor: '#e11d48', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 }}
              >
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : restaurants.length === 0 ? (
            <View style={{ backgroundColor: '#ffffff', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: COLORS.slate[200], alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 13, color: COLORS.slate[600] }}>Chưa có nhà hàng nào được hiển thị.</Text>
            </View>
          ) : (
            restaurants.slice(0, 6).map((item) => (
              <TouchableOpacity
                key={item._id || item.id}
                onPress={() => handleRestaurantPress(item, 'featured_feed')}
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 16,
                  marginBottom: 16,
                  overflow: 'hidden',
                  borderWidth: 1,
                  borderColor: COLORS.slate[200],
                }}
              >
                <RestaurantImage uri={getRestaurantImageUrl(item)} style={{ width: '100%', height: 160 }} />
                {getRestaurantOperatingStatus(item) === 'closed' && (
                  <View style={{ position: 'absolute', top: 10, left: 10, backgroundColor: '#ffe4e6', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#e11d48' }}>{RESTAURANT_CLOSED_LABEL}</Text>
                  </View>
                )}
                <View style={{ padding: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], flex: 1, marginRight: 8 }}>
                      {getRestaurantName(item) ?? RESTAURANT_MISSING_LABELS.name}
                    </Text>
                    <RatingInline restaurant={item} badge />
                  </View>

                  <Text style={{ fontSize: 13, color: COLORS.slate[500], marginTop: 4 }} numberOfLines={1}>
                    📍 {getRestaurantAddress(item) ?? RESTAURANT_MISSING_LABELS.address}
                  </Text>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.slate[100] }}>
                    <PriceText restaurant={item} size={13} />
                    <Text style={{ fontSize: 12, color: COLORS.slate[500], fontWeight: '500' }}>
                      {getRestaurantCuisineLabel(item) ?? ''}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}
