import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import axios from 'axios';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronRight,
  Flame,
  ImagePlus,
  Info,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react-native';
import { RestaurantImage } from '../components/RestaurantImage';
import { PriceText, RatingInline } from '../components/RestaurantMeta';
import { API_BASE_URL, COLORS } from '../constants';
import {
  captureImageWithCamera,
  pickImageFromLibrary,
  type PickedImageAsset,
} from '../lib/media/imagePicker';
import {
  classifyAiRequestError,
  parseImageSearchResponse,
  validateFoodImageAsset,
  type AiRequestError,
  type RecognizedFood,
} from '../lib/nutrition/aiImageSearch';
import { nutritionApi } from '../lib/nutrition/nutritionApi';
import {
  DATA_QUALITY_META,
  NUTRITION_CONFIG,
  NutritionApiError,
  formatNutrient,
  isValidNutritionKey,
  parsePortionCountInput,
  parsePortionGramsInput,
  rateLimitDeadline,
  type DishListResponse,
  type DishResponse,
  type IngredientResponse,
  type NutritionErrorInfo,
  type PortionRequest,
  type PortionResponse,
  type PortionSize,
  type PortionUnit,
} from '../lib/nutrition/nutritionContract';
import {
  RESTAURANT_MISSING_LABELS,
  getRestaurantAddress,
  getRestaurantImageUrl,
  getRestaurantName,
} from '../lib/restaurant/display';

type ActiveTab = 'image' | 'lookup';

type ImageAnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing' }
  | { status: 'recognized'; result: RecognizedFood }
  | { status: 'unrecognized'; message: string }
  | { status: 'error'; error: AiRequestError };

const imageSearchHttp = axios.create({
  baseURL: API_BASE_URL,
  timeout: 35_000,
});

export default function AiNutriScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ dish?: string; tab?: string }>();

  const initialDish = isValidNutritionKey(params.dish) ? params.dish : null;
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    initialDish || params.tab === 'lookup' ? 'lookup' : 'image',
  );

  // --- A. Image Recognition State ---
  const [selectedAsset, setSelectedAsset] = useState<PickedImageAsset | null>(null);
  const [imageAnalysis, setImageAnalysis] = useState<ImageAnalysisState>({ status: 'idle' });
  const [pickerNotice, setPickerNotice] = useState<string | null>(null);
  const lastAssetRef = useRef<PickedImageAsset | null>(null);

  const analyzeAsset = useCallback(async (asset: PickedImageAsset) => {
    setImageAnalysis({ status: 'analyzing' });
    setPickerNotice(null);
    try {
      const formData = new FormData();
      if (Platform.OS === 'web') {
        const blobRes = await fetch(asset.uri);
        const blob = await blobRes.blob();
        formData.append('file', blob, asset.fileName);
      } else {
        formData.append('file', {
          uri: asset.uri,
          name: asset.fileName,
          type: asset.mimeType,
        } as any);
      }

      const response = await imageSearchHttp.post('/restaurants/search-by-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        transformRequest: (data) => data,
      });

      const parsed = parseImageSearchResponse(response.data);
      if (parsed.kind === 'recognized') {
        setImageAnalysis({ status: 'recognized', result: parsed });
      } else {
        setImageAnalysis({ status: 'unrecognized', message: parsed.message });
      }
    } catch (err) {
      setImageAnalysis({ status: 'error', error: classifyAiRequestError(err) });
    }
  }, []);

  const handlePickImage = async (source: 'camera' | 'library') => {
    setPickerNotice(null);
    const picked =
      source === 'camera' ? await captureImageWithCamera() : await pickImageFromLibrary();

    if (picked.status === 'cancelled') {
      return;
    }
    if (picked.status === 'denied' || picked.status === 'error') {
      setPickerNotice(picked.message);
      return;
    }

    const validationError = validateFoodImageAsset(picked.asset);
    if (validationError) {
      lastAssetRef.current = null;
      setSelectedAsset(picked.asset);
      setImageAnalysis({
        status: 'error',
        error: { kind: 'invalid_input', status: null, message: validationError, retryable: false },
      });
      return;
    }

    lastAssetRef.current = picked.asset;
    setSelectedAsset(picked.asset);
    await analyzeAsset(picked.asset);
  };

  // --- B. Nutrition Lookup State ---
  const [dishList, setDishList] = useState<DishListResponse | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listSlow, setListSlow] = useState(false);
  const [listError, setListError] = useState<NutritionErrorInfo | null>(null);
  const [dishSearch, setDishSearch] = useState('');

  const [selectedDishKey, setSelectedDishKey] = useState<string | null>(initialDish);
  const [dishDetail, setDishDetail] = useState<DishResponse | null>(null);
  const [dishLoading, setDishLoading] = useState(false);
  const [dishSlow, setDishSlow] = useState(false);
  const [dishError, setDishError] = useState<NutritionErrorInfo | null>(null);
  const [includeRefValues, setIncludeRefValues] = useState(false);

  // Portion Calculator State
  const [portionUnit, setPortionUnit] = useState<PortionUnit>('size');
  const [portionSize, setPortionSize] = useState<PortionSize>('M');
  const [portionGrams, setPortionGrams] = useState('350');
  const [portionCount, setPortionCount] = useState('1');
  const [portionLoading, setPortionLoading] = useState(false);
  const [portionResult, setPortionResult] = useState<PortionResponse | null>(null);
  const [portionError, setPortionError] = useState<NutritionErrorInfo | null>(null);
  const [portionInputError, setPortionInputError] = useState<string | null>(null);
  const [rateLimitSecondsLeft, setRateLimitSecondsLeft] = useState(0);

  // Ingredient Modal State
  const [ingredientModalOpen, setIngredientModalOpen] = useState(false);
  const [ingredientLoading, setIngredientLoading] = useState(false);
  const [ingredientData, setIngredientData] = useState<IngredientResponse | null>(null);
  const [ingredientError, setIngredientError] = useState<NutritionErrorInfo | null>(null);

  const loadDishList = useCallback(async () => {
    setListLoading(true);
    setListSlow(false);
    setListError(null);
    const slowTimer = setTimeout(() => setListSlow(true), NUTRITION_CONFIG.SLOW_LOADING_HINT_MS);
    try {
      const data = await nutritionApi.listDishes();
      setDishList(data);
    } catch (err) {
      if (err instanceof NutritionApiError) {
        setListError(err.info);
      }
    } finally {
      clearTimeout(slowTimer);
      setListLoading(false);
      setListSlow(false);
    }
  }, []);

  const loadDishDetail = useCallback(async (dishKey: string, withRef: boolean) => {
    setDishLoading(true);
    setDishSlow(false);
    setDishError(null);
    const slowTimer = setTimeout(() => setDishSlow(true), NUTRITION_CONFIG.SLOW_LOADING_HINT_MS);
    try {
      const data = await nutritionApi.getDish(dishKey, withRef);
      setDishDetail(data);
    } catch (err) {
      if (err instanceof NutritionApiError) {
        setDishError(err.info);
      }
    } finally {
      clearTimeout(slowTimer);
      setDishLoading(false);
      setDishSlow(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'lookup' && !dishList && !listLoading && !listError) {
      void loadDishList();
    }
  }, [activeTab, dishList, listLoading, listError, loadDishList]);

  useEffect(() => {
    if (activeTab === 'lookup' && selectedDishKey) {
      void loadDishDetail(selectedDishKey, includeRefValues);
    }
  }, [activeTab, selectedDishKey, includeRefValues, loadDishDetail]);

  // Countdown timer for 429 rate limit on portion calculation
  useEffect(() => {
    if (!portionError) {
      setRateLimitSecondsLeft(0);
      return;
    }
    const deadline = rateLimitDeadline(portionError);
    if (!deadline) {
      setRateLimitSecondsLeft(0);
      return;
    }

    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRateLimitSecondsLeft(remaining);
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [portionError]);

  const handleSelectDish = (dishKey: string) => {
    setSelectedDishKey(dishKey);
    setIncludeRefValues(false);
    setDishDetail(null);
    setPortionResult(null);
    setPortionError(null);
    setPortionInputError(null);
  };

  const handleCalculatePortion = async () => {
    if (!selectedDishKey || portionLoading || rateLimitSecondsLeft > 0) return;
    setPortionInputError(null);
    setPortionError(null);

    let req: PortionRequest;
    if (portionUnit === 'size') {
      req = { unit: 'size', size: portionSize };
    } else if (portionUnit === 'grams') {
      const grams = parsePortionGramsInput(portionGrams);
      if (grams === null) {
        setPortionInputError(
          `Vui lòng nhập số gram hợp lệ (từ 1 đến ${NUTRITION_CONFIG.PORTION_MAX_GRAMS} g).`,
        );
        return;
      }
      req = { unit: 'grams', amount: grams };
    } else {
      const count = parsePortionCountInput(portionCount);
      if (count === null) {
        setPortionInputError(
          `Số phần phải là số nguyên từ ${NUTRITION_CONFIG.PORTION_MIN_COUNT} đến ${NUTRITION_CONFIG.PORTION_MAX_COUNT}.`,
        );
        return;
      }
      req = { unit: 'count', amount: count };
    }

    setPortionLoading(true);
    try {
      const res = await nutritionApi.calculatePortion(selectedDishKey, req);
      setPortionResult(res);
    } catch (err) {
      if (err instanceof NutritionApiError) {
        setPortionError(err.info);
      }
    } finally {
      setPortionLoading(false);
    }
  };

  const handleOpenIngredient = async (ingredientId: string) => {
    setIngredientModalOpen(true);
    setIngredientLoading(true);
    setIngredientData(null);
    setIngredientError(null);
    try {
      const data = await nutritionApi.getIngredient(ingredientId);
      setIngredientData(data);
    } catch (err) {
      if (err instanceof NutritionApiError) {
        setIngredientError(err.info);
      }
    } finally {
      setIngredientLoading(false);
    }
  };

  const filteredDishes = (dishList?.dishes ?? []).filter((d) => {
    const q = dishSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name_vi.toLowerCase().includes(q) ||
      (d.name_en || '').toLowerCase().includes(q) ||
      d.dish_key.toLowerCase().includes(q)
    );
  });

  const renderNutritionErrorBox = (
    err: NutritionErrorInfo,
    onRetry?: () => void,
    countdownSec: number = 0,
  ) => (
    <View
      style={{
        backgroundColor: '#fff1f2',
        borderRadius: 16,
        padding: 16,
        borderWidth: 1,
        borderColor: '#fecdd3',
        marginVertical: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <AlertCircle size={18} color="#e11d48" style={{ marginRight: 8 }} />
        <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#9f1239', flex: 1 }}>
          {err.title}
        </Text>
      </View>
      <Text style={{ fontSize: 13, color: '#be123c', lineHeight: 18 }}>{err.message}</Text>
      <Text style={{ fontSize: 12, color: '#9f1239', marginTop: 4 }}>{err.action}</Text>
      {countdownSec > 0 && (
        <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#9f1239', marginTop: 6 }}>
          Vui lòng chờ {countdownSec} giây trước khi thử lại.
        </Text>
      )}
      {onRetry && err.retryable && countdownSec === 0 && (
        <TouchableOpacity
          onPress={onRetry}
          style={{
            marginTop: 12,
            alignSelf: 'flex-start',
            backgroundColor: '#e11d48',
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 10,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <RefreshCw size={14} color="#ffffff" style={{ marginRight: 6 }} />
          <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 12 }}>Thử lại</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingTop: Math.max(insets.top + 8, 46),
          paddingBottom: 12,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
            <ArrowLeft size={22} color={COLORS.slate[800]} />
          </TouchableOpacity>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
            AI Nutrition & Food Camera
          </Text>
        </View>

        {/* Segmented Switcher */}
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: COLORS.slate[100],
            borderRadius: 12,
            padding: 4,
          }}
        >
          <TouchableOpacity
            onPress={() => setActiveTab('image')}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: 9,
              alignItems: 'center',
              backgroundColor: activeTab === 'image' ? '#ffffff' : 'transparent',
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: 'bold',
                color: activeTab === 'image' ? COLORS.slate[900] : COLORS.slate[600],
              }}
            >
              Nhận diện ảnh món
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setActiveTab('lookup')}
            style={{
              flex: 1,
              paddingVertical: 9,
              borderRadius: 9,
              alignItems: 'center',
              backgroundColor: activeTab === 'lookup' ? '#ffffff' : 'transparent',
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: 'bold',
                color: activeTab === 'lookup' ? COLORS.slate[900] : COLORS.slate[600],
              }}
            >
              Tra cứu dinh dưỡng
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeTab === 'image' ? (
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
          {/* Banner */}
          <View
            style={{
              backgroundColor: COLORS.slate[900],
              borderRadius: 18,
              padding: 16,
              marginBottom: 18,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Sparkles size={26} color={COLORS.primary[500]} style={{ marginRight: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15 }}>
                AI Quét Món Ăn & Tìm Quán
              </Text>
              <Text style={{ color: COLORS.slate[400], fontSize: 12, marginTop: 2 }}>
                Chụp hoặc chọn ảnh JPEG/PNG/WEBP (tối đa 8MB) để nhận diện món ăn và gợi ý nhà hàng.
              </Text>
            </View>
          </View>

          {/* Image Picker Box */}
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 20,
              padding: 16,
              alignItems: 'center',
              marginBottom: 18,
              borderWidth: 1.5,
              borderColor: COLORS.primary[200],
              borderStyle: 'dashed',
            }}
          >
            {selectedAsset ? (
              <Image
                source={{ uri: selectedAsset.uri }}
                style={{ width: '100%', height: 210, borderRadius: 14, marginBottom: 14 }}
                resizeMode="cover"
              />
            ) : (
              <View
                style={{
                  width: '100%',
                  height: 160,
                  borderRadius: 14,
                  backgroundColor: COLORS.slate[50],
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                }}
              >
                <Camera size={36} color={COLORS.slate[400]} />
                <Text style={{ fontSize: 13, color: COLORS.slate[500], marginTop: 8 }}>
                  Chưa có ảnh món ăn nào được chọn
                </Text>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
              <TouchableOpacity
                onPress={() => void handlePickImage('camera')}
                disabled={imageAnalysis.status === 'analyzing'}
                style={{
                  flex: 1,
                  backgroundColor: COLORS.primary[600],
                  paddingVertical: 12,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: imageAnalysis.status === 'analyzing' ? 0.6 : 1,
                }}
              >
                <Camera size={18} color="#ffffff" style={{ marginRight: 6 }} />
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                  Chụp Món Ăn
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void handlePickImage('library')}
                disabled={imageAnalysis.status === 'analyzing'}
                style={{
                  flex: 1,
                  backgroundColor: COLORS.slate[100],
                  paddingVertical: 12,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: imageAnalysis.status === 'analyzing' ? 0.6 : 1,
                }}
              >
                <ImagePlus size={18} color={COLORS.slate[800]} style={{ marginRight: 6 }} />
                <Text style={{ color: COLORS.slate[800], fontWeight: 'bold', fontSize: 13 }}>
                  Chọn Từ Thư Viện
                </Text>
              </TouchableOpacity>
            </View>

            {pickerNotice && (
              <Text
                style={{
                  marginTop: 10,
                  fontSize: 12,
                  color: '#b45309',
                  textAlign: 'center',
                }}
              >
                {pickerNotice}
              </Text>
            )}
          </View>

          {/* Image Analysis Status */}
          {imageAnalysis.status === 'analyzing' && (
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 18,
                padding: 28,
                alignItems: 'center',
                borderWidth: 1,
                borderColor: COLORS.slate[200],
              }}
            >
              <ActivityIndicator size="large" color={COLORS.primary[600]} />
              <Text style={{ marginTop: 12, fontSize: 14, fontWeight: '600', color: COLORS.slate[800] }}>
                Đang phân tích ảnh bằng AI...
              </Text>
              <Text style={{ marginTop: 4, fontSize: 12, color: COLORS.slate[500] }}>
                Quá trình có thể mất vài giây nếu máy chủ đang khởi động.
              </Text>
            </View>
          )}

          {imageAnalysis.status === 'unrecognized' && (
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
              <SearchX size={32} color="#d97706" />
              <Text
                style={{
                  marginTop: 10,
                  fontSize: 15,
                  fontWeight: 'bold',
                  color: '#92400e',
                  textAlign: 'center',
                }}
              >
                Không nhận diện được món ăn
              </Text>
              <Text
                style={{
                  marginTop: 6,
                  fontSize: 13,
                  color: '#78350f',
                  textAlign: 'center',
                }}
              >
                {imageAnalysis.message}
              </Text>
            </View>
          )}

          {imageAnalysis.status === 'error' && (
            <View
              style={{
                backgroundColor: '#fff1f2',
                borderRadius: 18,
                padding: 20,
                borderWidth: 1,
                borderColor: '#fecdd3',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <AlertCircle size={20} color="#e11d48" style={{ marginRight: 8 }} />
                <Text style={{ fontSize: 15, fontWeight: 'bold', color: '#9f1239' }}>
                  Không thể phân tích ảnh
                </Text>
              </View>
              <Text style={{ fontSize: 13, color: '#be123c' }}>{imageAnalysis.error.message}</Text>
              {imageAnalysis.error.retryable && lastAssetRef.current && (
                <TouchableOpacity
                  onPress={() => void analyzeAsset(lastAssetRef.current!)}
                  style={{
                    marginTop: 14,
                    alignSelf: 'flex-start',
                    backgroundColor: '#e11d48',
                    paddingHorizontal: 16,
                    paddingVertical: 9,
                    borderRadius: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <RefreshCw size={14} color="#ffffff" style={{ marginRight: 6 }} />
                  <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
                    Thử lại
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {imageAnalysis.status === 'recognized' && (
            <View style={{ gap: 16 }}>
              <View
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 18,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: COLORS.slate[200],
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                  <CheckCircle2 size={20} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
                  <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.primary[700] }}>
                    KẾT QUẢ NHẬN DIỆN
                  </Text>
                </View>

                <Text style={{ fontSize: 20, fontWeight: 'bold', color: COLORS.slate[900] }}>
                  {imageAnalysis.result.foodName}
                </Text>
                {imageAnalysis.result.englishName && (
                  <Text style={{ fontSize: 13, color: COLORS.slate[500], marginTop: 2 }}>
                    {imageAnalysis.result.englishName}
                  </Text>
                )}

                {imageAnalysis.result.confidence !== null && (
                  <Text style={{ fontSize: 12, color: COLORS.slate[600], marginTop: 6 }}>
                    Độ tin cậy: {Math.round(imageAnalysis.result.confidence * 100)}%
                  </Text>
                )}

                {!imageAnalysis.result.isConfident && (
                  <View
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: '#fffbeb',
                      borderWidth: 1,
                      borderColor: '#fde68a',
                    }}
                  >
                    <Text style={{ fontSize: 12, color: '#92400e' }}>
                      Độ tin cậy chưa cao — bạn có thể chụp gần và rõ món ăn hơn.
                    </Text>
                  </View>
                )}

                {/* Nutrition returned by Backend ONLY (never invented) */}
                {imageAnalysis.result.nutrition ? (
                  <View style={{ marginTop: 14 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        backgroundColor: COLORS.slate[50],
                        padding: 12,
                        borderRadius: 12,
                      }}
                    >
                      <View style={{ alignItems: 'center', flex: 1 }}>
                        <Flame size={16} color="#ea580c" />
                        <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], marginTop: 2 }}>
                          {imageAnalysis.result.nutrition.calories}
                        </Text>
                        <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>kcal</Text>
                      </View>
                      <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900] }}>
                          {imageAnalysis.result.nutrition.proteinG}g
                        </Text>
                        <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Đạm</Text>
                      </View>
                      <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900] }}>
                          {imageAnalysis.result.nutrition.carbsG}g
                        </Text>
                        <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Tinh bột</Text>
                      </View>
                      <View style={{ alignItems: 'center', flex: 1 }}>
                        <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900] }}>
                          {imageAnalysis.result.nutrition.fatG}g
                        </Text>
                        <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Chất béo</Text>
                      </View>
                    </View>
                    {imageAnalysis.result.nutrition.servingDesc && (
                      <Text style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 6 }}>
                        Khẩu phần: {imageAnalysis.result.nutrition.servingDesc}
                      </Text>
                    )}
                  </View>
                ) : (
                  <View
                    style={{
                      marginTop: 12,
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: COLORS.slate[50],
                    }}
                  >
                    <Text style={{ fontSize: 12, color: COLORS.slate[600] }}>
                      Chưa có số liệu dinh dưỡng chính thức kèm theo từ nhận diện ảnh. Hãy chuyển sang tab Tra cứu dinh dưỡng để xem chi tiết.
                    </Text>
                  </View>
                )}

                {imageAnalysis.result.touristGuide && (
                  <Text style={{ fontSize: 13, color: COLORS.slate[700], marginTop: 12, lineHeight: 19 }}>
                    {imageAnalysis.result.touristGuide}
                  </Text>
                )}
              </View>

              {/* Matching Restaurants */}
              <View>
                <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 10 }}>
                  Nhà hàng gợi ý ({imageAnalysis.result.restaurants.length})
                </Text>
                {imageAnalysis.result.restaurants.length === 0 ? (
                  <View
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 16,
                      padding: 18,
                      borderWidth: 1,
                      borderColor: COLORS.slate[200],
                    }}
                  >
                    <Text style={{ fontSize: 13, color: COLORS.slate[600], textAlign: 'center' }}>
                      Chưa tìm thấy nhà hàng phù hợp cho món này.
                    </Text>
                  </View>
                ) : (
                  imageAnalysis.result.restaurants.map((item: any, idx: number) => {
                    const id = item._id || item.id;
                    return (
                      <TouchableOpacity
                        key={id || `img-rest-${idx}`}
                        onPress={() => id && router.push(`/restaurant/${id}`)}
                        style={{
                          backgroundColor: '#ffffff',
                          borderRadius: 16,
                          marginBottom: 12,
                          flexDirection: 'row',
                          overflow: 'hidden',
                          borderWidth: 1,
                          borderColor: COLORS.slate[200],
                        }}
                      >
                        <RestaurantImage
                          uri={getRestaurantImageUrl(item)}
                          style={{ width: 96, height: 96 }}
                          compact
                        />
                        <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
                          <View>
                            <Text
                              style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}
                              numberOfLines={1}
                            >
                              {getRestaurantName(item) ?? RESTAURANT_MISSING_LABELS.name}
                            </Text>
                            <Text
                              style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 2 }}
                              numberOfLines={1}
                            >
                              {getRestaurantAddress(item) ?? RESTAURANT_MISSING_LABELS.address}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <PriceText restaurant={item} />
                            <RatingInline restaurant={item} />
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
          {/* Selected Dish Detail View */}
          {selectedDishKey ? (
            <View style={{ gap: 14 }}>
              <TouchableOpacity
                onPress={() => setSelectedDishKey(null)}
                style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}
              >
                <ArrowLeft size={18} color={COLORS.primary[700]} style={{ marginRight: 6 }} />
                <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.primary[700] }}>
                  Quay lại danh sách món
                </Text>
              </TouchableOpacity>

              {dishLoading ? (
                <View
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: 18,
                    padding: 28,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: COLORS.slate[200],
                  }}
                >
                  <ActivityIndicator size="large" color={COLORS.primary[600]} />
                  <Text style={{ marginTop: 12, fontSize: 14, color: COLORS.slate[700] }}>
                    Đang tải dữ liệu dinh dưỡng...
                  </Text>
                  {dishSlow && (
                    <Text style={{ marginTop: 6, fontSize: 12, color: COLORS.slate[500], textAlign: 'center' }}>
                      Máy chủ có thể đang khởi động (khoảng 30 giây), vui lòng đợi...
                    </Text>
                  )}
                </View>
              ) : dishError ? (
                renderNutritionErrorBox(dishError, () =>
                  void loadDishDetail(selectedDishKey, includeRefValues),
                )
              ) : dishDetail ? (
                <View style={{ gap: 14 }}>
                  {/* Dish Header + Quality Badge */}
                  {(() => {
                    const summary = dishList?.dishes.find((d) => d.dish_key === selectedDishKey);
                    const qMeta = DATA_QUALITY_META[dishDetail.nutrition.data_quality];
                    return (
                      <View
                        style={{
                          backgroundColor: '#ffffff',
                          borderRadius: 18,
                          padding: 18,
                          borderWidth: 1,
                          borderColor: COLORS.slate[200],
                        }}
                      >
                        <Text style={{ fontSize: 20, fontWeight: 'bold', color: COLORS.slate[900] }}>
                          {summary?.name_vi || selectedDishKey}
                        </Text>
                        {summary?.name_en && (
                          <Text style={{ fontSize: 13, color: COLORS.slate[500], marginTop: 2 }}>
                            {summary.name_en}
                          </Text>
                        )}
                        <View
                          style={{
                            alignSelf: 'flex-start',
                            marginTop: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 8,
                            backgroundColor: qMeta.bg,
                            borderWidth: 1,
                            borderColor: qMeta.border,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: 'bold', color: qMeta.text }}>
                            {qMeta.label}
                          </Text>
                        </View>
                      </View>
                    );
                  })()}

                  {/* Blockers (when not official) */}
                  {dishDetail.nutrition.blockers.length > 0 && (
                    <View
                      style={{
                        backgroundColor: '#fffbeb',
                        borderRadius: 16,
                        padding: 16,
                        borderWidth: 1,
                        borderColor: '#fde68a',
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                        <AlertTriangle size={18} color="#d97706" style={{ marginRight: 8 }} />
                        <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#92400e' }}>
                          Chưa đủ điều kiện công bố chính thức
                        </Text>
                      </View>
                      {dishDetail.nutrition.blockers.map((b, i) => (
                        <Text key={`blocker-${i}`} style={{ fontSize: 12, color: '#78350f', marginTop: 4 }}>
                          • {b}
                        </Text>
                      ))}
                    </View>
                  )}

                  {/* Official Nutrition Panel */}
                  {dishDetail.official && dishDetail.nutrition.per_100g && (
                    <View
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: 18,
                        padding: 18,
                        borderWidth: 1,
                        borderColor: COLORS.slate[200],
                        gap: 12,
                      }}
                    >
                      <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                        Giá trị dinh dưỡng chính thức (trên 100g)
                      </Text>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Năng lượng</Text>
                          <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                            {formatNutrient(dishDetail.nutrition.per_100g.energy_kcal, 'kcal')}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Đạm</Text>
                          <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                            {formatNutrient(dishDetail.nutrition.per_100g.protein_g, 'g')}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Tinh bột</Text>
                          <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                            {formatNutrient(dishDetail.nutrition.per_100g.carbs_g, 'g')}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 11, color: COLORS.slate[500] }}>Chất béo</Text>
                          <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                            {formatNutrient(dishDetail.nutrition.per_100g.fat_g, 'g')}
                          </Text>
                        </View>
                      </View>
                      {dishDetail.nutrition.recipe && (
                        <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>
                          Công thức: {dishDetail.nutrition.recipe.status === 'weighed' ? 'Đã cân đo' : 'Chờ cân đo'}
                          {dishDetail.nutrition.recipe.measured_by
                            ? ` • ${dishDetail.nutrition.recipe.measured_by}`
                            : ''}
                        </Text>
                      )}
                    </View>
                  )}

                  {/* Ingredients */}
                  {dishDetail.nutrition.contributions.length > 0 && (
                    <View
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: 18,
                        padding: 18,
                        borderWidth: 1,
                        borderColor: COLORS.slate[200],
                      }}
                    >
                      <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 10 }}>
                        Nguyên liệu cấu thành ({dishDetail.nutrition.contributions.length})
                      </Text>
                      {dishDetail.nutrition.contributions.map((c, idx) => (
                        <TouchableOpacity
                          key={`${c.ingredient_id}-${idx}`}
                          onPress={() => void handleOpenIngredient(c.ingredient_id)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingVertical: 10,
                            borderTopWidth: idx === 0 ? 0 : 1,
                            borderTopColor: COLORS.slate[100],
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 14, fontWeight: '600', color: COLORS.slate[800] }}>
                              {c.ingredient_id} ({c.grams}g)
                            </Text>
                            <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>
                              {c.source.description} • {c.source.license}
                            </Text>
                          </View>
                          <ChevronRight size={18} color={COLORS.slate[400]} />
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  {/* Portion Calculator */}
                  <View
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 18,
                      padding: 18,
                      borderWidth: 1,
                      borderColor: COLORS.slate[200],
                      gap: 12,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Calculator size={18} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
                      <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                        Tính toán khẩu phần
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {(
                        [
                          { id: 'size', label: 'Theo cỡ (S/M/L)' },
                          { id: 'grams', label: 'Theo gram' },
                          { id: 'count', label: 'Theo số phần' },
                        ] as const
                      ).map((u) => (
                        <TouchableOpacity
                          key={u.id}
                          onPress={() => {
                            setPortionUnit(u.id);
                            setPortionInputError(null);
                          }}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor:
                              portionUnit === u.id ? COLORS.primary[600] : COLORS.slate[200],
                            backgroundColor: portionUnit === u.id ? '#ecfdf5' : '#ffffff',
                            alignItems: 'center',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '600',
                              color:
                                portionUnit === u.id ? COLORS.primary[700] : COLORS.slate[700],
                            }}
                          >
                            {u.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    {portionUnit === 'size' && (
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        {(['S', 'M', 'L'] as const).map((sz) => (
                          <TouchableOpacity
                            key={sz}
                            onPress={() => setPortionSize(sz)}
                            style={{
                              flex: 1,
                              paddingVertical: 10,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor:
                                portionSize === sz ? COLORS.slate[900] : COLORS.slate[200],
                              backgroundColor: portionSize === sz ? COLORS.slate[900] : '#ffffff',
                              alignItems: 'center',
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: 'bold',
                                color: portionSize === sz ? '#ffffff' : COLORS.slate[800],
                              }}
                            >
                              Cỡ {sz}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}

                    {portionUnit === 'grams' && (
                      <TextInput
                        value={portionGrams}
                        onChangeText={setPortionGrams}
                        keyboardType="decimal-pad"
                        placeholder="Nhập số gram (1 - 5000)"
                        style={{
                          borderWidth: 1,
                          borderColor: COLORS.slate[300],
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          fontSize: 14,
                          color: COLORS.slate[900],
                        }}
                      />
                    )}

                    {portionUnit === 'count' && (
                      <TextInput
                        value={portionCount}
                        onChangeText={setPortionCount}
                        keyboardType="number-pad"
                        placeholder="Nhập số phần (1 - 50)"
                        style={{
                          borderWidth: 1,
                          borderColor: COLORS.slate[300],
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          fontSize: 14,
                          color: COLORS.slate[900],
                        }}
                      />
                    )}

                    {portionInputError && (
                      <Text style={{ fontSize: 12, color: '#e11d48' }}>{portionInputError}</Text>
                    )}

                    <TouchableOpacity
                      onPress={() => void handleCalculatePortion()}
                      disabled={portionLoading || rateLimitSecondsLeft > 0}
                      style={{
                        backgroundColor:
                          portionLoading || rateLimitSecondsLeft > 0
                            ? COLORS.slate[300]
                            : COLORS.primary[600],
                        paddingVertical: 12,
                        borderRadius: 12,
                        alignItems: 'center',
                      }}
                    >
                      {portionLoading ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 14 }}>
                          {rateLimitSecondsLeft > 0
                            ? `Chờ ${rateLimitSecondsLeft}s để tính lại`
                            : 'Tính dinh dưỡng khẩu phần'}
                        </Text>
                      )}
                    </TouchableOpacity>

                    {portionError &&
                      renderNutritionErrorBox(
                        portionError,
                        () => void handleCalculatePortion(),
                        rateLimitSecondsLeft,
                      )}

                    {portionResult && (
                      <View
                        style={{
                          backgroundColor: COLORS.slate[50],
                          borderRadius: 12,
                          padding: 14,
                          borderWidth: 1,
                          borderColor: COLORS.slate[200],
                        }}
                      >
                        {portionResult.portion.nutrients ? (
                          <View style={{ gap: 4 }}>
                            <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[900] }}>
                              Khẩu phần {portionResult.portion.grams}g:
                            </Text>
                            <Text style={{ fontSize: 13, color: COLORS.slate[700] }}>
                              Calo: {formatNutrient(portionResult.portion.nutrients.energy_kcal, 'kcal')} • Đạm:{' '}
                              {formatNutrient(portionResult.portion.nutrients.protein_g, 'g')} • Tinh bột:{' '}
                              {formatNutrient(portionResult.portion.nutrients.carbs_g, 'g')} • Béo:{' '}
                              {formatNutrient(portionResult.portion.nutrients.fat_g, 'g')}
                            </Text>
                          </View>
                        ) : (
                          <Text style={{ fontSize: 13, color: COLORS.slate[700] }}>
                            {portionResult.portion.reason ||
                              'Món này chưa có dữ liệu chính thức nên chưa thể tính khẩu phần.'}
                          </Text>
                        )}
                      </View>
                    )}
                  </View>

                  {/* Reference Values (Explicit Opt-in Only) */}
                  <View
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: 18,
                      padding: 18,
                      borderWidth: 1,
                      borderColor: COLORS.slate[200],
                      gap: 10,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                        <Info size={18} color="#d97706" style={{ marginRight: 8 }} />
                        <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                          Nguồn tham chiếu (FNDDS)
                        </Text>
                      </View>
                      {!includeRefValues && (
                        <TouchableOpacity
                          onPress={() => setIncludeRefValues(true)}
                          style={{
                            backgroundColor: '#fffbeb',
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: '#fde68a',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#b45309' }}>
                            Xem giá trị tham chiếu
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {!includeRefValues ? (
                      <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>
                        Giá trị tham chiếu từ cơ sở dữ liệu quốc tế chỉ mang tính tham khảo, không phải số liệu chính thức của món Việt. Nhấn nút trên nếu bạn muốn xem.
                      </Text>
                    ) : (
                      <View style={{ gap: 10 }}>
                        {dishDetail.reference_notice && (
                          <View
                            style={{
                              backgroundColor: '#fffbeb',
                              padding: 10,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: '#fde68a',
                            }}
                          >
                            <Text style={{ fontSize: 12, color: '#92400e' }}>
                              {dishDetail.reference_notice}
                            </Text>
                          </View>
                        )}
                        {dishDetail.nutrition.references.length === 0 ? (
                          <Text style={{ fontSize: 12, color: COLORS.slate[500] }}>
                            Món này không có nguồn tham chiếu.
                          </Text>
                        ) : (
                          dishDetail.nutrition.references.map((ref, idx) => (
                            <View
                              key={`ref-${idx}`}
                              style={{
                                backgroundColor: COLORS.slate[50],
                                padding: 12,
                                borderRadius: 12,
                                borderWidth: 1,
                                borderColor: COLORS.slate[200],
                                gap: 4,
                              }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800] }}>
                                {ref.source.description} ({ref.source.license})
                              </Text>
                              <Text style={{ fontSize: 12, color: COLORS.slate[600] }}>
                                Độ khớp: {ref.match_quality} • {ref.match_note}
                              </Text>
                              {ref.per_100g && (
                                <Text style={{ fontSize: 12, color: COLORS.slate[800], marginTop: 4 }}>
                                  Tham chiếu / 100g: {formatNutrient(ref.per_100g.energy_kcal, 'kcal')} • Đạm{' '}
                                  {formatNutrient(ref.per_100g.protein_g, 'g')} • Tinh bột{' '}
                                  {formatNutrient(ref.per_100g.carbs_g, 'g')} • Béo{' '}
                                  {formatNutrient(ref.per_100g.fat_g, 'g')}
                                </Text>
                              )}
                            </View>
                          ))
                        )}
                      </View>
                    )}
                  </View>
                </View>
              ) : null}
            </View>
          ) : (
            /* Dish List View */
            <View style={{ gap: 14 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#ffffff',
                  borderRadius: 14,
                  paddingHorizontal: 14,
                  height: 46,
                  borderWidth: 1,
                  borderColor: COLORS.slate[200],
                }}
              >
                <Search size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
                <TextInput
                  style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
                  placeholder="Tìm món ăn để tra cứu dinh dưỡng..."
                  placeholderTextColor={COLORS.slate[400]}
                  value={dishSearch}
                  onChangeText={setDishSearch}
                />
              </View>

              {listLoading ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <ActivityIndicator size="large" color={COLORS.primary[600]} />
                  <Text style={{ marginTop: 12, fontSize: 14, color: COLORS.slate[700] }}>
                    Đang tải danh sách món ăn...
                  </Text>
                  {listSlow && (
                    <Text style={{ marginTop: 6, fontSize: 12, color: COLORS.slate[500], textAlign: 'center' }}>
                      Máy chủ có thể đang khởi động (khoảng 30 giây), vui lòng đợi...
                    </Text>
                  )}
                </View>
              ) : listError ? (
                renderNutritionErrorBox(listError, () => void loadDishList())
              ) : dishList ? (
                <>
                  {dishList.recipe_provenance_blockers.length > 0 && (
                    <View
                      style={{
                        backgroundColor: '#fffbeb',
                        borderRadius: 14,
                        padding: 14,
                        borderWidth: 1,
                        borderColor: '#fde68a',
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: 'bold', color: '#92400e', marginBottom: 4 }}>
                        Lưu ý chung về dữ liệu dinh dưỡng
                      </Text>
                      {dishList.recipe_provenance_blockers.map((b, i) => (
                        <Text key={`prov-${i}`} style={{ fontSize: 12, color: '#78350f', marginTop: 2 }}>
                          • {b}
                        </Text>
                      ))}
                    </View>
                  )}

                  {filteredDishes.length === 0 ? (
                    <View
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: 16,
                        padding: 24,
                        alignItems: 'center',
                        borderWidth: 1,
                        borderColor: COLORS.slate[200],
                      }}
                    >
                      <UtensilsCrossed size={30} color={COLORS.slate[300]} />
                      <Text style={{ marginTop: 10, fontSize: 14, color: COLORS.slate[600] }}>
                        Không có món ăn nào phù hợp.
                      </Text>
                    </View>
                  ) : (
                    filteredDishes.map((dish) => {
                      const qMeta = DATA_QUALITY_META[dish.data_quality];
                      return (
                        <TouchableOpacity
                          key={dish.dish_key}
                          onPress={() => handleSelectDish(dish.dish_key)}
                          style={{
                            backgroundColor: '#ffffff',
                            borderRadius: 16,
                            padding: 16,
                            borderWidth: 1,
                            borderColor: COLORS.slate[200],
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <View style={{ flex: 1, paddingRight: 12 }}>
                            <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
                              {dish.name_vi}
                            </Text>
                            {dish.name_en && (
                              <Text style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 2 }}>
                                {dish.name_en}
                              </Text>
                            )}
                            <View
                              style={{
                                alignSelf: 'flex-start',
                                marginTop: 8,
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: 6,
                                backgroundColor: qMeta.bg,
                                borderWidth: 1,
                                borderColor: qMeta.border,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: 'bold', color: qMeta.text }}>
                                {qMeta.label}
                              </Text>
                            </View>
                          </View>
                          <ChevronRight size={20} color={COLORS.slate[400]} />
                        </TouchableOpacity>
                      );
                    })
                  )}
                </>
              ) : null}
            </View>
          )}
        </ScrollView>
      )}

      {/* Ingredient Detail Modal */}
      <Modal
        visible={ingredientModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIngredientModalOpen(false)}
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
              padding: 20,
              paddingBottom: Math.max(insets.bottom + 16, 24),
              maxHeight: '75%',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <Text style={{ fontSize: 17, fontWeight: 'bold', color: COLORS.slate[900] }}>
                Chi tiết nguyên liệu
              </Text>
              <TouchableOpacity onPress={() => setIngredientModalOpen(false)}>
                <X size={22} color={COLORS.slate[600]} />
              </TouchableOpacity>
            </View>

            {ingredientLoading ? (
              <ActivityIndicator size="large" color={COLORS.primary[600]} style={{ marginVertical: 30 }} />
            ) : ingredientError ? (
              renderNutritionErrorBox(ingredientError)
            ) : ingredientData ? (
              <ScrollView contentContainerStyle={{ gap: 10 }}>
                <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
                  {ingredientData.ingredient.name_vi || ingredientData.ingredient.ingredient_id}
                </Text>
                {ingredientData.ingredient.source && (
                  <Text style={{ fontSize: 12, color: COLORS.slate[600] }}>
                    Nguồn: {ingredientData.ingredient.source.description} ({ingredientData.ingredient.source.license})
                  </Text>
                )}
                {ingredientData.official ? (
                  <View
                    style={{
                      backgroundColor: COLORS.slate[50],
                      padding: 12,
                      borderRadius: 12,
                      gap: 4,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800] }}>
                      Giá trị trên 100g:
                    </Text>
                    <Text style={{ fontSize: 13, color: COLORS.slate[700] }}>
                      Calo: {formatNutrient(ingredientData.ingredient.per_100g.energy_kcal, 'kcal')} • Đạm:{' '}
                      {formatNutrient(ingredientData.ingredient.per_100g.protein_g, 'g')} • Tinh bột:{' '}
                      {formatNutrient(ingredientData.ingredient.per_100g.carbs_g, 'g')} • Béo:{' '}
                      {formatNutrient(ingredientData.ingredient.per_100g.fat_g, 'g')}
                    </Text>
                  </View>
                ) : (
                  <Text style={{ fontSize: 13, color: '#b45309' }}>
                    Nguyên liệu chưa đủ điều kiện công bố chính thức.
                  </Text>
                )}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}
