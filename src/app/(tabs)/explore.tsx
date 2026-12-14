import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { Search, Filter, MapPin, Compass, Navigation } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient } from '../../lib/api/client';
import { COLORS } from '../../constants';
import { RestaurantImage } from '../../components/RestaurantImage';
import { PriceText, RatingInline } from '../../components/RestaurantMeta';
import {
  RESTAURANT_CLOSED_LABEL,
  RESTAURANT_MISSING_LABELS,
  formatDistanceKm,
  getRestaurantAddress,
  getRestaurantImageUrl,
  getRestaurantName,
  getRestaurantOperatingStatus,
  getRestaurantRating,
} from '../../lib/restaurant/display';
import { tracker } from '../../lib/analytics/tracker';

const FILTERS = ['Tất cả', 'Gần bạn (1-3km)', 'Đánh giá cao (4.5+★)', 'Giá tốt'];

export default function ExploreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { category } = useLocalSearchParams<{ category?: string }>();
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState('Tất cả');
  const [search, setSearch] = useState(category || '');

  useEffect(() => {
    if (category) {
      setSearch(category);
    }
  }, [category]);

  useEffect(() => {
    fetchData();
  }, [selectedFilter]);

  const fetchData = async () => {
    try {
      setIsLoading(true);
      let res: any;

      if (selectedFilter === 'Gần bạn (1-3km)') {
        // [TASK-P0-01] Sử dụng API GeoJSON 2dsphere Nearby Search
        res = await apiClient.get('/restaurants/nearby', {
          params: {
            lat: 10.7769,
            lon: 106.7009,
            radiusKm: 3,
            limit: 30,
          },
        });
      } else {
        res = await apiClient.get('/restaurants');
      }

      const data = Array.isArray(res) ? res : res?.data || [];
      setRestaurants(data);
    } catch (e) {
      console.log('Lỗi lấy danh sách khám phá:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const filtered = restaurants.filter((r) => {
    const restaurantName = (r.name || r.tenQuan || '').toLowerCase();
    const tags = (r.tags || r.cuisineType || '').toLowerCase();
    const query = search.toLowerCase();
    const matchesSearch = !query || restaurantName.includes(query) || tags.includes(query);
    
    if (!matchesSearch) return false;

    if (selectedFilter === 'Đánh giá cao (4.5+★)') {
      const rating = getRestaurantRating(r);
      return rating !== null && rating >= 4.5;
    }
    
    return true;
  });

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
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Compass size={24} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 22, fontWeight: 'bold', color: COLORS.slate[900] }}>
            Khám Phá Nhà Hàng
          </Text>
        </View>

        {/* Search */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: COLORS.slate[100],
            borderRadius: 14,
            paddingHorizontal: 14,
            height: 46,
          }}
        >
          <Search size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
          <TextInput
            style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
            placeholder="Tìm theo tên nhà hàng, loại hình..."
            placeholderTextColor={COLORS.slate[400]}
            value={search}
            onChangeText={(text) => {
              setSearch(text);
              if (text.length > 2) {
                tracker.trackSearch(text, filtered.length);
              }
            }}
          />
        </View>
      </View>

      {/* Filter Pills */}
      <View style={{ backgroundColor: '#ffffff', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.slate[200] }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
          {FILTERS.map((item) => (
            <TouchableOpacity
              key={item}
              onPress={() => setSelectedFilter(item)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 20,
                marginHorizontal: 4,
                backgroundColor: selectedFilter === item ? COLORS.slate[900] : COLORS.slate[100],
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: selectedFilter === item ? '#ffffff' : COLORS.slate[700],
                }}
              >
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Restaurant List */}
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {isLoading ? (
          <ActivityIndicator size="large" color={COLORS.primary[600]} style={{ marginVertical: 30 }} />
        ) : (
          filtered.map((item) => (
            <TouchableOpacity
              key={item._id || item.id}
              onPress={() => {
                tracker.trackClick('restaurant', item._id || item.id, { filter: selectedFilter });
                router.push(`/restaurant/${item._id || item.id}`);
              }}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 16,
                marginBottom: 16,
                flexDirection: 'row',
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: COLORS.slate[200],
              }}
            >
              <RestaurantImage uri={getRestaurantImageUrl(item)} style={{ width: 110, height: 110 }} compact />
              <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
                <View>
                  <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }} numberOfLines={1}>
                    {getRestaurantName(item) ?? RESTAURANT_MISSING_LABELS.name}
                  </Text>
                  {getRestaurantOperatingStatus(item) === 'closed' && (
                    <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#e11d48', marginTop: 2 }}>{RESTAURANT_CLOSED_LABEL}</Text>
                  )}
                  <Text style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 2 }} numberOfLines={1}>
                    {formatDistanceKm(item.distance) ? `📍 ${formatDistanceKm(item.distance)} • ` : '📍 '}{getRestaurantAddress(item) ?? RESTAURANT_MISSING_LABELS.address}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <PriceText restaurant={item} />
                  <RatingInline restaurant={item} />
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
}
