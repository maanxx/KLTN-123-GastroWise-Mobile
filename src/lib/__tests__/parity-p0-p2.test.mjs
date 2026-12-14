import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return { Platform: { OS: 'ios' } };
  }
  if (request === 'expo-secure-store') {
    return {
      getItemAsync: async () => null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const distRoot = path.resolve(process.cwd(), '.temp/test-dist');

const explore = require(path.join(distRoot, 'lib/restaurant/explore.js'));
const favorites = require(path.join(distRoot, 'lib/restaurant/favorites.js'));
const aiImage = require(path.join(distRoot, 'lib/nutrition/aiImageSearch.js'));
const nutriContract = require(path.join(distRoot, 'lib/nutrition/nutritionContract.js'));
const nutriApiMod = require(path.join(distRoot, 'lib/nutrition/nutritionApi.js'));
const tasteDna = require(path.join(distRoot, 'lib/tasteDna/tasteDnaForm.js'));
const avatar = require(path.join(distRoot, 'lib/media/avatarUpload.js'));
const itinerary = require(path.join(distRoot, 'lib/itinerary/payload.js'));

test('Explore pagination deduplicates restaurants and parses meta', () => {
  const page1 = [{ _id: 'r1', name: 'Quán 1' }, { _id: 'r2', name: 'Quán 2' }];
  const page2 = [{ _id: 'r2', name: 'Quán 2' }, { _id: 'r3', name: 'Quán 3' }];
  const merged = explore.mergeRestaurantPages(page1, page2);
  assert.deepEqual(
    merged.map((r) => r._id),
    ['r1', 'r2', 'r3'],
  );

  const parsed = explore.parseExploreListResponse(
    { data: page1, meta: { page: 1, limit: 16, total: 32, totalPages: 2 } },
    1,
    16,
  );
  assert.equal(parsed.hasMore, true);
  assert.equal(parsed.totalPages, 2);
  assert.equal(parsed.total, 32);

  const params = explore.buildExploreQueryParams(
    {
      search: 'phở',
      tags: ['MÌ PHỞ', 'ĐỒ ĂN'],
      rating: 'gte4_5',
      openNow: true,
      sortBy: 'diemGiaCa',
    },
    2,
    16,
  );
  assert.deepEqual(params, {
    page: 2,
    limit: 16,
    sortBy: 'diemGiaCa',
    order: 'desc',
    search: 'phở',
    tags: 'MÌ PHỞ,ĐỒ ĂN',
    rating: 'gte4_5',
    openNow: 'true',
  });
});

test('Explore route params resolve search, category, and nearby filter', () => {
  assert.deepEqual(
    explore.resolveExploreRouteParams({ search: 'bún bò', category: 'Món Việt' }),
    { search: 'bún bò' },
  );
  assert.deepEqual(
    explore.resolveExploreRouteParams({ category: 'MÌ PHỞ' }),
    { mainCategory: 'Món Chính', tags: ['MÌ PHỞ'] },
  );
  assert.deepEqual(
    explore.resolveExploreRouteParams({ filter: 'nearby' }),
    { nearbyMode: true },
  );
});

test('AI Image Search validates MIME/size and parses recognized/unrecognized/errors', () => {
  assert.equal(
    aiImage.validateFoodImageAsset({ mimeType: 'image/jpeg', fileSize: 1024 }),
    null,
  );
  assert.ok(
    aiImage.validateFoodImageAsset({ mimeType: 'application/pdf', fileSize: 1024 }),
  );
  assert.ok(
    aiImage.validateFoodImageAsset({
      mimeType: 'image/png',
      fileSize: aiImage.MAX_FOOD_IMAGE_BYTES + 1,
    }),
  );

  const recognized = aiImage.parseImageSearchResponse({
    detectedFood: 'Phở bò',
    confidence: 0.91,
    isConfident: true,
    nutrition: null,
    data: [{ _id: 'rest1', name: 'Phở Bắc Hải' }],
  });
  assert.equal(recognized.kind, 'recognized');
  assert.equal(recognized.foodName, 'Phở bò');
  assert.equal(recognized.nutrition, null);
  assert.equal(recognized.restaurants.length, 1);

  const unrecognized = aiImage.parseImageSearchResponse({
    detectedFood: null,
    message: 'Không nhận diện được món ăn',
  });
  assert.equal(unrecognized.kind, 'unrecognized');

  const err503 = aiImage.classifyAiRequestError({ response: { status: 503, data: {} } });
  assert.equal(err503.kind, 'unavailable');
  assert.equal(err503.retryable, true);

  const err413 = aiImage.classifyAiRequestError({ response: { status: 413, data: {} } });
  assert.equal(err413.kind, 'too_large');
  assert.equal(err413.retryable, false);
});

test('Nutrition contract rejects unofficial dishes carrying numbers or leaked references', () => {
  const validUnofficial = nutriContract.validateDishResponse(
    {
      official: false,
      reference_values_included: false,
      reference_notice: null,
      nutrition: {
        dish_key: 'pho_bo',
        found: true,
        data_quality: 'no_data',
        blockers: ['Chưa cân đo công thức'],
        per_100g: null,
        recipe_grams: null,
        serving_grams: null,
        per_serving: null,
        contributions: [],
        match_notes: {},
        references: [],
        recipe: null,
        assumptions: [],
      },
    },
    'pho_bo',
    false,
  );
  assert.ok(validUnofficial);

  const leakedUnofficial = nutriContract.validateDishResponse(
    {
      official: false,
      reference_values_included: false,
      reference_notice: null,
      nutrition: {
        dish_key: 'pho_bo',
        found: true,
        data_quality: 'no_data',
        blockers: ['Chưa cân đo'],
        per_100g: { energy_kcal: 120, protein_g: 8, carbs_g: 15, fat_g: 3 },
        recipe_grams: null,
        serving_grams: null,
        per_serving: null,
        contributions: [],
        match_notes: {},
        references: [],
        recipe: null,
        assumptions: [],
      },
    },
    'pho_bo',
    false,
  );
  assert.equal(leakedUnofficial, null);
});

test('Nutrition portion handles 429 rate limit and never retries POST', async () => {
  let postCalls = 0;
  const mockHttp = {
    post: async () => {
      postCalls += 1;
      throw {
        response: {
          status: 429,
          data: { retryAfterSeconds: 45 },
          headers: {},
        },
      };
    },
  };
  const api = nutriApiMod.createNutritionApi(mockHttp);

  await assert.rejects(
    () => api.calculatePortion('pho_bo', { unit: 'size', size: 'M' }),
    (err) => {
      assert.equal(err instanceof nutriContract.NutritionApiError, true);
      assert.equal(err.info.kind, 'rate_limited');
      assert.equal(err.info.retryAfterSeconds, 45);
      return true;
    },
  );
  assert.equal(postCalls, 1);
});

test('Taste DNA quiz requires 3 mandatory answers and update sends only changed fields', () => {
  const profile = {
    spicy: 0.5,
    sweet: 0.4,
    sour: 0.3,
    salty: 0.6,
    umami: 0.7,
    bitter: 0.1,
    favoriteCuisines: ['Món Việt Truyền Thống'],
    dietaryRestrictions: [],
    dislikedIngredients: [],
    budgetPreference: 'medium',
    confidenceScore: 0.55,
    interactionCount: 2,
  };

  const incomplete = tasteDna.initialQuizAnswers(profile);
  assert.equal(tasteDna.buildTasteQuizPayload(incomplete), null);

  const complete = {
    ...incomplete,
    spicyLevel: 'hot',
    sweetTooth: 'low',
    savoryPreference: 'rich_umami',
  };
  const quizPayload = tasteDna.buildTasteQuizPayload(complete);
  assert.deepEqual(quizPayload, {
    spicyLevel: 'hot',
    sweetTooth: 'low',
    savoryPreference: 'rich_umami',
    cuisines: ['Món Việt Truyền Thống'],
    budget: 'medium',
  });

  const form = tasteDna.profileToForm(profile);
  form.scores.spicy = 0.8;
  form.dislikedIngredients = ['Hành tây'];
  const patch = tasteDna.buildTasteDnaUpdatePayload(profile, form);
  assert.deepEqual(patch, {
    spicy: 0.8,
    dislikedIngredients: ['Hành tây'],
  });
});

test('Favorites toggle does not remove item on failed/non-false response and filters cleanly', () => {
  const list = [
    { _id: '1', name: 'Phở Hà Nội', cuisineTypes: ['viet'] },
    { _id: '2', name: 'Kichi Lẩu', cuisineTypes: ['bbq'] },
  ];

  assert.equal(favorites.applyFavoriteToggleResult(list, '1', undefined).length, 2);
  assert.equal(favorites.applyFavoriteToggleResult(list, '1', { isFavorite: true }).length, 2);
  const removed = favorites.applyFavoriteToggleResult(list, '1', { isFavorite: false });
  assert.deepEqual(
    removed.map((x) => x._id),
    ['2'],
  );

  assert.equal(favorites.filterFavoriteRestaurants(list, 'phở', 'all').length, 1);
  assert.equal(favorites.filterFavoriteRestaurants(list, '', 'bbq').length, 1);
});

test('Avatar upload validates 5MB limit and resolves relative/absolute URLs', () => {
  assert.equal(
    avatar.validateAvatarAsset({ mimeType: 'image/png', fileSize: 1024 }),
    null,
  );
  assert.ok(
    avatar.validateAvatarAsset({
      mimeType: 'image/png',
      fileSize: avatar.MAX_AVATAR_FILE_SIZE_BYTES + 1,
    }),
  );

  assert.equal(
    avatar.parseAvatarUploadResponse({ picture: '/api/v1/media/avatars/65f000000000000000000001' }),
    '/api/v1/media/avatars/65f000000000000000000001',
  );
  assert.equal(
    avatar.resolveAvatarUrl(
      '/api/v1/media/avatars/65f000000000000000000001',
      'https://core.example.com/api/v1',
    ),
    'https://core.example.com/api/v1/media/avatars/65f000000000000000000001',
  );
  assert.equal(
    avatar.resolveAvatarUrl(null, 'https://core.example.com/api/v1'),
    null,
  );
});

test('Avatar upload persists picture via PATCH /auth/profile and keeps old state on PATCH failure', async () => {
  const uploadedUrl = 'https://core.example.com/api/v1/media/avatars/65f000000000000000000002';
  let patchedPayload = null;
  const saved = await avatar.uploadAndPersistAvatar({
    uploadAvatar: async () => ({ picture: uploadedUrl }),
    saveProfilePicture: async (picture) => {
      patchedPayload = { picture };
      return { id: 'u1', picture };
    },
  });
  assert.equal(saved, uploadedUrl);
  assert.deepEqual(patchedPayload, { picture: uploadedUrl });

  await assert.rejects(
    () =>
      avatar.uploadAndPersistAvatar({
        uploadAvatar: async () => ({ picture: uploadedUrl }),
        saveProfilePicture: async () => {
          throw new Error('PATCH /auth/profile failed');
        },
      }),
    /PATCH \/auth\/profile failed/,
  );
});

test('Itinerary payload handles optional prompt, integer VND budget, cuisines/dietary, and strict GPS', () => {
  const emptyPrompt = itinerary.buildMobileItineraryPayload({
    prompt: '   ',
    budget: 150000,
    selectedStops: 3,
    routingMode: 'motorbike',
    selectedTimeLabel: 'Buổi Tối (18:00 - 21:30)',
  });
  assert.equal(emptyPrompt.prompt, itinerary.DEFAULT_NEUTRAL_ITINERARY_PROMPT);
  assert.equal(emptyPrompt.budget, 150000);
  assert.equal(Number.isInteger(emptyPrompt.budget), true);
  assert.equal(emptyPrompt.lat, undefined);
  assert.equal(emptyPrompt.lng, undefined);

  const emptyPromptWithPrefs = itinerary.buildMobileItineraryPayload({
    prompt: '',
    budget: 500000,
    selectedStops: 4,
    routingMode: 'car',
    selectedTimeLabel: 'Buổi Tối (18:00 - 21:30)',
    cuisines: ['Món Việt'],
    dietaryRestrictions: ['Không cay'],
    lat: 10.775,
    lng: 106.701,
  });
  assert.ok(emptyPromptWithPrefs.prompt.startsWith(itinerary.DEFAULT_NEUTRAL_ITINERARY_PROMPT));
  assert.ok(emptyPromptWithPrefs.prompt.includes('Ẩm thực: Món Việt'));
  assert.ok(emptyPromptWithPrefs.prompt.includes('Chế độ ăn: Không cay'));
  assert.equal(emptyPromptWithPrefs.lat, 10.775);
  assert.equal(emptyPromptWithPrefs.lng, 106.701);

  const customPrompt = itinerary.buildMobileItineraryPayload({
    prompt: 'Ưu tiên quán địa phương yên tĩnh',
    budget: 1000000,
    selectedStops: 2,
    routingMode: 'walking',
    selectedTimeLabel: 'Buổi Trưa (11:00 - 13:30)',
    lat: 10.78,
    lng: 106.69,
  });
  assert.equal(customPrompt.prompt, 'Ưu tiên quán địa phương yên tĩnh');
  assert.equal(customPrompt.budget, 1000000);

  const payloadSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/itinerary/payload.ts'), 'utf8');
  assert.equal(payloadSrc.includes('10.8354'), false);
  assert.equal(payloadSrc.includes('106.666'), false);

  const plannerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/ai-planner.tsx'), 'utf8');
  assert.equal(plannerSrc.includes('Lẩu nướng & trà sữa ở Gò Vấp'), false);
  assert.ok(plannerSrc.includes('Lấy vị trí hiện tại'));
  assert.ok(plannerSrc.includes('Đã xác định vị trí hiện tại'));
  assert.ok(plannerSrc.includes('Cập nhật vị trí'));
  assert.ok(plannerSrc.includes('Yêu cầu thêm (không bắt buộc)'));
});

test('No hardcoded demo dishes, fake notifications, or hardcoded coords in updated screens', () => {
  const exploreSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(tabs)/explore.tsx'), 'utf8');
  assert.equal(exploreSrc.includes('10.7769'), false);
  assert.equal(exploreSrc.includes('106.7009'), false);

  const aiNutriSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/ai-nutri.tsx'), 'utf8');
  assert.equal(aiNutriSrc.includes('SAMPLE_DISHES'), false);
  assert.equal(aiNutriSrc.includes('unsplash.com'), false);

  const assistantSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/ai-assistant.tsx'), 'utf8');
  assert.equal(assistantSrc.includes('10.7769'), false);
  assert.equal(assistantSrc.includes('106.7009'), false);

  const notifSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/notifications.tsx'), 'utf8');
  assert.equal(notifSrc.includes('INITIAL_NOTIFICATIONS'), false);
  assert.equal(notifSrc.includes('GASTRO20'), false);

  const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(tabs)/index.tsx'), 'utf8');
  assert.equal(homeSrc.includes('10.7769'), false);
  assert.equal(homeSrc.includes('106.7009'), false);
  assert.equal(homeSrc.includes('32°C'), false);
  assert.equal(homeSrc.includes('requestCurrentUserLocation'), false);
  assert.ok(homeSrc.includes('getOptionalUserLocationIfPermitted'));

  const locSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/location/userLocation.ts'), 'utf8');
  assert.ok(locSrc.includes('export async function getOptionalUserLocationIfPermitted'));
  assert.ok(locSrc.includes('export async function requestCurrentUserLocation'));

  const reviewSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/restaurant/review/[id].tsx'), 'utf8');
  assert.equal(reviewSrc.includes('Đính kèm hình ảnh món ăn'), false);
  assert.ok(reviewSrc.includes('1/5★'));
  assert.ok(reviewSrc.includes('2/5★'));
  assert.ok(reviewSrc.includes('3/5★'));
  assert.ok(reviewSrc.includes('4/5★'));
  assert.ok(reviewSrc.includes('5/5★'));

  const itinerariesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(tabs)/itineraries.tsx'), 'utf8');
  assert.equal(itinerariesSrc.includes('Giảm ~1.5kg CO2'), false);

  const itineraryDetailSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/itinerary/[id].tsx'), 'utf8');
  assert.equal(itineraryDetailSrc.includes('co2SavedKg || 1.5'), false);
  assert.equal(itineraryDetailSrc.includes('total_distance_km ?? 0'), false);
  assert.equal(itineraryDetailSrc.includes('Hủy Chuyến Đi Này'), false);
  assert.equal(itineraryDetailSrc.includes("handleUpdateStatus('cancelled')"), false);
  assert.ok(itineraryDetailSrc.includes('Quản Lý Lộ Trình'));
  assert.ok(itineraryDetailSrc.includes('Đánh Dấu Đã Hoàn Thành'));
  assert.ok(itineraryDetailSrc.includes('Xóa Vĩnh Viễn Lộ Trình'));
  assert.ok(itineraryDetailSrc.includes('Lộ trình đã được hủy trước đây'));
  assert.ok(itineraryDetailSrc.includes("itinerary?.status !== 'completed' && itinerary?.status !== 'cancelled'"));
});

test('Itinerary distance & duration formatters reject negative, NaN, Infinity, missing and accept 0', () => {
  assert.equal(itinerary.formatItineraryDistanceKm(0), '0 km');
  assert.equal(itinerary.formatItineraryDistanceKm(4.2), '4.2 km');
  assert.equal(itinerary.formatItineraryDistanceKm(-1), null);
  assert.equal(itinerary.formatItineraryDistanceKm(Number.NaN), null);
  assert.equal(itinerary.formatItineraryDistanceKm(Number.POSITIVE_INFINITY), null);
  assert.equal(itinerary.formatItineraryDistanceKm(undefined), null);
  assert.equal(itinerary.formatItineraryDistanceKm(null), null);

  assert.equal(itinerary.formatItineraryDurationMins(0), '0p');
  assert.equal(itinerary.formatItineraryDurationMins(45), '45p');
  assert.equal(itinerary.formatItineraryDurationMins(-5), null);
  assert.equal(itinerary.formatItineraryDurationMins(Number.NaN), null);
  assert.equal(itinerary.formatItineraryDurationMins(Number.NEGATIVE_INFINITY), null);
  assert.equal(itinerary.formatItineraryDurationMins(undefined), null);
});

test('Flexible budget stepper & direct input validate VND integers and enforce 50.000đ minimum', () => {
  assert.equal(itinerary.DEFAULT_BUDGET_VND, 300000);
  assert.equal(itinerary.MIN_BUDGET_VND, 50000);
  assert.equal(itinerary.stepBudgetValue(300000, 1), 350000);
  assert.equal(itinerary.stepBudgetValue(300000, -1), 250000);
  assert.equal(itinerary.stepBudgetValue(50000, -1), 50000);

  assert.equal(itinerary.parseBudgetInput('450000'), 450000);
  assert.equal(itinerary.parseBudgetInput('750.000'), 750000);
  assert.equal(itinerary.parseBudgetInput(''), null);
  assert.equal(itinerary.parseBudgetInput('abc'), null);
  assert.equal(itinerary.parseBudgetInput('-100000'), null);
  assert.equal(itinerary.parseBudgetInput('10000'), null);

  assert.throws(
    () =>
      itinerary.buildMobileItineraryPayload({
        prompt: 'test',
        budget: 0,
        selectedStops: 3,
        routingMode: 'motorbike',
        selectedTimeLabel: 'Buổi Tối (18:00 - 21:30)',
      }),
    /Ngân sách không hợp lệ/,
  );
});
