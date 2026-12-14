import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Linking,
  Alert,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Star,
  MapPin,
  Phone,
  Clock,
  Sparkles,
  CalendarCheck,
  Utensils,
  Share2,
  ThumbsUp,
  ThumbsDown,
} from 'lucide-react-native';
import { apiClient } from '../../lib/api/client';
import { COLORS } from '../../constants';
import { RestaurantImage } from '../../components/RestaurantImage';
import {
  RESTAURANT_CLOSED_LABEL,
  RESTAURANT_MISSING_LABELS,
  buildDirectionsUrl,
  buildTelUrl,
  formatRating,
  getRestaurantAddress,
  getRestaurantImageUrl,
  getRestaurantName,
  getRestaurantOpeningHours,
  getRestaurantOperatingStatus,
  getRestaurantPhone,
  getRestaurantPriceRange,
  getRestaurantRating,
} from '../../lib/restaurant/display';

export default function RestaurantDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [restaurant, setRestaurant] = useState<any>(null);
  const [dishes, setDishes] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeMenuTab, setActiveMenuTab] = useState('MAIN');

  useFocusEffect(
    useCallback(() => {
      if (id) {
        void fetchRestaurantDetail();
      }
    }, [id]),
  );

  const fetchRestaurantDetail = async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const [restRes, dishesRes, reviewsRes]: any[] = await Promise.all([
        apiClient.get(`/restaurants/${id}`),
        apiClient.get(`/restaurants/${id}/dishes`, { params: { page: 1, limit: 100 } }).catch(() => ({ data: [] })),
        apiClient.get(`/reviews/restaurant/${id}`).catch(() => ({ data: [] })),
      ]);

      const restData = restRes?.data || restRes;
      const dishList = Array.isArray(dishesRes) ? dishesRes : dishesRes?.data || [];
      const reviewList = Array.isArray(reviewsRes) ? reviewsRes : reviewsRes?.data || [];

      setRestaurant(restData || null);
      setDishes(Array.isArray(dishList) ? dishList : []);
      setReviews(Array.isArray(reviewList) ? reviewList : []);
    } catch (e: any) {
      console.log('Lỗi lấy chi tiết nhà hàng:', e);
      setRestaurant(null);
      setDishes([]);
      setReviews([]);
      setLoadError(e?.message || 'Không thể tải thông tin nhà hàng.');
    } finally {
      setIsLoading(false);
    }
  };

  // Session 52 (R02/R20/Q184): never dial or navigate to invented data.
  const name = getRestaurantName(restaurant);
  const address = getRestaurantAddress(restaurant);
  const phone = getRestaurantPhone(restaurant);
  const telUrl = phone ? buildTelUrl(phone.dial) : null;
  const directionsUrl = buildDirectionsUrl(restaurant);
  const openingHours = getRestaurantOpeningHours(restaurant);
  const priceRange = getRestaurantPriceRange(restaurant);
  const ratingText = formatRating(getRestaurantRating(restaurant));
  const isClosed = getRestaurantOperatingStatus(restaurant) === 'closed';
  const aiPositives: string[] = Array.isArray(restaurant?.aiSummary?.positives)
    ? restaurant.aiSummary.positives.filter((p: unknown) => typeof p === 'string' && p.trim() !== '')
    : [];

  const openExternalUrl = (url: string | null, failureMessage: string) => {
    if (!url) return;
    Linking.openURL(url).catch(() => Alert.alert('Thông báo', failureMessage));
  };

  const handleCallPhone = () => {
    openExternalUrl(telUrl, 'Thiết bị không mở được ứng dụng gọi điện.');
  };

  const handleOpenMaps = () => {
    openExternalUrl(directionsUrl, 'Thiết bị không mở được bản đồ.');
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff' }}>
        <ActivityIndicator size="large" color={COLORS.primary[600]} />
        <Text style={{ marginTop: 12, color: COLORS.slate[500], fontSize: 14 }}>Đang tải thông tin nhà hàng...</Text>
      </View>
    );
  }

  if (!restaurant) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff', padding: 24 }}>
        <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900], textAlign: 'center' }}>
          Không thể tải thông tin nhà hàng.
        </Text>
        {loadError ? (
          <Text style={{ marginTop: 8, fontSize: 13, color: COLORS.slate[500], textAlign: 'center' }}>{loadError}</Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 20 }}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: COLORS.slate[100] }}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.slate[800] }}>Quay lại</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={fetchRestaurantDetail}
            style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: COLORS.primary[600] }}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#ffffff' }}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }} showsVerticalScrollIndicator={false}>
        {/* Cover Image & Header Actions */}
        <View style={{ position: 'relative', height: 260 }}>
          <RestaurantImage uri={getRestaurantImageUrl(restaurant)} style={{ width: '100%', height: '100%' }} />

          {/* Top Bar Floating Buttons */}
          <View style={{ position: 'absolute', top: 50, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between' }}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: 'rgba(15, 23, 42, 0.6)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ArrowLeft size={20} color="#ffffff" />
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: 'rgba(15, 23, 42, 0.6)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Share2 size={20} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Restaurant Main Info Header */}
        <View style={{ padding: 20, backgroundColor: '#ffffff', borderBottomWidth: 1, borderBottomColor: COLORS.slate[200] }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={{ fontSize: 22, fontWeight: 'bold', color: name ? COLORS.slate[900] : COLORS.slate[500], flex: 1, marginRight: 10 }}>
              {name ?? RESTAURANT_MISSING_LABELS.name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: ratingText ? '#fef3c7' : COLORS.slate[100], paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}>
              {ratingText ? (
                <>
                  <Star size={16} color="#d97706" fill="#d97706" style={{ marginRight: 4 }} />
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#b45309' }}>{ratingText}</Text>
                </>
              ) : (
                <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>{RESTAURANT_MISSING_LABELS.rating}</Text>
              )}
            </View>
          </View>

          {isClosed && (
            <View style={{ alignSelf: 'flex-start', marginTop: 8, backgroundColor: '#ffe4e6', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#e11d48' }}>🔴 {RESTAURANT_CLOSED_LABEL}</Text>
            </View>
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
            <MapPin size={16} color={COLORS.primary[600]} style={{ marginRight: 6 }} />
            <Text style={{ fontSize: 13, color: address ? COLORS.slate[600] : COLORS.slate[400], flex: 1 }} numberOfLines={2}>
              {address ?? RESTAURANT_MISSING_LABELS.address}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
            <Clock size={16} color={COLORS.slate[500]} style={{ marginRight: 6 }} />
            <Text style={{ fontSize: 13, color: openingHours ? COLORS.slate[600] : COLORS.slate[400], flex: 1 }} numberOfLines={2}>
              {openingHours ?? RESTAURANT_MISSING_LABELS.hours}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
            <Phone size={16} color={COLORS.slate[500]} style={{ marginRight: 6 }} />
            <Text style={{ fontSize: 13, color: phone ? COLORS.slate[600] : COLORS.slate[400], flex: 1 }} numberOfLines={1}>
              {phone ? phone.display : RESTAURANT_MISSING_LABELS.phone}
            </Text>
          </View>

          {(telUrl || directionsUrl) && (
            <View style={{ flexDirection: 'row', gap: 16, marginTop: 14 }}>
              {telUrl && (
                <TouchableOpacity
                  onPress={handleCallPhone}
                  accessibilityLabel={`Gọi ${phone?.display ?? ''}`}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: COLORS.slate[100],
                    paddingVertical: 10,
                    borderRadius: 12,
                  }}
                >
                  <Phone size={16} color={COLORS.slate[800]} style={{ marginRight: 6 }} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.slate[800] }}>Gọi Điện</Text>
                </TouchableOpacity>
              )}

              {directionsUrl && (
                <TouchableOpacity
                  onPress={handleOpenMaps}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: COLORS.slate[100],
                    paddingVertical: 10,
                    borderRadius: 12,
                  }}
                >
                  <MapPin size={16} color={COLORS.primary[600]} style={{ marginRight: 6 }} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.primary[700] }}>Chỉ Đường</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* AI Sentiment Review Summary Card */}
        <View style={{ margin: 20, padding: 16, backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: COLORS.slate[200] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: COLORS.primary[50], alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
              <Sparkles size={18} color={COLORS.primary[600]} />
            </View>
            <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
              Tóm Tắt Đánh Giá Bằng AI
            </Text>
          </View>

          <View style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
              <ThumbsUp size={14} color={COLORS.emerald[600]} style={{ marginRight: 6 }} />
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.emerald[700] }}>Ưu điểm nổi bật:</Text>
            </View>
            {aiPositives.length > 0 ? (
              aiPositives.map((pos: string, idx: number) => (
                <Text key={idx} style={{ fontSize: 12, color: COLORS.slate[600], marginLeft: 20, marginBottom: 2 }}>
                  • {pos}
                </Text>
              ))
            ) : (
              <Text style={{ fontSize: 12, color: COLORS.slate[400], marginLeft: 20 }}>
                Chưa có tóm tắt đánh giá.
              </Text>
            )}
          </View>

          {restaurant?.aiSummary?.negatives && restaurant.aiSummary.negatives.length > 0 && (
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <ThumbsDown size={14} color="#f43f5e" style={{ marginRight: 6 }} />
                <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#e11d48' }}>Điểm cần lưu ý:</Text>
              </View>
              {restaurant.aiSummary.negatives.map((neg: string, idx: number) => (
                <Text key={idx} style={{ fontSize: 12, color: COLORS.slate[600], marginLeft: 20, marginBottom: 2 }}>
                  • {neg}
                </Text>
              ))}
            </View>
          )}

          {/* Write Review Button */}
          <TouchableOpacity
            onPress={() => router.push(`/restaurant/review/${restaurant?._id || id}`)}
            style={{
              marginTop: 14,
              paddingVertical: 10,
              borderRadius: 12,
              backgroundColor: COLORS.slate[100],
              alignItems: 'center',
              borderWidth: 1,
              borderColor: COLORS.slate[200],
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[900] }}>
              ✍️ Viết Đánh Giá & AI Scan Cảm Xúc
            </Text>
          </TouchableOpacity>
        </View>

        {/* Digital Menu Grid */}
        <View style={{ paddingHorizontal: 20 }}>
          <Text style={{ fontSize: 17, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 12 }}>
            Thực Đơn Nhà Hàng
          </Text>

          {/* Menu Category Switcher */}
          <View style={{ flexDirection: 'row', backgroundColor: COLORS.slate[200], borderRadius: 12, padding: 3, marginBottom: 16 }}>
            {['MAIN', 'SIDE', 'DRINK'].map((cat) => (
              <TouchableOpacity
                key={cat}
                onPress={() => setActiveMenuTab(cat)}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  alignItems: 'center',
                  borderRadius: 10,
                  backgroundColor: activeMenuTab === cat ? '#ffffff' : 'transparent',
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: 'bold', color: activeMenuTab === cat ? COLORS.slate[900] : COLORS.slate[600] }}>
                  {cat === 'MAIN' ? 'Món Chính' : cat === 'SIDE' ? 'Món Phụ' : 'Đồ Uống'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Menu Items (from GET /restaurants/:id/dishes) */}
          {(dishes.length > 0 ? dishes : restaurant?.menu || [])
            .filter((m: any) => !m.category || m.category === activeMenuTab)
            .map((item: any, index: number) => (
              <View
                key={item._id || item.id || index}
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 14,
                  padding: 12,
                  marginBottom: 10,
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: COLORS.slate[200],
                }}
              >
                {item.image && (
                  <Image
                    source={{ uri: item.image }}
                    style={{ width: 60, height: 60, borderRadius: 10, marginRight: 12 }}
                  />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                    {item.name}
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.primary[600], marginTop: 4 }}>
                    {typeof item.price === 'number'
                      ? `${item.price.toLocaleString('vi-VN')}đ`
                      : item.price}
                  </Text>
                </View>
              </View>
            ))}
          {dishes.length === 0 && (!restaurant?.menu || restaurant.menu.length === 0) && (
            <Text style={{ fontSize: 13, color: COLORS.slate[500], textAlign: 'center', paddingVertical: 16 }}>
              {loadError || 'Nhà hàng chưa cập nhật thực đơn.'}
            </Text>
          )}
          {reviews.length > 0 && (
            <View style={{ marginTop: 18 }}>
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 10 }}>
                Đánh Giá Gần Đây ({reviews.length})
              </Text>
              {reviews.slice(0, 5).map((rev: any, idx: number) => (
                <View
                  key={rev._id || rev.id || idx}
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 8,
                    borderWidth: 1,
                    borderColor: COLORS.slate[200],
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800] }}>
                    {rev.userName || rev.tenNguoiDung || 'Khách hàng'}
                    {Number.isFinite(Number(rev.diemReview ?? rev.rating)) && Number(rev.diemReview ?? rev.rating) > 0
                      ? ` · ${Number(rev.diemReview ?? rev.rating)}★`
                      : ''}
                  </Text>
                  <Text style={{ fontSize: 12, color: COLORS.slate[600], marginTop: 4 }}>
                    {rev.noiDung || rev.comment}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Fixed Bottom CTA Bar */}
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: '#ffffff',
          paddingHorizontal: 20,
          paddingVertical: 14,
          borderTopWidth: 1,
          borderTopColor: COLORS.slate[200],
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View>
          <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>Mức giá tham khảo</Text>
          <Text style={{ fontSize: priceRange ? 15 : 13, fontWeight: priceRange ? 'bold' : '500', color: priceRange ? COLORS.primary[600] : COLORS.slate[500] }}>
            {priceRange ?? RESTAURANT_MISSING_LABELS.price}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => router.push(`/ai-planner?initialPrompt=${encodeURIComponent(`Food tour kết hợp với ${name ?? 'nhà hàng này'}`)}`)}
          style={{
            backgroundColor: COLORS.slate[900],
            paddingHorizontal: 20,
            paddingVertical: 14,
            borderRadius: 14,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Sparkles size={18} color={COLORS.primary[500]} style={{ marginRight: 8 }} />
          <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: 'bold' }}>
            TẠO LỘ TRÌNH AI
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
