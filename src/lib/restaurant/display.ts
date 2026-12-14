/**
 * Honest display helpers for restaurant data (Session 52, Mobile-1, R01/R02/R20, Q184/Q112).
 *
 * The backend may return `null`, `undefined`, an empty string or a missing field for any
 * optional restaurant attribute. These helpers never invent a value: when a field is
 * missing they return `null`, and screens show a neutral "Chưa có ..." label instead of a
 * fake phone number, stock photo, default price, default rating or default address.
 *
 * Pure TypeScript (no React Native imports) so it runs under `node --test`.
 */

export type RestaurantLike = Record<string, unknown> | null | undefined;

export const RESTAURANT_MISSING_LABELS = {
  name: 'Chưa có tên nhà hàng',
  address: 'Chưa có địa chỉ',
  price: 'Chưa có thông tin giá',
  hours: 'Chưa có giờ hoạt động',
  phone: 'Chưa có số điện thoại',
  image: 'Chưa có hình ảnh',
  rating: 'Chưa có đánh giá',
} as const;

/** Same wording as the User Web hero badge (`RestaurantHero.tsx`). */
export const RESTAURANT_CLOSED_LABEL = 'Đang tạm đóng cửa';

const MIN_PHONE_DIGITS = 8;
const MAX_PHONE_DIGITS = 15;

/** Returns the trimmed string, or `null` for anything that is not a non-blank string. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstText(restaurant: RestaurantLike, keys: readonly string[]): string | null {
  if (!restaurant || typeof restaurant !== 'object') return null;
  for (const key of keys) {
    const text = cleanText(restaurant[key]);
    if (text) return text;
  }
  return null;
}

export function getRestaurantName(restaurant: RestaurantLike): string | null {
  return firstText(restaurant, ['name', 'tenQuan']);
}

export function getRestaurantAddress(restaurant: RestaurantLike): string | null {
  return firstText(restaurant, ['address', 'diaChi']);
}

export function getRestaurantPriceRange(restaurant: RestaurantLike): string | null {
  return firstText(restaurant, ['priceRange', 'giaCa']);
}

export function getRestaurantOpeningHours(restaurant: RestaurantLike): string | null {
  return firstText(restaurant, ['openingHours', 'gioMoCua', 'openTime']);
}

/** First tag (comma separated `tags` string) or first `cuisineTypes` entry; `null` if none. */
export function getRestaurantCuisineLabel(restaurant: RestaurantLike): string | null {
  if (!restaurant || typeof restaurant !== 'object') return null;
  const tags = cleanText(restaurant.tags);
  if (tags) {
    const first = cleanText(tags.split(',')[0]);
    if (first) return first;
  }
  const cuisineTypes = restaurant.cuisineTypes;
  if (Array.isArray(cuisineTypes)) {
    for (const entry of cuisineTypes) {
      const text = cleanText(entry);
      if (text) return text;
    }
  }
  return cleanText(restaurant.cuisineType);
}

/** Only absolute http(s) URLs are accepted as images; anything else counts as "no image". */
export function isHttpUrl(value: unknown): value is string {
  const text = cleanText(value);
  return text !== null && /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(text);
}

export function getRestaurantImageUrl(restaurant: RestaurantLike): string | null {
  if (!restaurant || typeof restaurant !== 'object') return null;
  for (const key of ['coverImage', 'image', 'hinhAnh', 'avatarUrl']) {
    const value = restaurant[key];
    if (isHttpUrl(value)) return value.trim();
  }
  return null;
}

/**
 * Normalises a phone number for dialing. Accepts digits with spaces, dots, dashes or
 * parentheses and an optional leading `+`. Returns `null` when the value is missing or
 * does not contain a plausible number of digits (8-15, ITU E.164 upper bound).
 */
export function normalizePhoneForDial(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  if (!/^\+?[\d\s.\-()]+$/.test(text)) return null;
  const hasPlus = text.startsWith('+');
  const digits = text.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS || digits.length > MAX_PHONE_DIGITS) return null;
  return hasPlus ? `+${digits}` : digits;
}

export interface RestaurantPhone {
  /** Text as provided by the backend (trimmed), shown to the user. */
  display: string;
  /** Digits (optionally with leading `+`) used to build the `tel:` URL. */
  dial: string;
}

export function getRestaurantPhone(restaurant: RestaurantLike): RestaurantPhone | null {
  if (!restaurant || typeof restaurant !== 'object') return null;
  for (const key of ['phone', 'contactPhone', 'soDienThoai']) {
    const dial = normalizePhoneForDial(restaurant[key]);
    if (dial) return { display: cleanText(restaurant[key]) as string, dial };
  }
  return null;
}

/** `tel:` URL for a valid phone, `null` otherwise (never builds `tel:` from empty data). */
export function buildTelUrl(phone: unknown): string | null {
  const dial = normalizePhoneForDial(phone);
  return dial ? `tel:${dial}` : null;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export interface Coordinates {
  lat: number;
  lon: number;
}

/** Valid WGS84 coordinates, excluding the `[0, 0]` placeholder; `null` otherwise. */
export function getRestaurantCoordinates(restaurant: RestaurantLike): Coordinates | null {
  if (!restaurant || typeof restaurant !== 'object') return null;
  let lat = toFiniteNumber(restaurant.lat);
  let lon = toFiniteNumber(restaurant.lon ?? restaurant.lng);
  if (lat === null || lon === null) {
    const location = restaurant.location as { coordinates?: unknown } | null | undefined;
    const coords = location && Array.isArray(location.coordinates) ? location.coordinates : null;
    if (coords && coords.length >= 2) {
      lon = toFiniteNumber(coords[0]);
      lat = toFiniteNumber(coords[1]);
    }
  }
  if (lat === null || lon === null) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (lat === 0 && lon === 0) return null;
  return { lat, lon };
}

/**
 * Google Maps search URL built from real coordinates, else from the real address.
 * Returns `null` when neither exists, so the "Chỉ đường" action can be hidden.
 */
export function buildDirectionsUrl(restaurant: RestaurantLike): string | null {
  const coords = getRestaurantCoordinates(restaurant);
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lon}`;
  }
  const address = getRestaurantAddress(restaurant);
  if (address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  }
  return null;
}

/**
 * Rating on a 5-point scale, or `null` when the restaurant has no real rating.
 * The backend marks "no rating" with `ratingSource: 'none'` or `ratingScale: 'default'`
 * (it currently sends a neutral 3.0 in that case, which must not be shown as a score).
 */
export function getRestaurantRating(restaurant: RestaurantLike): number | null {
  if (!restaurant || typeof restaurant !== 'object') return null;
  if (restaurant.ratingSource === 'none' || restaurant.ratingScale === 'default') return null;
  const raw = toFiniteNumber(restaurant.rating) ?? toFiniteNumber(restaurant.diemTrungBinh);
  if (raw === null || raw <= 0) return null;
  const fivePoint = raw > 5 ? raw / 2 : raw;
  if (fivePoint > 5) return null;
  return fivePoint;
}

export function formatRating(rating: number | null): string | null {
  return rating === null ? null : rating.toFixed(1);
}

export type RestaurantOperatingStatus = 'open' | 'closed' | 'unknown';

/** Backend `status` only; a missing status is `unknown`, never assumed open. */
export function getRestaurantOperatingStatus(restaurant: RestaurantLike): RestaurantOperatingStatus {
  if (!restaurant || typeof restaurant !== 'object') return 'unknown';
  const status = cleanText(restaurant.status)?.toLowerCase();
  if (status === 'closed') return 'closed';
  if (status === 'open') return 'open';
  return 'unknown';
}

/** Distance label in km, or `null` (no "Gần bạn" claim without a real distance). */
export function formatDistanceKm(value: unknown): string | null {
  const distance = toFiniteNumber(value);
  if (distance === null || distance < 0) return null;
  return `${distance}km`;
}
