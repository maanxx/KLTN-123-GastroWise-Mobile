import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  Compass,
  Dna,
  Heart,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestaurantImage } from '../components/RestaurantImage';
import { PriceText, RatingInline } from '../components/RestaurantMeta';
import { COLORS } from '../constants';
import { apiClient } from '../lib/api/client';
import {
  RESTAURANT_MISSING_LABELS,
  getRestaurantAddress,
  getRestaurantImageUrl,
  getRestaurantName,
} from '../lib/restaurant/display';
import {
  FAVORITE_CATEGORIES,
  applyFavoriteToggleResult,
  filterFavoriteRestaurants,
  type FavoriteCategoryId,
} from '../lib/restaurant/favorites';

export default function FavoritesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [favorites, setFavorites] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FavoriteCategoryId>('all');

  const fetchFavorites = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    try {
      if (mode === 'refresh') {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);
      const res: any = await apiClient.get('/favorites');
      const data = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      setFavorites(data);
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ||
        e?.message ||
        'Không thể tải danh sách yêu thích. Vui lòng thử lại.';
      setErrorMessage(typeof msg === 'string' ? msg : 'Không thể tải danh sách yêu thích.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Re-sync whenever returning from restaurant detail screen
  useFocusEffect(
    useCallback(() => {
      void fetchFavorites('initial');
    }, [fetchFavorites]),
  );

  const handleRemoveFavorite = async (restaurantId: string, name: string) => {
    if (togglingId) return;
    try {
      setTogglingId(restaurantId);
      const res: any = await apiClient.post('/favorites/toggle', {
        restaurant_id: restaurantId,
      });
      setFavorites((prev) => applyFavoriteToggleResult(prev, restaurantId, res));
    } catch (e: any) {
      const msg =
        e?.response?.data?.message ||
        e?.message ||
        `Không thể bỏ yêu thích "${name}" lúc này.`;
      Alert.alert('Thao tác thất bại', typeof msg === 'string' ? msg : 'Vui lòng thử lại.');
    } finally {
      setTogglingId(null);
    }
  };

  const filteredFavorites = filterFavoriteRestaurants(favorites, searchQuery, selectedCategory);

  const renderItem = ({ item }: { item: any }) => {
    const id = String(item._id || item.id || '');
    const name = getRestaurantName(item) ?? RESTAURANT_MISSING_LABELS.name;
    const isRemoving = togglingId === id;

    return (
      <TouchableOpacity
        onPress={() => router.push(`/restaurant/${id}`)}
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 16,
          marginBottom: 14,
          flexDirection: 'row',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: COLORS.slate[200],
        }}
      >
        <RestaurantImage uri={getRestaurantImageUrl(item)} style={{ width: 105, height: 105 }} compact />
        <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }} numberOfLines={1}>
                {name}
              </Text>
              <Text style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 2 }} numberOfLines={1}>
                {getRestaurantAddress(item) ?? RESTAURANT_MISSING_LABELS.address}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => void handleRemoveFavorite(id, name)}
              disabled={isRemoving}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{
                padding: 6,
                borderRadius: 8,
                backgroundColor: '#fff1f2',
              }}
            >
              {isRemoving ? (
                <ActivityIndicator size="small" color="#e11d48" />
              ) : (
                <Trash2 size={16} color="#e11d48" />
              )}
            </TouchableOpacity>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <PriceText restaurant={item} />
            <RatingInline restaurant={item} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingTop: Math.max(insets.top + 8, 46),
          paddingBottom: 14,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
              <ArrowLeft size={22} color={COLORS.slate[800]} />
            </TouchableOpacity>
            <Heart size={20} color="#e11d48" style={{ marginRight: 8 }} />
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
              Quán Yêu Thích ({favorites.length})
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/profile/taste-dna')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#ecfdf5',
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 10,
            }}
          >
            <Dna size={14} color={COLORS.primary[700]} style={{ marginRight: 4 }} />
            <Text style={{ fontSize: 12, fontWeight: 'bold', color: COLORS.primary[700] }}>
              Taste DNA
            </Text>
          </TouchableOpacity>
        </View>

        {/* Search */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: COLORS.slate[100],
            borderRadius: 12,
            paddingHorizontal: 12,
            height: 42,
          }}
        >
          <Search size={16} color={COLORS.slate[400]} style={{ marginRight: 8 }} />
          <TextInput
            style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
            placeholder="Tìm trong danh sách yêu thích..."
            placeholderTextColor={COLORS.slate[400]}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={16} color={COLORS.slate[500]} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Category Filter Pills (synced with Web) */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
          {FAVORITE_CATEGORIES.map((cat) => {
            const selected = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setSelectedCategory(cat.id)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 20,
                  marginHorizontal: 4,
                  backgroundColor: selected ? COLORS.slate[900] : COLORS.slate[100],
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '600',
                    color: selected ? '#ffffff' : COLORS.slate[700],
                  }}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={filteredFavorites}
        keyExtractor={(item, idx) => String(item._id || item.id || `fav-${idx}`)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 20, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void fetchFavorites('refresh')}
            tintColor={COLORS.primary[600]}
          />
        }
        ListEmptyComponent={() => {
          if (isLoading) {
            return (
              <View style={{ paddingVertical: 48, alignItems: 'center' }}>
                <ActivityIndicator size="large" color={COLORS.primary[600]} />
              </View>
            );
          }
          if (errorMessage) {
            return (
              <View
                style={{
                  backgroundColor: '#fff1f2',
                  borderRadius: 16,
                  padding: 20,
                  borderWidth: 1,
                  borderColor: '#fecdd3',
                  alignItems: 'center',
                }}
              >
                <AlertCircle size={28} color="#e11d48" />
                <Text style={{ marginTop: 8, fontSize: 14, fontWeight: 'bold', color: '#9f1239' }}>
                  Không tải được danh sách yêu thích
                </Text>
                <Text style={{ marginTop: 4, fontSize: 13, color: '#be123c', textAlign: 'center' }}>
                  {errorMessage}
                </Text>
                <TouchableOpacity
                  onPress={() => void fetchFavorites('initial')}
                  style={{
                    marginTop: 12,
                    backgroundColor: '#e11d48',
                    paddingHorizontal: 16,
                    paddingVertical: 9,
                    borderRadius: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <RefreshCw size={14} color="#ffffff" style={{ marginRight: 6 }} />
                  <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            );
          }
          return (
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 18,
                padding: 24,
                borderWidth: 1,
                borderColor: COLORS.slate[200],
                alignItems: 'center',
              }}
            >
              <Heart size={32} color={COLORS.slate[300]} />
              <Text style={{ marginTop: 10, fontSize: 15, fontWeight: 'bold', color: COLORS.slate[800] }}>
                {favorites.length === 0 ? 'Chưa có nhà hàng yêu thích' : 'Không tìm thấy quán phù hợp'}
              </Text>
              <Text style={{ marginTop: 6, fontSize: 13, color: COLORS.slate[500], textAlign: 'center' }}>
                {favorites.length === 0
                  ? 'Hãy khám phá và lưu những quán ăn bạn yêu thích.'
                  : 'Thử thay đổi từ khóa hoặc chọn danh mục khác.'}
              </Text>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/explore')}
                style={{
                  marginTop: 14,
                  backgroundColor: COLORS.primary[600],
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <Compass size={15} color="#ffffff" style={{ marginRight: 6 }} />
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                  Khám phá nhà hàng
                </Text>
              </TouchableOpacity>
            </View>
          );
        }}
      />
    </View>
  );
}
