/**
 * Chuẩn hoá validation, response và lỗi của `POST /restaurants/search-by-image`
 * (đồng bộ với User Web `aiIntegration.ts` và Core BE).
 * Không import React Native / Expo để chạy được với `node --test`.
 */

export const MAX_FOOD_IMAGE_BYTES = 8 * 1024 * 1024;

export const ALLOWED_FOOD_IMAGE_MIME = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export interface FoodNutrition {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingDesc: string | null;
}

export interface RecognizedFood {
  kind: 'recognized';
  foodName: string;
  confidence: number | null;
  isConfident: boolean;
  nutrition: FoodNutrition | null;
  englishName: string | null;
  similarDishes: string[];
  touristGuide: string | null;
  restaurants: any[];
}

export interface UnrecognizedFood {
  kind: 'unrecognized';
  message: string;
  confidence: number | null;
}

export type ImageSearchResult = RecognizedFood | UnrecognizedFood;

export const DEFAULT_UNRECOGNIZED_MESSAGE = 'Không nhận diện được món ăn trong ảnh';

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function inferMimeFromUri(uri?: string): string {
  if (!uri) return '';
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  return '';
}

export function validateFoodImageAsset(asset: {
  mimeType?: string;
  type?: string;
  fileSize?: number;
  size?: number;
  uri?: string;
}): string | null {
  const rawMime = (asset.mimeType || asset.type || inferMimeFromUri(asset.uri)).toLowerCase();
  if (!(ALLOWED_FOOD_IMAGE_MIME as readonly string[]).includes(rawMime)) {
    return 'Định dạng ảnh không được hỗ trợ (chỉ nhận JPEG, PNG, WEBP).';
  }
  const size = asset.fileSize ?? asset.size;
  if (typeof size === 'number') {
    if (size <= 0) {
      return 'Tệp ảnh rỗng, vui lòng chọn ảnh khác.';
    }
    if (size > MAX_FOOD_IMAGE_BYTES) {
      return 'Ảnh vượt quá dung lượng cho phép (tối đa 8MB).';
    }
  }
  return null;
}

export function parseFoodNutrition(raw: unknown): FoodNutrition | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const calories = finiteNumber(obj.calories);
  const proteinG = finiteNumber(obj.protein_g);
  const carbsG = finiteNumber(obj.carbs_g);
  const fatG = finiteNumber(obj.fat_g);
  if (calories === null || proteinG === null || carbsG === null || fatG === null) {
    return null;
  }
  return {
    calories,
    proteinG,
    carbsG,
    fatG,
    servingDesc: nonEmptyString(obj.serving_desc),
  };
}

export function parseImageSearchResponse(raw: unknown): ImageSearchResult {
  const body = asRecord(raw) ?? {};
  const confidenceRaw = finiteNumber(body.confidence);
  const confidence =
    confidenceRaw !== null && confidenceRaw >= 0 && confidenceRaw <= 1 ? confidenceRaw : null;
  const foodName = nonEmptyString(body.detectedFood);

  if (!foodName) {
    return {
      kind: 'unrecognized',
      message: nonEmptyString(body.message) ?? DEFAULT_UNRECOGNIZED_MESSAGE,
      confidence,
    };
  }

  return {
    kind: 'recognized',
    foodName,
    confidence,
    isConfident: body.isConfident !== false,
    nutrition: parseFoodNutrition(body.nutrition),
    englishName: nonEmptyString(body.englishName),
    similarDishes: Array.isArray(body.similarDishes)
      ? body.similarDishes.filter((d): d is string => nonEmptyString(d) !== null)
      : [],
    touristGuide: nonEmptyString(body.touristGuide),
    restaurants: Array.isArray(body.data) ? body.data : [],
  };
}

export type AiErrorKind = 'invalid_input' | 'too_large' | 'unavailable' | 'network' | 'unknown';

export interface AiRequestError {
  kind: AiErrorKind;
  status: number | null;
  message: string;
  retryable: boolean;
}

const DEFAULT_ERROR_MESSAGES: Record<AiErrorKind, string> = {
  invalid_input: 'Dữ liệu ảnh gửi lên không hợp lệ.',
  too_large: 'Ảnh vượt quá dung lượng cho phép (tối đa 8MB).',
  unavailable: 'Dịch vụ AI tạm thời không khả dụng, vui lòng thử lại sau.',
  network: 'Không thể kết nối tới máy chủ, vui lòng kiểm tra mạng và thử lại.',
  unknown: 'Đã xảy ra lỗi không mong muốn, vui lòng thử lại.',
};

function extractServerMessage(data: unknown): string | null {
  const obj = asRecord(data);
  if (!obj) return null;
  const msg = obj.message;
  if (Array.isArray(msg)) {
    const joined = msg.filter((m) => nonEmptyString(m) !== null).join(', ');
    return joined || null;
  }
  return nonEmptyString(msg);
}

export function classifyAiRequestError(error: unknown): AiRequestError {
  const err = asRecord(error) ?? {};
  const response = asRecord(err.response);
  const status = response ? finiteNumber(response.status) : null;
  const serverMessage = response ? extractServerMessage(response.data) : null;

  let kind: AiErrorKind;
  if (status === null) {
    kind = err.code === 'ERR_CANCELED' ? 'unknown' : 'network';
  } else if (status === 413) {
    kind = 'too_large';
  } else if (status === 400 || status === 422) {
    kind = 'invalid_input';
  } else if (status >= 500) {
    kind = 'unavailable';
  } else {
    kind = 'unknown';
  }

  return {
    kind,
    status,
    message: serverMessage ?? DEFAULT_ERROR_MESSAGES[kind],
    retryable: kind === 'unavailable' || kind === 'network' || kind === 'unknown',
  };
}
