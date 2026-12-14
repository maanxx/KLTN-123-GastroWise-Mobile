/**
 * Pure TypeScript logic & constants for Taste DNA (parity with User Web `taste-dna.ts` & `tasteDnaForm.ts`).
 * No React Native imports so `node --test` can run directly.
 */

export const TASTE_DIMENSIONS = [
  { key: 'spicy', label: 'Cay nồng' },
  { key: 'sweet', label: 'Ngọt ngào' },
  { key: 'sour', label: 'Chua thanh' },
  { key: 'salty', label: 'Mặn mà' },
  { key: 'umami', label: 'Đậm đà (umami)' },
  { key: 'bitter', label: 'Đắng nhẹ' },
] as const;

export type TasteDimensionKey = (typeof TASTE_DIMENSIONS)[number]['key'];

export const TASTE_CUISINE_OPTIONS = [
  'Món Việt Truyền Thống',
  'Lẩu & Nướng Hàn/Nhật',
  'Hải Sản Tươi Sống',
  'Đồ Ăn Chay',
  'Cà Phê & Trà Sữa',
  'Món Âu & Pizza',
  'Món Thái Cay',
  'Dimsum & Điểm Tâm',
] as const;

export const TASTE_DIETARY_OPTIONS = [
  'Ăn thuần chay (Vegan)',
  'Không cay',
  'Không mì chính / Bột ngọt',
  'Dị ứng hải sản',
  'Ít đường / Low-carb',
  'Kiêng dầu mỡ',
] as const;

export const TASTE_DISLIKED_SUGGESTIONS = [
  'Hành tây',
  'Ngò rí / Rau mùi',
  'Mắm tôm',
  'Nội tạng',
  'Ớt',
  'Đậu phộng',
] as const;

export const TASTE_BUDGET_OPTIONS = [
  { value: 'budget', label: 'Bình dân' },
  { value: 'medium', label: 'Tầm trung' },
  { value: 'fine_dining', label: 'Cao cấp' },
] as const;

export type TasteBudgetPreference = (typeof TASTE_BUDGET_OPTIONS)[number]['value'];

export const TASTE_QUIZ_SPICY_OPTIONS = [
  { value: 'none', label: 'Không ăn cay' },
  { value: 'mild', label: 'Cay nhẹ' },
  { value: 'medium', label: 'Cay vừa' },
  { value: 'hot', label: 'Cay nhiều' },
  { value: 'extreme', label: 'Siêu cay' },
] as const;

export const TASTE_QUIZ_SWEET_OPTIONS = [
  { value: 'low', label: 'Ít ngọt' },
  { value: 'moderate', label: 'Ngọt vừa' },
  { value: 'high', label: 'Rất hảo ngọt' },
] as const;

export const TASTE_QUIZ_SAVORY_OPTIONS = [
  { value: 'light', label: 'Thanh đạm' },
  { value: 'balanced', label: 'Cân bằng' },
  { value: 'rich_umami', label: 'Đậm đà' },
] as const;

export type TasteQuizSpicyLevel = (typeof TASTE_QUIZ_SPICY_OPTIONS)[number]['value'];
export type TasteQuizSweetTooth = (typeof TASTE_QUIZ_SWEET_OPTIONS)[number]['value'];
export type TasteQuizSavoryPreference = (typeof TASTE_QUIZ_SAVORY_OPTIONS)[number]['value'];

export const TASTE_LIST_LIMITS = {
  MAX_ITEMS: 30,
  MAX_ITEM_LENGTH: 60,
} as const;

export interface TasteDnaProfile {
  _id?: string;
  userId?: string;
  spicy: number;
  sweet: number;
  sour: number;
  salty: number;
  umami: number;
  bitter: number;
  favoriteCuisines: string[];
  dietaryRestrictions: string[];
  dislikedIngredients: string[];
  budgetPreference: string;
  confidenceScore: number;
  interactionCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export type TasteScores = Record<TasteDimensionKey, number>;

export interface TasteDnaFormState {
  scores: TasteScores;
  favoriteCuisines: string[];
  dietaryRestrictions: string[];
  dislikedIngredients: string[];
  budgetPreference: TasteBudgetPreference | null;
}

export interface TasteDnaUpdatePayload {
  spicy?: number;
  sweet?: number;
  sour?: number;
  salty?: number;
  umami?: number;
  bitter?: number;
  favoriteCuisines?: string[];
  dietaryRestrictions?: string[];
  dislikedIngredients?: string[];
  budgetPreference?: TasteBudgetPreference;
}

export interface TasteQuizAnswers {
  spicyLevel: TasteQuizSpicyLevel | null;
  sweetTooth: TasteQuizSweetTooth | null;
  savoryPreference: TasteQuizSavoryPreference | null;
  cuisines: string[];
  dietary: string[];
  budget: TasteBudgetPreference | null;
}

export interface TasteQuizPayload {
  spicyLevel: TasteQuizSpicyLevel;
  sweetTooth: TasteQuizSweetTooth;
  savoryPreference: TasteQuizSavoryPreference;
  cuisines: string[];
  dietary?: string[];
  budget?: TasteBudgetPreference;
}

const BUDGET_VALUES: readonly string[] = TASTE_BUDGET_OPTIONS.map((o) => o.value);

export function roundScore(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

export function isTasteBudget(value: unknown): value is TasteBudgetPreference {
  return typeof value === 'string' && BUDGET_VALUES.includes(value);
}

export function normalizeTasteItem(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned : null;
}

export function normalizeTasteList(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    const item = normalizeTasteItem(raw);
    if (!item) continue;
    const key = item.toLocaleLowerCase('vi');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function listIncludes(list: readonly string[], item: string): boolean {
  const key = item.toLocaleLowerCase('vi');
  return list.some((x) => x.toLocaleLowerCase('vi') === key);
}

export type AddTasteItemResult =
  | { ok: true; list: string[] }
  | { ok: false; message: string };

export function addTasteItem(list: readonly string[], raw: string): AddTasteItemResult {
  const item = normalizeTasteItem(raw);
  if (!item) return { ok: false, message: 'Vui lòng nhập nội dung.' };
  if (item.length > TASTE_LIST_LIMITS.MAX_ITEM_LENGTH) {
    return {
      ok: false,
      message: `Tối đa ${TASTE_LIST_LIMITS.MAX_ITEM_LENGTH} ký tự mỗi mục.`,
    };
  }
  if (listIncludes(list, item)) {
    return { ok: false, message: 'Mục này đã có trong danh sách.' };
  }
  if (list.length >= TASTE_LIST_LIMITS.MAX_ITEMS) {
    return { ok: false, message: `Tối đa ${TASTE_LIST_LIMITS.MAX_ITEMS} mục.` };
  }
  return { ok: true, list: [...list, item] };
}

export function toggleTasteItem(list: readonly string[], item: string): string[] {
  if (listIncludes(list, item)) {
    const key = item.toLocaleLowerCase('vi');
    return list.filter((x) => x.toLocaleLowerCase('vi') !== key);
  }
  const added = addTasteItem(list, item);
  return added.ok ? added.list : [...list];
}

export function removeTasteItem(list: readonly string[], item: string): string[] {
  return list.filter((x) => x !== item);
}

export function parseTasteDnaProfile(raw: unknown): TasteDnaProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const scoreKeys: TasteDimensionKey[] = ['spicy', 'sweet', 'sour', 'salty', 'umami', 'bitter'];
  for (const key of scoreKeys) {
    const val = obj[key];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 1) {
      return null;
    }
  }
  const confidenceScore = obj.confidenceScore;
  if (
    typeof confidenceScore !== 'number' ||
    !Number.isFinite(confidenceScore) ||
    confidenceScore < 0 ||
    confidenceScore > 1
  ) {
    return null;
  }
  return {
    _id: typeof obj._id === 'string' ? obj._id : undefined,
    userId: typeof obj.userId === 'string' ? obj.userId : undefined,
    spicy: obj.spicy as number,
    sweet: obj.sweet as number,
    sour: obj.sour as number,
    salty: obj.salty as number,
    umami: obj.umami as number,
    bitter: obj.bitter as number,
    favoriteCuisines: Array.isArray(obj.favoriteCuisines)
      ? obj.favoriteCuisines.filter((x): x is string => typeof x === 'string')
      : [],
    dietaryRestrictions: Array.isArray(obj.dietaryRestrictions)
      ? obj.dietaryRestrictions.filter((x): x is string => typeof x === 'string')
      : [],
    dislikedIngredients: Array.isArray(obj.dislikedIngredients)
      ? obj.dislikedIngredients.filter((x): x is string => typeof x === 'string')
      : [],
    budgetPreference: typeof obj.budgetPreference === 'string' ? obj.budgetPreference : 'medium',
    confidenceScore,
    interactionCount:
      typeof obj.interactionCount === 'number' && Number.isInteger(obj.interactionCount)
        ? obj.interactionCount
        : 0,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : undefined,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function profileToForm(profile: TasteDnaProfile): TasteDnaFormState {
  const scores = {} as TasteScores;
  for (const { key } of TASTE_DIMENSIONS) {
    scores[key] = roundScore(profile[key]);
  }
  return {
    scores,
    favoriteCuisines: normalizeTasteList(profile.favoriteCuisines),
    dietaryRestrictions: normalizeTasteList(profile.dietaryRestrictions),
    dislikedIngredients: normalizeTasteList(profile.dislikedIngredients),
    budgetPreference: isTasteBudget(profile.budgetPreference) ? profile.budgetPreference : null,
  };
}

function listsEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => item === b[idx]);
}

export function buildTasteDnaUpdatePayload(
  profile: TasteDnaProfile,
  form: TasteDnaFormState,
): TasteDnaUpdatePayload {
  const payload: TasteDnaUpdatePayload = {};

  for (const { key } of TASTE_DIMENSIONS) {
    if (roundScore(form.scores[key]) !== roundScore(profile[key])) {
      payload[key] = roundScore(form.scores[key]);
    }
  }

  const favs = normalizeTasteList(form.favoriteCuisines);
  if (!listsEqual(favs, normalizeTasteList(profile.favoriteCuisines))) {
    payload.favoriteCuisines = favs;
  }

  const dietary = normalizeTasteList(form.dietaryRestrictions);
  if (!listsEqual(dietary, normalizeTasteList(profile.dietaryRestrictions))) {
    payload.dietaryRestrictions = dietary;
  }

  const disliked = normalizeTasteList(form.dislikedIngredients);
  if (!listsEqual(disliked, normalizeTasteList(profile.dislikedIngredients))) {
    payload.dislikedIngredients = disliked;
  }

  if (form.budgetPreference && form.budgetPreference !== profile.budgetPreference) {
    payload.budgetPreference = form.budgetPreference;
  }

  return payload;
}

export function initialQuizAnswers(profile: TasteDnaProfile): TasteQuizAnswers {
  return {
    spicyLevel: null,
    sweetTooth: null,
    savoryPreference: null,
    cuisines: normalizeTasteList(profile.favoriteCuisines),
    dietary: normalizeTasteList(profile.dietaryRestrictions),
    budget: isTasteBudget(profile.budgetPreference) ? profile.budgetPreference : null,
  };
}

export function buildTasteQuizPayload(answers: TasteQuizAnswers): TasteQuizPayload | null {
  if (!answers.spicyLevel || !answers.sweetTooth || !answers.savoryPreference) {
    return null;
  }
  const payload: TasteQuizPayload = {
    spicyLevel: answers.spicyLevel,
    sweetTooth: answers.sweetTooth,
    savoryPreference: answers.savoryPreference,
    cuisines: normalizeTasteList(answers.cuisines),
  };
  const dietary = normalizeTasteList(answers.dietary);
  if (dietary.length > 0) {
    payload.dietary = dietary;
  }
  if (answers.budget) {
    payload.budget = answers.budget;
  }
  return payload;
}
