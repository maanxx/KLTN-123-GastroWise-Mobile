import React, { useEffect, useState } from 'react';
import { Image, Text, View, type ImageStyle, type StyleProp } from 'react-native';
import { ImageOff } from 'lucide-react-native';
import { COLORS } from '../constants';
import { RESTAURANT_MISSING_LABELS, isHttpUrl } from '../lib/restaurant/display';

interface RestaurantImageProps {
  /** Real image URL from the backend, or `null` when the restaurant has no image. */
  uri: string | null;
  style: StyleProp<ImageStyle>;
  /** Hide the text label on very small thumbnails. */
  compact?: boolean;
}

/**
 * Restaurant photo with an honest placeholder (Session 52, R02, Q112):
 * no stock photo is ever substituted. A missing or broken image shows
 * "Chưa có hình ảnh" on a neutral background.
 */
export function RestaurantImage({ uri, style, compact = false }: RestaurantImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!isHttpUrl(uri) || failed) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={RESTAURANT_MISSING_LABELS.image}
        style={[
          style as any,
          { backgroundColor: COLORS.slate[100], alignItems: 'center', justifyContent: 'center' },
        ]}
      >
        <ImageOff size={compact ? 20 : 28} color={COLORS.slate[400]} />
        {!compact && (
          <Text style={{ marginTop: 6, fontSize: 12, color: COLORS.slate[500] }}>
            {RESTAURANT_MISSING_LABELS.image}
          </Text>
        )}
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={style}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}
