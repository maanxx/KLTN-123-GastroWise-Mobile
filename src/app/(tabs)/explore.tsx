import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Compass,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestaurantImage } from '../../components/RestaurantImage';
import { PriceText, RatingInline } from '../../components/RestaurantMeta';
import { COLORS } from '../../constants';
import { tracker } from '../../lib/analytics/tracker';
import { apiClient } from '../../lib/api/client';
import { requestCurrentUserLocation } from '../../lib/location/userLocation';
import {
  RESTAURANT_CLOSED_LABEL,
  RESTAURANT_MISSING_LABELS,
  formatDistanceKm,
  getRestaurantAddress,
  getRestaurantImageUrl,
  getRestaurantName,
  getRestaurantOperatingStatus,
} from '../../lib/restaurant/display';
import {
  DEFAULT_EXPLORE_FILTERS,
  EXPLORE_PAGE_LIMIT,
  MAIN_CATEGORIES,
  RATING_OPTIONS,
  SORT_OPTIONS,
  SUB_CATEGORIES,
  TAG_LABELS,
  buildExploreQueryParams,
  buildNearbyQueryParams,
  countActiveExploreFilters,
  getRestaurantId,
  mergeRestaurantPages,
  parseExploreListResponse,
  resolveExploreRouteParams,
  type ExploreFilterState,
  type ExploreRatingFilter,
  type ExploreSortBy,
  type MainCategory,
} from '../../lib/restaurant/explore';

export default function ExploreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    search?: string;
    category?: string;
    filter?: string;
  }>();

  const [filters, setFilters] = useState<ExploreFilterState>(() => ({
    ...DEFAULT_EXPLORE_FILTERS,
    ...resolveExploreRouteParams(params),
  }));
  const [searchInput, setSearchInput] = useState<string>(
    () => resolveExploreRouteParams(params).search ?? '',
  );

  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  // Filter modal draft state
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [draftMainCategory, setDraftMainCategory] = useState<MainCategory>(filters.mainCategory);
  const [draftTags, setDraftTags] = useState<string[]>(filters.tags);
  const [draftRating, setDraftRating] = useState<ExploreRatingFilter>(filters.rating);
  const [draftSortBy, setDraftSortBy] = useState<ExploreSortBy>(filters.sortBy);
  const [draftOpenNow, setDraftOpenNow] = useState<boolean>(filters.openNow);

  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const isFirstMountRef = useRef(true);

  // Sync navigation params when arriving from Home / AI Assistant
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const patch = resolveExploreRouteParams(params);
    if (Object.keys(patch).length > 0) {
      setFilters((prev) => ({
        ...DEFAULT_EXPLORE_FILTERS,
        ...patch,
      }));
      setSearchInput(patch.search ?? '');
    }
  }, [params.search, params.category, params.filter]);

  // Debounce search input -> filters.search
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setFilters((prev) => {
        if (prev.search === trimmed) return prev;
        if (trimmed.length > 2) {
          tracker.trackSearch(trimmed, restaurants.length);
        }
        return { ...prev, search: trimmed };
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadRestaurants = useCallback(
    async (targetPage: number, mode: 'initial' | 'refresh' | 'loadMore') => {
      const seq = ++requestSeqRef.current;
      if (mode !== 'loadMore') {
        abortRef.current?.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      if (mode === 'initial') {
        setIsLoading(true);
        setRestaurants([]);
        setErrorMessage(null);
      } else if (mode === 'refresh') {
        setIsRefreshing(true);
        setErrorMessage(null);
      } else {
        setIsLoadingMore(true);
      }

      try {
        if (filters.nearbyMode) {
          setLocationNotice(null);
          const loc = await requestCurrentUserLocation();
          if (seq !== requestSeqRef.current) return;

          if (loc.status !== 'granted') {
            setRestaurants([]);
            setTotal(0);
            setHasMore(false);
            setPage(1);
            setLocationNotice(loc.message);
            return;
          }

          const queryParams = buildNearbyQueryParams(loc.coords, filters);
          const res = await apiClient.get('/restaurants/nearby', {
            params: queryParams,
            signal: controller.signal,
          });
          if (seq !== requestSeqRef.current) return;

          const items = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
          setRestaurants(mergeRestaurantPages([], items));
          setPage(1);
          setTotal(items.length);
          setHasMore(false);
          return;
        }

        setLocationNotice(null);
        const queryParams = buildExploreQueryParams(filters, targetPage, EXPLORE_PAGE_LIMIT);
        const res = await apiClient.get('/restaurants', {
          params: queryParams,
          signal: controller.signal,
        });
        if (seq !== requestSeqRef.current) return;

        const parsed = parseExploreListResponse(res, targetPage, EXPLORE_PAGE_LIMIT);
        setRestaurants((prev) =>
          mode === 'loadMore'
            ? mergeRestaurantPages(prev, parsed.items)
            : mergeRestaurantPages([], parsed.items),
        );
        setPage(parsed.page);
        setTotal(parsed.total);
        setHasMore(parsed.hasMore);
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        const msg =
          err?.response?.data?.message ||
          err?.message ||
          'Không thể tải danh sách nhà hàng. Vui lòng thử lại.';
        setErrorMessage(typeof msg === 'string' ? msg : 'Không thể tải danh sách nhà hàng.');
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
          setIsLoadingMore(false);
        }
      }
    },
    [filters],
  );

  useEffect(() => {
    void loadRestaurants(1, 'initial');
    return () => {
      abortRef.current?.abort();
    };
  }, [loadRestaurants]);

  const handleRefresh = useCallback(() => {
    void loadRestaurants(1, 'refresh');
  }, [loadRestaurants]);

  const handleLoadMore = useCallback(() => {
    if (isLoading || isRefreshing || isLoadingMore || !hasMore || filters.nearbyMode) return;
    void loadRestaurants(page + 1, 'loadMore');
  }, [isLoading, isRefreshing, isLoadingMore, hasMore, filters.nearbyMode, page, loadRestaurants]);

  const openFilterModal = () => {
    setDraftMainCategory(filters.mainCategory);
    setDraftTags(filters.tags);
    setDraftRating(filters.rating);
    setDraftSortBy(filters.sortBy);
    setDraftOpenNow(filters.openNow);
    setIsFilterModalOpen(true);
  };

  const toggleDraftTag = (tag: string) => {
    setDraftTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const applyModalFilters = () => {
    setFilters((prev) => ({
      ...prev,
      mainCategory: draftMainCategory,
      tags: draftTags,
      rating: draftRating,
      sortBy: draftSortBy,
      openNow: draftOpenNow,
      nearbyMode: false,
    }));
    setIsFilterModalOpen(false);
  };

  const resetAllFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_EXPLORE_FILTERS);
    setDraftMainCategory('Tất cả');
    setDraftTags([]);
    setDraftRating('all');
    setDraftSortBy('diemTrungBinh');
    setDraftOpenNow(false);
    setIsFilterModalOpen(false);
  };

  const activeFilterCount = countActiveExploreFilters(filters);

  const renderRestaurantItem = ({ item }: { item: any }) => {
    const id = getRestaurantId(item) ?? '';
    return (
      <TouchableOpacity
        onPress={() => {
          tracker.trackClick('restaurant', id, {
            nearbyMode: filters.nearbyMode,
            sortBy: filters.sortBy,
          });
          router.push(`/restaurant/${id}`);
        }}
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 16,
          marginBottom: 14,
          flexDirection: 'row',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: COLORS.slate[200],
        }}
      >
        <RestaurantImage
          uri={getRestaurantImageUrl(item)}
          style={{ width: 110, height: 110 }}
          compact
        />
        <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
          <View>
            <Text
              style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}
              numberOfLines={1}
            >
              {getRestaurantName(item) ?? RESTAURANT_MISSING_LABELS.name}
            </Text>
            {getRestaurantOperatingStatus(item) === 'closed' && (
              <Text
                style={{ fontSize: 11, fontWeight: 'bold', color: '#e11d48', marginTop: 2 }}
              >
                {RESTAURANT_CLOSED_LABEL}
              </Text>
            )}
            <Text
              style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 2 }}
              numberOfLines={1}
            >
              {formatDistanceKm(item.distance)
                ? `📍 ${formatDistanceKm(item.distance)} • `
                : '📍 '}
              {getRestaurantAddress(item) ?? RESTAURANT_MISSING_LABELS.address}
            </Text>
          </View>

          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <PriceText restaurant={item} />
            <RatingInline restaurant={item} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderListEmpty = () => {
    if (isLoading) {
      return (
        <View style={{ paddingVertical: 48, alignItems: 'center' }}>
          <ActivityIndicator size="large" color={COLORS.primary[600]} />
          <Text style={{ marginTop: 12, fontSize: 13, color: COLORS.slate[500] }}>
            Đang tải danh sách nhà hàng...
          </Text>
        </View>
      );
    }

    if (locationNotice) {
      return (
        <View
          style={{
            backgroundColor: '#fffbeb',
            borderRadius: 18,
            padding: 20,
            borderWidth: 1,
            borderColor: '#fde68a',
            alignItems: 'center',
          }}
        >
          <MapPin size={32} color="#d97706" />
          <Text
            style={{
              marginTop: 10,
              fontSize: 15,
              fontWeight: 'bold',
              color: '#92400e',
              textAlign: 'center',
            }}
          >
            Chưa có quyền truy cập vị trí
          </Text>
          <Text
            style={{
              marginTop: 6,
              fontSize: 13,
              color: '#78350f',
              textAlign: 'center',
              lineHeight: 19,
            }}
          >
            {locationNotice}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <TouchableOpacity
              onPress={() => void loadRestaurants(1, 'initial')}
              style={{
                backgroundColor: '#d97706',
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderRadius: 12,
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                Thử lấy vị trí lại
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setFilters((prev) => ({ ...prev, nearbyMode: false }))}
              style={{
                backgroundColor: '#ffffff',
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: '#fcd34d',
              }}
            >
              <Text style={{ color: '#92400e', fontWeight: 'bold', fontSize: 13 }}>
                Xem tất cả quán
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    if (errorMessage) {
      return (
        <View
          style={{
            backgroundColor: '#fff1f2',
            borderRadius: 18,
            padding: 20,
            borderWidth: 1,
            borderColor: '#fecdd3',
            alignItems: 'center',
          }}
        >
          <Text
            style={{ fontSize: 15, fontWeight: 'bold', color: '#9f1239', textAlign: 'center' }}
          >
            Không tải được danh sách nhà hàng
          </Text>
          <Text
            style={{
              marginTop: 6,
              fontSize: 13,
              color: '#be123c',
              textAlign: 'center',
            }}
          >
            {errorMessage}
          </Text>
          <TouchableOpacity
            onPress={() => void loadRestaurants(1, 'initial')}
            style={{
              marginTop: 14,
              backgroundColor: '#e11d48',
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <RefreshCw size={15} color="#ffffff" style={{ marginRight: 6 }} />
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 18,
          padding: 24,
          borderWidth: 1,
          borderColor: COLORS.slate[200],
          alignItems: 'center',
        }}
      >
        <Text
          style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[800], textAlign: 'center' }}
        >
          Không tìm thấy nhà hàng phù hợp
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontSize: 13,
            color: COLORS.slate[500],
            textAlign: 'center',
          }}
        >
          Thử thay đổi từ khóa hoặc xóa bớt bộ lọc hiện tại.
        </Text>
        <TouchableOpacity
          onPress={resetAllFilters}
          style={{
            marginTop: 14,
            backgroundColor: COLORS.slate[900],
            paddingHorizontal: 18,
            paddingVertical: 10,
            borderRadius: 12,
          }}
        >
          <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Xóa bộ lọc</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderListFooter = () => {
    if (restaurants.length === 0) return null;
    if (isLoadingMore) {
      return (
        <View style={{ paddingVertical: 16, alignItems: 'center' }}>
          <ActivityIndicator size="small" color={COLORS.primary[600]} />
          <Text style={{ marginTop: 6, fontSize: 12, color: COLORS.slate[500] }}>
            Đang tải thêm nhà hàng...
          </Text>
        </View>
      );
    }
    if (!hasMore) {
      return (
        <Text
          style={{
            textAlign: 'center',
            fontSize: 12,
            color: COLORS.slate[400],
            paddingVertical: 12,
          }}
        >
          Đã hiển thị {restaurants.length}
          {total > restaurants.length ? ` / ${total}` : ''} nhà hàng
        </Text>
      );
    }
    return (
      <TouchableOpacity
        onPress={handleLoadMore}
        style={{
          alignSelf: 'center',
          marginVertical: 10,
          paddingHorizontal: 18,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: COLORS.slate[100],
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: '600', color: COLORS.slate[700] }}>
          Tải thêm nhà hàng
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      {/* Top Header */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingTop: Math.max(insets.top + 8, 46),
          paddingBottom: 14,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Compass size={24} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 22, fontWeight: 'bold', color: COLORS.slate[900], flex: 1 }}>
            Khám Phá Nhà Hàng
          </Text>
          {total > 0 && !isLoading && (
            <Text style={{ fontSize: 12, color: COLORS.slate[500], fontWeight: '600' }}>
              {total} quán
            </Text>
          )}
        </View>

        {/* Search */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: COLORS.slate[100],
            borderRadius: 14,
            paddingHorizontal: 14,
            height: 46,
          }}
        >
          <Search size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
          <TextInput
            style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
            placeholder="Tìm theo tên nhà hàng, loại hình, địa chỉ..."
            placeholderTextColor={COLORS.slate[400]}
            value={searchInput}
            onChangeText={setSearchInput}
            returnKeyType="search"
            onSubmitEditing={() => {
              const trimmed = searchInput.trim();
              setFilters((prev) => ({ ...prev, search: trimmed }));
            }}
          />
          {searchInput.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setSearchInput('');
                setFilters((prev) => ({ ...prev, search: '' }));
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={16} color={COLORS.slate[500]} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Quick Filter Pills */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, alignItems: 'center' }}
        >
          <TouchableOpacity
            onPress={() => setFilters(DEFAULT_EXPLORE_FILTERS)}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 20,
              marginHorizontal: 4,
              backgroundColor:
                !filters.nearbyMode && activeFilterCount === 0 && !filters.search
                  ? COLORS.slate[900]
                  : COLORS.slate[100],
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: '600',
                color:
                  !filters.nearbyMode && activeFilterCount === 0 && !filters.search
                    ? '#ffffff'
                    : COLORS.slate[700],
              }}
            >
              Tất cả
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              setFilters((prev) => ({ ...prev, nearbyMode: !prev.nearbyMode }))
            }
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 20,
              marginHorizontal: 4,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: filters.nearbyMode ? COLORS.primary[600] : COLORS.slate[100],
            }}
          >
            <MapPin
              size={14}
              color={filters.nearbyMode ? '#ffffff' : COLORS.slate[700]}
              style={{ marginRight: 4 }}
            />
            <Text
              style={{
                fontSize: 13,
                fontWeight: '600',
                color: filters.nearbyMode ? '#ffffff' : COLORS.slate[700],
              }}
            >
              Gần bạn (3km)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              setFilters((prev) => ({ ...prev, openNow: !prev.openNow, nearbyMode: false }))
            }
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 20,
              marginHorizontal: 4,
              backgroundColor: filters.openNow && !filters.nearbyMode ? COLORS.slate[900] : COLORS.slate[100],
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: '600',
                color: filters.openNow && !filters.nearbyMode ? '#ffffff' : COLORS.slate[700],
              }}
            >
              Đang mở cửa
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() =>
              setFilters((prev) => ({
                ...prev,
                rating: prev.rating === 'gte4_5' ? 'all' : 'gte4_5',
                nearbyMode: false,
              }))
            }
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 20,
              marginHorizontal: 4,
              backgroundColor:
                filters.rating === 'gte4_5' && !filters.nearbyMode
                  ? COLORS.slate[900]
                  : COLORS.slate[100],
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: '600',
                color:
                  filters.rating === 'gte4_5' && !filters.nearbyMode
                    ? '#ffffff'
                    : COLORS.slate[700],
              }}
            >
              4.5+ ★
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={openFilterModal}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 20,
              marginHorizontal: 4,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: activeFilterCount > 0 ? '#fff7ed' : COLORS.slate[100],
              borderWidth: activeFilterCount > 0 ? 1 : 0,
              borderColor: '#fdba74',
            }}
          >
            <SlidersHorizontal
              size={14}
              color={activeFilterCount > 0 ? '#c2410c' : COLORS.slate[700]}
              style={{ marginRight: 5 }}
            />
            <Text
              style={{
                fontSize: 13,
                fontWeight: '600',
                color: activeFilterCount > 0 ? '#c2410c' : COLORS.slate[700],
              }}
            >
              Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Restaurant List */}
      <FlatList
        data={restaurants}
        keyExtractor={(item, index) => getRestaurantId(item) ?? `restaurant-${index}`}
        renderItem={renderRestaurantItem}
        contentContainerStyle={{ padding: 20, paddingBottom: 32, flexGrow: 1 }}
        ListEmptyComponent={renderListEmpty}
        ListFooterComponent={renderListFooter}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.primary[600]}
          />
        }
      />

      {/* Filter Modal (syncs with Web ExploreControls) */}
      <Modal
        visible={isFilterModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsFilterModalOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: '#ffffff',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              maxHeight: '85%',
              paddingBottom: Math.max(insets.bottom + 12, 20),
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingHorizontal: 20,
                paddingVertical: 16,
                borderBottomWidth: 1,
                borderBottomColor: COLORS.slate[200],
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
                Bộ lọc & Sắp xếp
              </Text>
              <TouchableOpacity onPress={() => setIsFilterModalOpen(false)}>
                <X size={22} color={COLORS.slate[600]} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
              {/* Danh mục chính */}
              <View>
                <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800], marginBottom: 10 }}>
                  DANH MỤC ẨM THỰC
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {MAIN_CATEGORIES.map((cat) => {
                    const selected = draftMainCategory === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => {
                          setDraftMainCategory(cat);
                          if (cat === 'Tất cả') {
                            setDraftTags([]);
                          } else {
                            setDraftTags([...SUB_CATEGORIES[cat]]);
                          }
                        }}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                          backgroundColor: selected ? '#ecfdf5' : '#ffffff',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '600',
                            color: selected ? COLORS.primary[700] : COLORS.slate[700],
                          }}
                        >
                          {cat}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {draftMainCategory !== 'Tất cả' && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                    {SUB_CATEGORIES[draftMainCategory].map((tag) => {
                      const selected = draftTags.includes(tag);
                      return (
                        <TouchableOpacity
                          key={tag}
                          onPress={() => toggleDraftTag(tag)}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 20,
                            borderWidth: 1,
                            borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                            backgroundColor: selected ? COLORS.primary[600] : '#ffffff',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '600',
                              color: selected ? '#ffffff' : COLORS.slate[700],
                            }}
                          >
                            {TAG_LABELS[tag] ?? tag}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Đánh giá */}
              <View>
                <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800], marginBottom: 10 }}>
                  MỨC ĐÁNH GIÁ
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {RATING_OPTIONS.map((opt) => {
                    const selected = draftRating === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => setDraftRating(opt.value)}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: selected ? '#f97316' : COLORS.slate[200],
                          backgroundColor: selected ? '#fff7ed' : '#ffffff',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '600',
                            color: selected ? '#c2410c' : COLORS.slate[700],
                          }}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Sắp xếp */}
              <View>
                <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800], marginBottom: 10 }}>
                  SẮP XẾP THEO
                </Text>
                <View style={{ gap: 8 }}>
                  {SORT_OPTIONS.map((opt) => {
                    const selected = draftSortBy === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        onPress={() => setDraftSortBy(opt.value)}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 11,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                          backgroundColor: selected ? '#ecfdf5' : '#ffffff',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '600',
                            color: selected ? COLORS.primary[700] : COLORS.slate[700],
                          }}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Đang mở cửa */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 6,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: COLORS.slate[800] }}>
                  Chỉ hiện quán đang mở cửa
                </Text>
                <Switch
                  value={draftOpenNow}
                  onValueChange={setDraftOpenNow}
                  trackColor={{ false: COLORS.slate[300], true: COLORS.primary[500] }}
                />
              </View>
            </ScrollView>

            <View
              style={{
                flexDirection: 'row',
                gap: 12,
                paddingHorizontal: 20,
                paddingTop: 12,
                borderTopWidth: 1,
                borderTopColor: COLORS.slate[200],
              }}
            >
              <TouchableOpacity
                onPress={resetAllFilters}
                style={{
                  flex: 1,
                  paddingVertical: 13,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: COLORS.slate[300],
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: COLORS.slate[700] }}>
                  Xóa bộ lọc
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={applyModalFilters}
                style={{
                  flex: 2,
                  paddingVertical: 13,
                  borderRadius: 14,
                  backgroundColor: COLORS.primary[600],
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#ffffff' }}>
                  Áp dụng
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
