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

export const DEFAULT_NEUTRAL_ITINERARY_PROMPT =
  'Lập lộ trình Food Tour phù hợp với vị trí xuất phát, ngân sách, thời gian và các tùy chọn đã chọn.';

export const DEFAULT_BUDGET_VND = 300000;
export const MIN_BUDGET_VND = 50000;
export const BUDGET_STEP_VND = 50000;

export function parseBudgetInput(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let normalizedDigits: string | null = null;
  if (/^\d+$/.test(trimmed)) {
    normalizedDigits = trimmed;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(trimmed)) {
    normalizedDigits = trimmed.replace(/\./g, '');
  }

  if (!normalizedDigits) return null;
  const value = Number(normalizedDigits);
  if (!Number.isSafeInteger(value) || value < MIN_BUDGET_VND) {
    return null;
  }
  return value;
}

export function stepBudgetValue(current: number | null, delta: 1 | -1): number {
  const base =
    typeof current === 'number' && Number.isSafeInteger(current) && current >= MIN_BUDGET_VND
      ? current
      : DEFAULT_BUDGET_VND;

  if (delta < 0) {
    return Math.max(MIN_BUDGET_VND, base - BUDGET_STEP_VND);
  }
  return base + BUDGET_STEP_VND;
}

export function formatBudgetVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}đ`;
}

export function formatItineraryDistanceKm(raw: unknown): string | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
  return `${raw} km`;
}

export function formatItineraryDurationMins(raw: unknown): string | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
  return `${Math.round(raw)}p`;
}

export function isValidItineraryCoordinatePair(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function buildMobileItineraryPayload(params: {
  prompt?: string;
  budget: number;
  selectedStops: number;
  routingMode: string;
  selectedTimeLabel: string;
  cuisines?: string[];
  dietaryRestrictions?: string[];
  lat?: number;
  lng?: number;
}) {
  if (
    typeof params.budget !== 'number' ||
    !Number.isSafeInteger(params.budget) ||
    params.budget < MIN_BUDGET_VND
  ) {
    throw new Error('Ngân sách không hợp lệ (tối thiểu 50.000đ).');
  }

  const slot =
    MOBILE_TIME_OPTIONS.find((t) => t.label === params.selectedTimeLabel) ??
    MOBILE_TIME_OPTIONS[2];

  const trimmedPrompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
  const basePrompt = trimmedPrompt || DEFAULT_NEUTRAL_ITINERARY_PROMPT;

  const extraParts: string[] = [];
  if (params.cuisines && params.cuisines.length > 0) {
    extraParts.push(`Ẩm thực: ${params.cuisines.join(', ')}`);
  }
  if (params.dietaryRestrictions && params.dietaryRestrictions.length > 0) {
    extraParts.push(`Chế độ ăn: ${params.dietaryRestrictions.join(', ')}`);
  }

  const finalPrompt =
    extraParts.length > 0 ? `${basePrompt} (${extraParts.join('; ')})` : basePrompt;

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
    prompt: finalPrompt,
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
