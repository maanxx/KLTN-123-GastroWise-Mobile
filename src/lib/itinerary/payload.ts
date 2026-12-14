export interface MobileTimeSlotOption {
  label: string;
  start_time: string;
  end_time: string;
}

export const MOBILE_TIME_OPTIONS: MobileTimeSlotOption[] = [
  { label: 'Buổi Trưa (11:00 - 13:30)', start_time: '11:00', end_time: '13:30' },
  { label: 'Buổi Chiều (14:00 - 17:00)', start_time: '14:00', end_time: '17:00' },
  { label: 'Buổi Tối (18:00 - 21:30)', start_time: '18:00', end_time: '21:30' },
  { label: 'Cả Ngày (10:00 - 22:00)', start_time: '10:00', end_time: '22:00' },
];

export function isValidItineraryCoordinatePair(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function buildMobileItineraryPayload(params: {
  prompt: string;
  budget: number;
  selectedStops: number;
  routingMode: string;
  selectedTimeLabel: string;
  startLocation?: string;
  cuisines?: string[];
  dietaryRestrictions?: string[];
  lat?: number;
  lng?: number;
}) {
  const slot =
    MOBILE_TIME_OPTIONS.find((t) => t.label === params.selectedTimeLabel) ??
    MOBILE_TIME_OPTIONS[2];

  const promptParts = [params.prompt.trim()];
  const startAddr = params.startLocation?.trim();
  if (startAddr) {
    promptParts.push(`Khu vực xuất phát: ${startAddr}`);
  }
  if (params.cuisines && params.cuisines.length > 0) {
    promptParts.push(`Ẩm thực: ${params.cuisines.join(', ')}`);
  }
  if (params.dietaryRestrictions && params.dietaryRestrictions.length > 0) {
    promptParts.push(`Chế độ ăn: ${params.dietaryRestrictions.join(', ')}`);
  }

  const payload: {
    prompt: string;
    budget: number;
    start_time: string;
    end_time: string;
    desired_stops: number;
    routing_mode: string;
    lat?: number;
    lng?: number;
  } = {
    prompt: promptParts.filter(Boolean).join(' • '),
    budget: params.budget,
    start_time: slot.start_time,
    end_time: slot.end_time,
    desired_stops: params.selectedStops,
    routing_mode: params.routingMode,
  };

  if (isValidItineraryCoordinatePair(params.lat, params.lng)) {
    payload.lat = params.lat;
    payload.lng = params.lng;
  }

  return payload;
}
