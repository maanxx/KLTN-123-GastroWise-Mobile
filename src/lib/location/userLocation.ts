import * as Location from 'expo-location';

export interface ValidCoordinates {
  lat: number;
  lon: number;
}

export type UserLocationResult =
  | { status: 'granted'; coords: ValidCoordinates }
  | { status: 'denied'; message: string }
  | { status: 'unavailable'; message: string };

export function isValidCoordinatePair(lat: unknown, lon: unknown): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat === 0 && lon === 0) return false;
  return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

/**
 * Xin quyền vị trí foreground và lấy tọa độ hiện tại của thiết bị.
 * Không bao giờ trả tọa độ mặc định/giả lập khi người dùng từ chối quyền hoặc GPS lỗi.
 */
export async function requestCurrentUserLocation(): Promise<UserLocationResult> {
  try {
    const existing = await Location.getForegroundPermissionsAsync();
    let finalStatus = existing.status;

    if (finalStatus !== 'granted') {
      const requested = await Location.requestForegroundPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      return {
        status: 'denied',
        message: 'Bạn chưa cấp quyền vị trí. Vui lòng bật quyền vị trí trong Cài đặt hoặc chuyển sang danh sách tất cả nhà hàng.',
      };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    const lat = position?.coords?.latitude;
    const lon = position?.coords?.longitude;
    if (!isValidCoordinatePair(lat, lon)) {
      return {
        status: 'unavailable',
        message: 'Không thể xác định tọa độ hợp lệ từ thiết bị lúc này.',
      };
    }

    return {
      status: 'granted',
      coords: { lat, lon },
    };
  } catch {
    return {
      status: 'unavailable',
      message: 'Không thể lấy vị trí hiện tại. Vui lòng kiểm tra dịch vụ định vị (GPS) trên thiết bị.',
    };
  }
}

/**
 * Chỉ đọc vị trí nếu người dùng ĐÃ cấp quyền trước đó.
 * Không bao giờ hiển thị hộp thoại xin quyền (phù hợp cho Home mount / pull-to-refresh).
 */
export async function getOptionalUserLocationIfPermitted(): Promise<UserLocationResult> {
  try {
    const existing = await Location.getForegroundPermissionsAsync();
    if (existing.status !== 'granted') {
      return {
        status: 'denied',
        message: 'Chưa có quyền vị trí.',
      };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    const lat = position?.coords?.latitude;
    const lon = position?.coords?.longitude;
    if (!isValidCoordinatePair(lat, lon)) {
      return {
        status: 'unavailable',
        message: 'Không thể xác định tọa độ hợp lệ.',
      };
    }

    return {
      status: 'granted',
      coords: { lat, lon },
    };
  } catch {
    return {
      status: 'unavailable',
      message: 'Không thể lấy vị trí hiện tại.',
    };
  }
}
