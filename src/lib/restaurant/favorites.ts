/**
 * Nghiệp vụ Danh sách yêu thích (Favorites) đồng bộ với User Web.
 * Pure TypeScript để unit test với `node --test`.
 */

export type FavoriteCategoryId = 'all' | 'viet' | 'bbq' | 'cafe' | 'fast_food';

export const FAVORITE_CATEGORIES: ReadonlyArray<{
  id: FavoriteCategoryId;
  label: string;
  keywords: readonly string[];
}> = [
  { id: 'all', label: 'Tất cả', keywords: [] },
  { id: 'viet', label: 'Món Việt', keywords: ['viet', 'việt', 'phở', 'pho', 'bún', 'cơm'] },
  { id: 'bbq', label: 'Lẩu & Nướng', keywords: ['bbq', 'lẩu', 'nướng', 'hotpot', 'grill'] },
  { id: 'cafe', label: 'Cafe & Trà Sữa', keywords: ['cafe', 'cà phê', 'trà sữa', 'coffee', 'tea'] },
  { id: 'fast_food', label: 'Đồ ăn nhanh', keywords: ['fast_food', 'fast food', 'nhanh', 'burger', 'pizza', 'gà rán'] },
];

export function filterFavoriteRestaurants<T extends Record<string, any>>(
  favorites: readonly T[],
  searchQuery: string,
  selectedCategory: FavoriteCategoryId,
): T[] {
  const q = searchQuery.trim().toLowerCase();
  const category = FAVORITE_CATEGORIES.find((c) => c.id === selectedCategory);

  return favorites.filter((restaurant) => {
    const name = String(restaurant.name || restaurant.tenQuan || '').toLowerCase();
    const matchesSearch = !q || name.includes(q);
    if (!matchesSearch) return false;

    if (!category || category.id === 'all') return true;

    const cuisineList: string[] = Array.isArray(restaurant.cuisineTypes)
      ? restaurant.cuisineTypes
      : Array.isArray(restaurant.cuisines)
        ? restaurant.cuisines
        : [];
    const tagsStr = String(restaurant.tags || restaurant.cuisineType || restaurant.cuisine || '');
    const haystack = [...cuisineList, tagsStr].join(' ').toLowerCase();

    return category.keywords.some((kw) => haystack.includes(kw));
  });
}

/**
 * Chỉ xóa nhà hàng khỏi danh sách UI khi API xác nhận thành công (`isFavorite === false`).
 */
export function applyFavoriteToggleResult<T extends Record<string, any>>(
  favorites: readonly T[],
  restaurantId: string,
  response: { isFavorite?: boolean } | null | undefined,
): T[] {
  if (!response || response.isFavorite !== false) {
    return [...favorites];
  }
  return favorites.filter((item) => String(item._id || item.id) !== restaurantId);
}
