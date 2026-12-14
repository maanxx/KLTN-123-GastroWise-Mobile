/**
 * Contract validation, error classification, and Vietnamese helpers for
 * Core `/api/v1/nutrition/*` endpoints (N3a/N4 parity with User Web).
 * Pure TypeScript (no React Native imports) so `node --test` can run directly.
 */

export const NUTRITION_CONFIG = {
  REQUEST_TIMEOUT_MS: 35_000,
  SLOW_LOADING_HINT_MS: 8_000,
  DEFAULT_RETRY_AFTER_SECONDS: 60,
  MAX_RETRY_AFTER_SECONDS: 3_600,
  PORTION_MAX_GRAMS: 5_000,
  PORTION_MIN_COUNT: 1,
  PORTION_MAX_COUNT: 50,
  KEY_PATTERN: /^[a-z0-9_]{1,64}$/,
} as const;

export const NUTRITION_CORE_NOT_FOUND_MESSAGES = {
  DISH: 'Không tìm thấy món ăn trong dữ liệu dinh dưỡng',
  INGREDIENT: 'Không tìm thấy nguyên liệu trong dữ liệu dinh dưỡng',
} as const;

export type DataQuality = 'no_data' | 'reference_proxy' | 'recipe_derived';
export type MatchQuality = 'exact' | 'close' | 'proxy' | 'unmapped';
export type PortionUnit = 'grams' | 'size' | 'count';
export type PortionSize = 'S' | 'M' | 'L';

export interface NutrientValues {
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

export interface SourceCitation {
  source_id: string;
  name?: string | null;
  license: string;
  url?: string | null;
  citation?: string | null;
  verification?: string | null;
  usable_for_values: boolean;
  food_id: string;
  food_code?: string | null;
  description: string;
}

export interface DishContribution {
  ingredient_id: string;
  grams: number;
  match_quality: MatchQuality;
  match_note?: string | null;
  source: SourceCitation;
  nutrients: NutrientValues;
}

export interface DishReference {
  source: SourceCitation;
  match_quality: MatchQuality;
  match_note: string;
  per_100g: NutrientValues | null;
  portions: Record<string, number>;
}

export interface RecipeProvenance {
  status: 'pending_weighing' | 'weighed';
  measured_by?: string | null;
  measured_on?: string | null;
}

export interface DishSummary {
  dish_key: string;
  model_class?: string | null;
  name_vi: string;
  name_en?: string | null;
  data_quality: DataQuality;
  official: boolean;
  blockers: string[];
}

export interface DishListResponse {
  dishes: DishSummary[];
  recipe_provenance_blockers: string[];
}

export interface DishNutrition {
  dish_key: string;
  found: boolean;
  data_quality: DataQuality;
  blockers: string[];
  per_100g: NutrientValues | null;
  recipe_grams: number | null;
  serving_grams: number | null;
  per_serving: NutrientValues | null;
  contributions: DishContribution[];
  match_notes: Record<string, string>;
  references: DishReference[];
  recipe: RecipeProvenance | null;
  assumptions: string[];
}

export interface DishResponse {
  nutrition: DishNutrition;
  official: boolean;
  reference_values_included: boolean;
  reference_notice: string | null;
}

export type PortionRequest =
  | { unit: 'grams'; amount: number }
  | { unit: 'size'; size: PortionSize }
  | { unit: 'count'; amount: number };

export interface PortionResult {
  dish_key: string;
  unit: PortionUnit;
  amount: number | null;
  size: PortionSize | null;
  grams: number | null;
  portion_source: 'default_portion' | 'count_based' | 'user_confirmed' | null;
  nutrients: NutrientValues | null;
  reason: string | null;
}

export interface PortionResponse {
  dish_key: string;
  data_quality: DataQuality;
  official: boolean;
  portion: PortionResult;
  blockers: string[];
}

export interface IngredientLookup {
  ingredient_id: string;
  found: boolean;
  name_vi?: string | null;
  name_en?: string | null;
  state?: 'raw' | 'cooked' | 'processed' | null;
  match_quality?: MatchQuality | null;
  match_note?: string | null;
  source?: SourceCitation | null;
  per_100g: NutrientValues;
  eligible_for_recipe: boolean;
  blockers: string[];
}

export interface IngredientResponse {
  ingredient: IngredientLookup;
  official: boolean;
}

// --- Primitive guards ---

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isFiniteNonNegOrNull(value: unknown): value is number | null {
  if (value === null) return true;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isPositiveOrNull(value: unknown): value is number | null {
  return value === null || isPositiveNumber(value);
}

export function isValidNutritionKey(value: unknown): value is string {
  return typeof value === 'string' && NUTRITION_CONFIG.KEY_PATTERN.test(value);
}

function isDataQuality(value: unknown): value is DataQuality {
  return value === 'no_data' || value === 'reference_proxy' || value === 'recipe_derived';
}

function isMatchQuality(value: unknown): value is MatchQuality {
  return value === 'exact' || value === 'close' || value === 'proxy' || value === 'unmapped';
}

function isNutrientValues(value: unknown): value is NutrientValues {
  const obj = asRecord(value);
  if (!obj) return false;
  return (
    isFiniteNonNegOrNull(obj.energy_kcal) &&
    isFiniteNonNegOrNull(obj.protein_g) &&
    isFiniteNonNegOrNull(obj.carbs_g) &&
    isFiniteNonNegOrNull(obj.fat_g)
  );
}

function isSourceCitation(value: unknown): value is SourceCitation {
  const obj = asRecord(value);
  if (!obj) return false;
  return (
    isNonEmptyString(obj.source_id) &&
    isNonEmptyString(obj.license) &&
    typeof obj.usable_for_values === 'boolean' &&
    isNonEmptyString(obj.food_id) &&
    typeof obj.description === 'string'
  );
}

// --- Response contract validators ---

export function validateDishListResponse(raw: unknown): DishListResponse | null {
  const obj = asRecord(raw);
  if (!obj || !Array.isArray(obj.dishes) || !isStringArray(obj.recipe_provenance_blockers)) {
    return null;
  }

  const seenKeys = new Set<string>();
  const dishes: DishSummary[] = [];

  for (const item of obj.dishes) {
    const d = asRecord(item);
    if (!d) return null;
    if (
      !isValidNutritionKey(d.dish_key) ||
      !isNonEmptyString(d.name_vi) ||
      !isDataQuality(d.data_quality) ||
      typeof d.official !== 'boolean' ||
      !isStringArray(d.blockers)
    ) {
      return null;
    }
    if (d.official !== (d.data_quality === 'recipe_derived')) return null;
    if (seenKeys.has(d.dish_key)) return null;
    seenKeys.add(d.dish_key);

    dishes.push({
      dish_key: d.dish_key,
      model_class: typeof d.model_class === 'string' ? d.model_class : null,
      name_vi: d.name_vi,
      name_en: typeof d.name_en === 'string' ? d.name_en : null,
      data_quality: d.data_quality,
      official: d.official,
      blockers: d.blockers,
    });
  }

  return {
    dishes,
    recipe_provenance_blockers: obj.recipe_provenance_blockers,
  };
}

export function validateDishResponse(
  raw: unknown,
  expectedDishKey: string,
  expectedIncludeRef: boolean,
): DishResponse | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  if (
    typeof obj.official !== 'boolean' ||
    typeof obj.reference_values_included !== 'boolean' ||
    (obj.reference_notice !== null && typeof obj.reference_notice !== 'string')
  ) {
    return null;
  }

  const n = asRecord(obj.nutrition);
  if (!n) return null;
  if (
    n.dish_key !== expectedDishKey ||
    n.found !== true ||
    !isDataQuality(n.data_quality) ||
    !isStringArray(n.blockers) ||
    (n.per_100g !== null && !isNutrientValues(n.per_100g)) ||
    !isPositiveOrNull(n.recipe_grams) ||
    !isPositiveOrNull(n.serving_grams) ||
    (n.per_serving !== null && !isNutrientValues(n.per_serving)) ||
    !Array.isArray(n.contributions) ||
    !Array.isArray(n.references) ||
    !isStringArray(n.assumptions)
  ) {
    return null;
  }

  if (obj.official !== (n.data_quality === 'recipe_derived')) return null;
  if (!expectedIncludeRef && obj.reference_values_included) return null;

  if (obj.official) {
    if (!n.per_100g || !n.recipe_grams || n.contributions.length === 0 || n.blockers.length > 0) {
      return null;
    }
  } else {
    const leaksOfficial =
      n.per_100g !== null ||
      n.per_serving !== null ||
      n.recipe_grams !== null ||
      n.serving_grams !== null ||
      n.contributions.length > 0;
    if (leaksOfficial) return null;
  }

  for (const c of n.contributions) {
    const contrib = asRecord(c);
    if (
      !contrib ||
      !isValidNutritionKey(contrib.ingredient_id) ||
      !isPositiveNumber(contrib.grams) ||
      !isMatchQuality(contrib.match_quality) ||
      !isSourceCitation(contrib.source) ||
      !isNutrientValues(contrib.nutrients)
    ) {
      return null;
    }
  }

  for (const r of n.references) {
    const ref = asRecord(r);
    if (
      !ref ||
      !isSourceCitation(ref.source) ||
      !isMatchQuality(ref.match_quality) ||
      typeof ref.match_note !== 'string' ||
      (ref.per_100g !== null && !isNutrientValues(ref.per_100g)) ||
      !asRecord(ref.portions)
    ) {
      return null;
    }
    if (!obj.reference_values_included) {
      if (ref.per_100g !== null || Object.keys(asRecord(ref.portions) ?? {}).length > 0) {
        return null;
      }
    }
  }

  if (obj.reference_values_included && !isNonEmptyString(obj.reference_notice)) {
    return null;
  }

  return obj as unknown as DishResponse;
}

export function validateIngredientResponse(
  raw: unknown,
  expectedIngredientId: string,
): IngredientResponse | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj.official !== 'boolean') return null;
  const ing = asRecord(obj.ingredient);
  if (!ing) return null;
  if (
    ing.ingredient_id !== expectedIngredientId ||
    ing.found !== true ||
    !isNutrientValues(ing.per_100g) ||
    typeof ing.eligible_for_recipe !== 'boolean' ||
    !isStringArray(ing.blockers)
  ) {
    return null;
  }
  if (obj.official !== (ing.found && ing.eligible_for_recipe)) return null;
  if (!obj.official) {
    const p = ing.per_100g;
    if (p.energy_kcal !== null || p.protein_g !== null || p.carbs_g !== null || p.fat_g !== null) {
      return null;
    }
  }
  return obj as unknown as IngredientResponse;
}

export function validatePortionRequest(req: PortionRequest): boolean {
  if (req.unit === 'grams') {
    return (
      typeof req.amount === 'number' &&
      Number.isFinite(req.amount) &&
      req.amount > 0 &&
      req.amount <= NUTRITION_CONFIG.PORTION_MAX_GRAMS
    );
  }
  if (req.unit === 'size') {
    return req.size === 'S' || req.size === 'M' || req.size === 'L';
  }
  if (req.unit === 'count') {
    return (
      typeof req.amount === 'number' &&
      Number.isInteger(req.amount) &&
      req.amount >= NUTRITION_CONFIG.PORTION_MIN_COUNT &&
      req.amount <= NUTRITION_CONFIG.PORTION_MAX_COUNT
    );
  }
  return false;
}

export function validatePortionResponse(
  raw: unknown,
  expectedDishKey: string,
  req: PortionRequest,
): PortionResponse | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  if (
    obj.dish_key !== expectedDishKey ||
    !isDataQuality(obj.data_quality) ||
    typeof obj.official !== 'boolean' ||
    !isStringArray(obj.blockers)
  ) {
    return null;
  }
  if (obj.official !== (obj.data_quality === 'recipe_derived')) return null;

  const p = asRecord(obj.portion);
  if (!p || p.dish_key !== expectedDishKey) return null;
  if (p.unit !== req.unit) return null;
  if (req.unit === 'size' && p.size !== req.size) return null;
  if (req.unit !== 'size' && p.amount !== req.amount) return null;
  if (!isPositiveOrNull(p.grams)) return null;
  if (p.nutrients !== null && !isNutrientValues(p.nutrients)) return null;
  if (!obj.official && p.nutrients !== null) return null;
  if (p.nutrients !== null && p.grams === null) return null;

  return obj as unknown as PortionResponse;
}

// --- Error classification (parity with FE nutritionErrors.ts) ---

export type NutritionErrorKind =
  | 'api_unavailable'
  | 'not_found'
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'service_unavailable'
  | 'server_error'
  | 'timeout'
  | 'network'
  | 'invalid_input'
  | 'invalid_response'
  | 'unknown';

export type NutritionRequestContext = 'dish_list' | 'dish' | 'ingredient' | 'portion';

export interface NutritionErrorInfo {
  kind: NutritionErrorKind;
  status: number | null;
  title: string;
  message: string;
  action: string;
  retryable: boolean;
  retryAfterSeconds: number | null;
  occurredAt: number;
}

export class NutritionApiError extends Error {
  public readonly info: NutritionErrorInfo;

  constructor(info: NutritionErrorInfo) {
    super(info.message);
    this.name = 'NutritionApiError';
    this.info = info;
  }
}

const ERROR_COPY: Record<
  NutritionErrorKind,
  Pick<NutritionErrorInfo, 'title' | 'message' | 'action' | 'retryable'>
> = {
  api_unavailable: {
    title: 'Tính năng tra cứu dinh dưỡng chưa khả dụng',
    message: 'Máy chủ chưa bật API dinh dưỡng hoặc tài nguyên này chưa có.',
    action: 'Vui lòng quay lại sau.',
    retryable: true,
  },
  not_found: {
    title: 'Không tìm thấy dữ liệu',
    message: 'Dữ liệu bạn chọn không có trong bộ dữ liệu dinh dưỡng.',
    action: 'Hãy chọn mục khác trong danh sách.',
    retryable: false,
  },
  unauthorized: {
    title: 'Phiên đăng nhập không hợp lệ',
    message: 'Tra cứu dinh dưỡng không yêu cầu đăng nhập.',
    action: 'Vui lòng thử lại.',
    retryable: true,
  },
  forbidden: {
    title: 'Không có quyền truy cập',
    message: 'Bạn không có quyền truy cập dữ liệu này.',
    action: 'Vui lòng liên hệ quản trị viên nếu cần.',
    retryable: false,
  },
  rate_limited: {
    title: 'Bạn đang tra cứu quá nhanh',
    message: 'Hệ thống giới hạn số lần tra cứu mỗi phút để giữ dịch vụ ổn định.',
    action: 'Vui lòng chờ hết thời gian đếm ngược rồi thử lại.',
    retryable: true,
  },
  service_unavailable: {
    title: 'Dịch vụ dinh dưỡng tạm thời không khả dụng',
    message: 'Máy chủ có thể đang khởi động hoặc dịch vụ dinh dưỡng chưa được bật.',
    action: 'Vui lòng thử lại sau ít phút.',
    retryable: true,
  },
  server_error: {
    title: 'Máy chủ gặp lỗi',
    message: 'Đã xảy ra lỗi khi xử lý yêu cầu tra cứu dinh dưỡng.',
    action: 'Vui lòng thử lại sau.',
    retryable: true,
  },
  timeout: {
    title: 'Máy chủ phản hồi quá lâu',
    message: 'Máy chủ có thể đang khởi động lại (thường mất khoảng 30 giây).',
    action: 'Vui lòng đợi một lát rồi thử lại.',
    retryable: true,
  },
  network: {
    title: 'Không kết nối được tới máy chủ',
    message: 'Không nhận được phản hồi từ máy chủ.',
    action: 'Hãy kiểm tra kết nối mạng rồi thử lại.',
    retryable: true,
  },
  invalid_input: {
    title: 'Yêu cầu không hợp lệ',
    message: 'Thông số tra cứu hoặc khẩu phần không hợp lệ.',
    action: 'Hãy kiểm tra lại đầu vào.',
    retryable: false,
  },
  invalid_response: {
    title: 'Dữ liệu không hợp lệ',
    message: 'Dữ liệu dinh dưỡng nhận được không đúng định dạng hợp đồng.',
    action: 'Vui lòng thử lại sau.',
    retryable: true,
  },
  unknown: {
    title: 'Đã xảy ra lỗi',
    message: 'Không thể hoàn tất yêu cầu tra cứu dinh dưỡng.',
    action: 'Vui lòng thử lại.',
    retryable: true,
  },
};

export function buildNutritionError(
  kind: NutritionErrorKind,
  options: { status?: number | null; retryAfterSeconds?: number | null; now?: number } = {},
): NutritionErrorInfo {
  return {
    kind,
    status: options.status ?? null,
    ...ERROR_COPY[kind],
    retryAfterSeconds: kind === 'rate_limited' ? (options.retryAfterSeconds ?? null) : null,
    occurredAt: options.now ?? Date.now(),
  };
}

export function rateLimitDeadline(error: NutritionErrorInfo): number | null {
  if (error.kind !== 'rate_limited' || error.retryAfterSeconds === null) return null;
  return error.occurredAt + error.retryAfterSeconds * 1000;
}

function clampRetryAfter(seconds: number): number {
  return Math.min(Math.max(Math.ceil(seconds), 1), NUTRITION_CONFIG.MAX_RETRY_AFTER_SECONDS);
}

export function resolveRetryAfterSeconds(response: Record<string, unknown>): number {
  const fromBody = asRecord(response.data)?.retryAfterSeconds;
  if (typeof fromBody === 'number' && Number.isFinite(fromBody) && fromBody > 0) {
    return clampRetryAfter(fromBody);
  }
  const headers = asRecord(response.headers);
  const rawHeader = headers?.['retry-after'] ?? headers?.['Retry-After'];
  const fromHeader = typeof rawHeader === 'string' ? Number(rawHeader.trim()) : Number.NaN;
  if (Number.isFinite(fromHeader) && fromHeader > 0) {
    return clampRetryAfter(fromHeader);
  }
  return NUTRITION_CONFIG.DEFAULT_RETRY_AFTER_SECONDS;
}

function isEntityNotFound(context: NutritionRequestContext, data: unknown): boolean {
  const msg = asRecord(data)?.message;
  if (typeof msg !== 'string') return false;
  if (context === 'dish' || context === 'portion') {
    return msg.startsWith(NUTRITION_CORE_NOT_FOUND_MESSAGES.DISH);
  }
  if (context === 'ingredient') {
    return msg.startsWith(NUTRITION_CORE_NOT_FOUND_MESSAGES.INGREDIENT);
  }
  return false;
}

export function classifyNutritionError(
  error: unknown,
  context: NutritionRequestContext,
  now: number = Date.now(),
): NutritionErrorInfo {
  if (error instanceof NutritionApiError) return error.info;

  const err = asRecord(error) ?? {};
  const response = asRecord(err.response);
  const status = response && typeof response.status === 'number' ? response.status : null;

  if (!response || status === null) {
    const code = typeof err.code === 'string' ? err.code : '';
    if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
      return buildNutritionError('timeout', { now });
    }
    if (code === 'ERR_CANCELED') {
      return buildNutritionError('unknown', { now });
    }
    return buildNutritionError('network', { now });
  }

  let kind: NutritionErrorKind = 'unknown';
  if (status === 404) {
    kind = isEntityNotFound(context, response.data) ? 'not_found' : 'api_unavailable';
  } else if (status === 401) kind = 'unauthorized';
  else if (status === 403) kind = 'forbidden';
  else if (status === 429) kind = 'rate_limited';
  else if (status === 400 || status === 413 || status === 422) kind = 'invalid_input';
  else if (status === 502 || status === 503 || status === 504) kind = 'service_unavailable';
  else if (status >= 500) kind = 'server_error';

  return buildNutritionError(kind, {
    status,
    retryAfterSeconds: kind === 'rate_limited' ? resolveRetryAfterSeconds(response) : null,
    now,
  });
}

// --- Display helpers ---

export const DATA_QUALITY_META: Record<
  DataQuality,
  { label: string; bg: string; text: string; border: string }
> = {
  recipe_derived: {
    label: 'Dữ liệu chính thức',
    bg: '#ecfdf5',
    text: '#047857',
    border: '#a7f3d0',
  },
  reference_proxy: {
    label: 'Chỉ có tham chiếu',
    bg: '#fffbeb',
    text: '#b45309',
    border: '#fde68a',
  },
  no_data: {
    label: 'Chưa đủ điều kiện công bố',
    bg: '#f1f5f9',
    text: '#475569',
    border: '#cbd5e1',
  },
};

export function formatNutrient(value: number | null | undefined, unit: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Chưa có dữ liệu';
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${formatted} ${unit}`;
}

export function parsePortionGramsInput(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0 || num > NUTRITION_CONFIG.PORTION_MAX_GRAMS) return null;
  return num;
}

export function parsePortionCountInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (
    !Number.isInteger(num) ||
    num < NUTRITION_CONFIG.PORTION_MIN_COUNT ||
    num > NUTRITION_CONFIG.PORTION_MAX_COUNT
  ) {
    return null;
  }
  return num;
}
