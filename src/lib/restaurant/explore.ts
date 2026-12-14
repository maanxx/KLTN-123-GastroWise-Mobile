/**
 * Nghiệp vụ Khám phá nhà hàng (Explore) đồng bộ với User Web & Backend Core `QueryRestaurantsDto`.
 * File thuần TypeScript (không import React Native / Expo) để unit test trực tiếp bằng `node --test`.
 */

export const EXPLORE_PAGE_LIMIT = 16;
export const EXPLORE_NEARBY_RADIUS_KM = 3;
export const EXPLORE_NEARBY_LIMIT = 30;

export const MAIN_CATEGORIES = [
  'Tất cả',
  'Món Chính',
  'Ăn Vặt & Tráng Miệng',
  'Đồ Uống',
] as const;

export type MainCategory = (typeof MAIN_CATEGORIES)[number];

export const SUB_CATEGORIES: Record<Exclude<MainCategory, 'Tất cả'>, readonly string[]> = {
  'Món Chính': ['ĐỒ ĂN', 'ĐỒ CHAY', 'MÌ PHỞ', 'MÓN LẨU', 'PIZZA/BURGER', 'SUSHI', 'CƠM HỘP'],
  'Ăn Vặt & Tráng Miệng': ['BÁNH KEM', 'TRÁNG MIỆNG'],
  'Đồ Uống': ['ĐỒ UỐNG'],
};

export const TAG_LABELS: Record<string, string> = {
  'ĐỒ ĂN': 'Đồ ăn',
  'ĐỒ CHAY': 'Đồ chay',
  'MÌ PHỞ': 'Mì & Phở',
  'MÓN LẨU': 'Món lẩu',
  'PIZZA/BURGER': 'Pizza / Burger',
  'SUSHI': 'Sushi',
  'CƠM HỘP': 'Cơm hộp',
  'BÁNH KEM': 'Bánh kem',
  'TRÁNG MIỆNG': 'Tráng miệng',
  'ĐỒ UỐNG': 'Đồ uống',
};

export type ExploreRatingFilter = 'all' | 'gte4_5' | 'gte4' | 'gte3_5' | 'gte3';

export const RATING_OPTIONS: ReadonlyArray<{ value: ExploreRatingFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'gte4_5', label: '4.5+ ★' },
  { value: 'gte4', label: '4.0+ ★' },
  { value: 'gte3_5', label: '3.5+ ★' },
  { value: 'gte3', label: '3.0+ ★' },
];

export type ExploreSortBy = 'diemTrungBinh' | 'diemGiaCa' | 'diemViTri';

export const SORT_OPTIONS: ReadonlyArray<{ value: ExploreSortBy; label: string }> = [
  { value: 'diemTrungBinh', label: 'Đánh giá cao nhất' },
  { value: 'diemGiaCa', label: 'Giá cả tốt nhất' },
  { value: 'diemViTri', label: 'Vị trí thuận lợi' },
];

export interface ExploreFilterState {
  search: string;
  mainCategory: MainCategory;
  tags: string[];
  rating: ExploreRatingFilter;
  openNow: boolean;
  sortBy: ExploreSortBy;
  nearbyMode: boolean;
}

export const DEFAULT_EXPLORE_FILTERS: ExploreFilterState = {
  search: '',
  mainCategory: 'Tất cả',
  tags: [],
  rating: 'all',
  openNow: false,
  sortBy: 'diemTrungBinh',
  nearbyMode: false,
};

export interface ExplorePaginationResult<T = any> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export function getRestaurantId(item: any): string | null {
  if (!item || typeof item !== 'object') return null;
  const raw = item._id ?? item.id;
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim();
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  return null;
}

/**
 * Gộp trang mới vào danh sách hiện tại, loại bỏ nhà hàng trùng ID, giữ nguyên thứ tự.
 */
export function mergeRestaurantPages<T>(existing: T[], incoming: T[]): T[] {
  if (existing.length === 0) {
    const seen = new Set<string>();
    const deduped: T[] = [];
    for (const item of incoming) {
      const id = getRestaurantId(item);
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      deduped.push(item);
    }
    return deduped;
  }

  const seen = new Set<string>();
  for (const item of existing) {
    const id = getRestaurantId(item);
    if (id) seen.add(id);
  }

  const result = [...existing];
  for (const item of incoming) {
    const id = getRestaurantId(item);
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    result.push(item);
  }
  return result;
}

export function buildExploreQueryParams(
  filters: Pick<ExploreFilterState, 'search' | 'tags' | 'rating' | 'openNow' | 'sortBy'>,
  page: number,
  limit: number = EXPLORE_PAGE_LIMIT,
): Record<string, string | number> {
  const params: Record<string, string | number> = {
    page: Math.max(1, Math.floor(page)),
    limit,
    sortBy: filters.sortBy || 'diemTrungBinh',
    order: 'desc',
  };

  const trimmedSearch = filters.search.trim();
  if (trimmedSearch) {
    params.search = trimmedSearch;
  }

  if (filters.tags.length > 0) {
    params.tags = filters.tags.join(',');
  }

  if (filters.rating && filters.rating !== 'all') {
    params.rating = filters.rating;
  }

  if (filters.openNow) {
    params.openNow = 'true';
  }

  return params;
}

export function buildNearbyQueryParams(
  coords: { lat: number; lon: number },
  filters: Pick<ExploreFilterState, 'search' | 'tags'>,
): Record<string, string | number> {
  const params: Record<string, string | number> = {
    lat: coords.lat,
    lon: coords.lon,
    radiusKm: EXPLORE_NEARBY_RADIUS_KM,
    limit: EXPLORE_NEARBY_LIMIT,
  };

  const trimmedSearch = filters.search.trim();
  if (trimmedSearch) {
    params.search = trimmedSearch;
  }

  if (filters.tags.length > 0) {
    params.tags = filters.tags.join(',');
  }

  return params;
}

export function parseExploreListResponse<T = any>(
  raw: any,
  requestedPage: number,
  requestedLimit: number = EXPLORE_PAGE_LIMIT,
): ExplorePaginationResult<T> {
  const items: T[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.data)
      ? raw.data
      : [];

  const meta = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.meta : null;
  const pageRaw = meta?.page ?? raw?.page ?? raw?.currentPage ?? requestedPage;
  const limitRaw = meta?.limit ?? raw?.limit ?? requestedLimit;
  const totalRaw = meta?.total ?? raw?.total;
  const totalPagesRaw = meta?.totalPages ?? raw?.totalPages;

  const page = typeof pageRaw === 'number' && Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : requestedPage;
  const limit = typeof limitRaw === 'number' && Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.floor(limitRaw) : requestedLimit;
  const total = typeof totalRaw === 'number' && Number.isFinite(totalRaw) && totalRaw >= 0 ? Math.floor(totalRaw) : items.length;
  const totalPages =
    typeof totalPagesRaw === 'number' && Number.isFinite(totalPagesRaw) && totalPagesRaw >= 1
      ? Math.floor(totalPagesRaw)
      : Math.max(1, Math.ceil(total / limit));

  return {
    items,
    page,
    limit,
    total,
    totalPages,
    hasMore: page < totalPages && items.length > 0,
  };
}

function findSubCategoryTag(raw: string): { main: MainCategory; tag: string } | null {
  const normalized = raw.trim().toUpperCase();
  for (const [main, tags] of Object.entries(SUB_CATEGORIES) as Array<[Exclude<MainCategory, 'Tất cả'>, readonly string[]]>) {
    const matched = tags.find((t) => t.toUpperCase() === normalized);
    if (matched) return { main, tag: matched };
  }
  return null;
}

/**
 * Chuẩn hóa params điều hướng từ Home hoặc AI Assistant sang state bộ lọc của Explore.
 */
export function resolveExploreRouteParams(params: {
  search?: string;
  category?: string;
  filter?: string;
}): Partial<ExploreFilterState> {
  const patch: Partial<ExploreFilterState> = {};

  if (typeof params.filter === 'string' && params.filter.trim().toLowerCase() === 'nearby') {
    patch.nearbyMode = true;
  }

  const searchText = typeof params.search === 'string' ? params.search.trim() : '';
  const categoryText = typeof params.category === 'string' ? params.category.trim() : '';

  if (categoryText) {
    const sub = findSubCategoryTag(categoryText);
    if (sub) {
      patch.mainCategory = sub.main;
      patch.tags = [sub.tag];
    } else if ((MAIN_CATEGORIES as readonly string[]).includes(categoryText)) {
      patch.mainCategory = categoryText as MainCategory;
      if (categoryText !== 'Tất cả') {
        patch.tags = [...SUB_CATEGORIES[categoryText as Exclude<MainCategory, 'Tất cả'>]];
      }
    } else if (!searchText) {
      patch.search = categoryText;
    }
  }

  if (searchText) {
    patch.search = searchText;
  }

  return patch;
}

export function countActiveExploreFilters(filters: ExploreFilterState): number {
  let count = 0;
  if (filters.tags.length > 0) count += 1;
  if (filters.rating !== 'all') count += 1;
  if (filters.openNow) count += 1;
  if (filters.sortBy !== 'diemTrungBinh') count += 1;
  return count;
}
