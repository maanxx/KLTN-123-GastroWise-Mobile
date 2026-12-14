import React from 'react';
import { Text, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { COLORS } from '../constants';
import {
  RESTAURANT_MISSING_LABELS,
  formatRating,
  getRestaurantPriceRange,
  getRestaurantRating,
  type RestaurantLike,
} from '../lib/restaurant/display';

/**
 * Price range from the backend, or "Chưa có thông tin giá" (Session 52, Q112).
 * Never substitutes a default price.
 */
export function PriceText({ restaurant, size = 12 }: { restaurant: RestaurantLike; size?: number }) {
  const price = getRestaurantPriceRange(restaurant);
  return (
    <Text
      numberOfLines={1}
      style={{
        fontSize: price ? size : size - 1,
        fontWeight: price ? 'bold' : '500',
        color: price ? COLORS.primary[600] : COLORS.slate[400],
        flexShrink: 1,
      }}
    >
      {price ?? RESTAURANT_MISSING_LABELS.price}
    </Text>
  );
}

/**
 * Star rating when the restaurant has a real rating, otherwise "Chưa có đánh giá".
 * Never substitutes a default score (previously 4.8).
 */
export function RatingInline({
  restaurant,
  size = 12,
  badge = false,
}: {
  restaurant: RestaurantLike;
  size?: number;
  badge?: boolean;
}) {
  const ratingText = formatRating(getRestaurantRating(restaurant));
  const containerStyle = badge
    ? {
        flexDirection: 'row' as const,
        alignItems: 'center' as const,
        backgroundColor: ratingText ? '#fef3c7' : COLORS.slate[100],
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
      }
    : { flexDirection: 'row' as const, alignItems: 'center' as const };

  if (!ratingText) {
    return (
      <View style={containerStyle}>
        <Text style={{ fontSize: size - 1, color: COLORS.slate[400] }}>{RESTAURANT_MISSING_LABELS.rating}</Text>
      </View>
    );
  }

  return (
    <View style={containerStyle}>
      <Star size={size + (badge ? 2 : 0)} color="#d97706" fill="#d97706" style={{ marginRight: badge ? 4 : 2 }} />
      <Text style={{ fontSize: size, fontWeight: 'bold', color: '#b45309' }}>{ratingText}</Text>
    </View>
  );
}
