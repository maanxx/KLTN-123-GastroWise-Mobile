import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Dna,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react-native';
import Svg, { Circle, Line, Polygon, Text as SvgText } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants';
import { tracker } from '../../lib/analytics/tracker';
import { apiClient } from '../../lib/api/client';
import {
  TASTE_BUDGET_OPTIONS,
  TASTE_CUISINE_OPTIONS,
  TASTE_DIETARY_OPTIONS,
  TASTE_DIMENSIONS,
  TASTE_DISLIKED_SUGGESTIONS,
  TASTE_QUIZ_SAVORY_OPTIONS,
  TASTE_QUIZ_SPICY_OPTIONS,
  TASTE_QUIZ_SWEET_OPTIONS,
  addTasteItem,
  buildTasteDnaUpdatePayload,
  buildTasteQuizPayload,
  initialQuizAnswers,
  listIncludes,
  parseTasteDnaProfile,
  profileToForm,
  removeTasteItem,
  roundScore,
  toggleTasteItem,
  type TasteBudgetPreference,
  type TasteDimensionKey,
  type TasteDnaFormState,
  type TasteDnaProfile,
  type TasteQuizAnswers,
} from '../../lib/tasteDna/tasteDnaForm';

export default function TasteDnaScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [profile, setProfile] = useState<TasteDnaProfile | null>(null);
  const [form, setForm] = useState<TasteDnaFormState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Custom list inputs
  const [cuisineInput, setCuisineInput] = useState('');
  const [dietaryInput, setDietaryInput] = useState('');
  const [dislikedInput, setDislikedInput] = useState('');

  // Quiz modal state
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<TasteQuizAnswers | null>(null);
  const [isSubmittingQuiz, setIsSubmittingQuiz] = useState(false);

  const fetchProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const res = await apiClient.get('/taste-dna/me');
      const parsed = parseTasteDnaProfile(res);
      if (!parsed) {
        setLoadError('Máy chủ trả về dữ liệu khẩu vị không đúng định dạng.');
        setProfile(null);
        setForm(null);
        return;
      }
      setProfile(parsed);
      setForm(profileToForm(parsed));
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Không thể tải hồ sơ Taste DNA. Vui lòng thử lại.';
      setLoadError(typeof msg === 'string' ? msg : 'Không thể tải hồ sơ Taste DNA.');
      setProfile(null);
      setForm(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProfile();
    tracker.trackView('cuisine', 'taste_dna_profile');
  }, [fetchProfile]);

  const updatePayload = useMemo(() => {
    if (!profile || !form) return {};
    return buildTasteDnaUpdatePayload(profile, form);
  }, [profile, form]);

  const hasUnsavedChanges = Object.keys(updatePayload).length > 0;

  const handleSave = async () => {
    if (!profile || !form || !hasUnsavedChanges || isSaving) return;
    try {
      setIsSaving(true);
      const res = await apiClient.patch('/taste-dna/me', updatePayload);
      const updated = parseTasteDnaProfile(res);
      if (updated) {
        setProfile(updated);
        setForm(profileToForm(updated));
      } else {
        await fetchProfile();
      }
      tracker.trackClick('cuisine', 'taste_dna_save', updatePayload);
      Alert.alert(
        'Đã lưu hồ sơ khẩu vị',
        'Hồ sơ Taste DNA của bạn đã được cập nhật và đồng bộ với hệ thống gợi ý.',
      );
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Không thể cập nhật hồ sơ khẩu vị lúc này.';
      Alert.alert('Lưu thất bại', typeof msg === 'string' ? msg : 'Không thể cập nhật.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenQuiz = () => {
    if (!profile) return;
    setQuizAnswers(initialQuizAnswers(profile));
    setIsQuizOpen(true);
  };

  const submitQuizNow = async () => {
    if (!quizAnswers || isSubmittingQuiz) return;
    const payload = buildTasteQuizPayload(quizAnswers);
    if (!payload) {
      Alert.alert('Thiếu thông tin', 'Vui lòng trả lời đủ 3 câu hỏi khẩu vị bắt buộc.');
      return;
    }

    try {
      setIsSubmittingQuiz(true);
      const res = await apiClient.post('/taste-dna/quiz', payload);
      const updated = parseTasteDnaProfile(res);
      if (updated) {
        setProfile(updated);
        setForm(profileToForm(updated));
      } else {
        await fetchProfile();
      }
      setIsQuizOpen(false);
      tracker.trackClick('cuisine', 'taste_dna_quiz_submit', payload);
      Alert.alert(
        'Hoàn tất Quiz khẩu vị',
        'Hồ sơ Taste DNA của bạn đã được cập nhật theo kết quả Quiz.',
      );
    } catch (error: any) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Không thể gửi Quiz khẩu vị lúc này.';
      Alert.alert('Gửi Quiz thất bại', typeof msg === 'string' ? msg : 'Không thể gửi Quiz.');
    } finally {
      setIsSubmittingQuiz(false);
    }
  };

  const handleSubmitQuiz = () => {
    if (!quizAnswers) return;
    const payload = buildTasteQuizPayload(quizAnswers);
    if (!payload) {
      Alert.alert('Thiếu thông tin', 'Vui lòng trả lời đủ 3 câu hỏi khẩu vị bắt buộc.');
      return;
    }

    if (hasUnsavedChanges) {
      Alert.alert(
        'Ghi đè thay đổi chưa lưu?',
        'Bạn đang có chỉnh sửa thủ công chưa lưu. Gửi Quiz sẽ thay thế các mức Cay, Ngọt, Đậm đà theo kết quả Quiz.',
        [
          { text: 'Hủy', style: 'cancel' },
          { text: 'Xác nhận gửi Quiz', onPress: () => void submitQuizNow() },
        ],
      );
      return;
    }

    void submitQuizNow();
  };

  const handleResetToProfile = () => {
    if (!profile) return;
    setForm(profileToForm(profile));
  };

  const handleAddCustom = (
    field: 'favoriteCuisines' | 'dietaryRestrictions' | 'dislikedIngredients',
    raw: string,
    clearInput: () => void,
  ) => {
    if (!form) return;
    const result = addTasteItem(form[field], raw);
    if (!result.ok) {
      Alert.alert('Không hợp lệ', result.message);
      return;
    }
    setForm({ ...form, [field]: result.list });
    clearInput();
  };

  // Radar chart helper
  const size = 250;
  const center = size / 2;
  const radius = size * 0.34;
  const renderRadarChart = () => {
    if (!form) return null;
    const dims = [
      { label: 'Cay', val: form.scores.spicy },
      { label: 'Ngọt', val: form.scores.sweet },
      { label: 'Chua', val: form.scores.sour },
      { label: 'Mặn', val: form.scores.salty },
      { label: 'Đậm đà', val: form.scores.umami },
      { label: 'Đắng', val: form.scores.bitter },
    ];
    const angleStep = (Math.PI * 2) / dims.length;
    const getPoint = (val: number, idx: number) => {
      const angle = idx * angleStep - Math.PI / 2;
      const r = val * radius;
      return `${center + r * Math.cos(angle)},${center + r * Math.sin(angle)}`;
    };
    const dataPoints = dims.map((d, i) => getPoint(d.val, i)).join(' ');
    const gridLevels = [0.25, 0.5, 0.75, 1];

    return (
      <View style={{ alignItems: 'center', marginVertical: 8 }}>
        <Svg width={size} height={size}>
          {gridLevels.map((lvl) => (
            <Polygon
              key={lvl}
              points={dims.map((_, i) => getPoint(lvl, i)).join(' ')}
              fill="none"
              stroke={COLORS.slate[200]}
              strokeWidth="1"
            />
          ))}
          {dims.map((_, i) => {
            const angle = i * angleStep - Math.PI / 2;
            return (
              <Line
                key={`axis-${i}`}
                x1={center}
                y1={center}
                x2={center + radius * Math.cos(angle)}
                y2={center + radius * Math.sin(angle)}
                stroke={COLORS.slate[200]}
                strokeWidth="1"
              />
            );
          })}
          <Polygon
            points={dataPoints}
            fill="rgba(16, 185, 129, 0.25)"
            stroke={COLORS.primary[600]}
            strokeWidth="2.5"
          />
          {dims.map((d, i) => {
            const angle = i * angleStep - Math.PI / 2;
            const r = d.val * radius;
            return (
              <Circle
                key={`dot-${i}`}
                cx={center + r * Math.cos(angle)}
                cy={center + r * Math.sin(angle)}
                r="4"
                fill={COLORS.primary[700]}
              />
            );
          })}
          {dims.map((d, i) => {
            const angle = i * angleStep - Math.PI / 2;
            const r = radius + 24;
            return (
              <SvgText
                key={`lbl-${i}`}
                x={center + r * Math.cos(angle)}
                y={center + r * Math.sin(angle) + 4}
                fill={COLORS.slate[700]}
                fontSize="11"
                fontWeight="bold"
                textAnchor="middle"
              >
                {d.label}
              </SvgText>
            );
          })}
        </Svg>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingTop: Math.max(insets.top + 8, 46),
          paddingBottom: 14,
          paddingHorizontal: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
            <ArrowLeft size={22} color={COLORS.slate[800]} />
          </TouchableOpacity>
          <Dna size={20} color={COLORS.primary[600]} style={{ marginRight: 8 }} />
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
            Hồ Sơ Taste DNA
          </Text>
        </View>
        {profile && (
          <TouchableOpacity
            onPress={handleOpenQuiz}
            style={{
              backgroundColor: '#fff7ed',
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: '#fed7aa',
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Sparkles size={14} color="#ea580c" style={{ marginRight: 5 }} />
            <Text style={{ fontSize: 12, fontWeight: 'bold', color: '#c2410c' }}>
              Làm Quiz
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <ActivityIndicator size="large" color={COLORS.primary[600]} />
          <Text style={{ marginTop: 12, fontSize: 14, color: COLORS.slate[600] }}>
            Đang tải hồ sơ khẩu vị...
          </Text>
        </View>
      ) : loadError || !profile || !form ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <AlertCircle size={36} color="#e11d48" />
          <Text
            style={{
              marginTop: 12,
              fontSize: 16,
              fontWeight: 'bold',
              color: COLORS.slate[900],
              textAlign: 'center',
            }}
          >
            Không tải được hồ sơ Taste DNA
          </Text>
          <Text
            style={{
              marginTop: 6,
              fontSize: 13,
              color: COLORS.slate[600],
              textAlign: 'center',
            }}
          >
            {loadError || 'Vui lòng kiểm tra đăng nhập và thử lại.'}
          </Text>
          <TouchableOpacity
            onPress={() => void fetchProfile()}
            style={{
              marginTop: 16,
              backgroundColor: COLORS.primary[600],
              paddingHorizontal: 18,
              paddingVertical: 11,
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <RefreshCw size={15} color="#ffffff" style={{ marginRight: 6 }} />
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 14 }}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 18 }}>
          {/* Confidence & Quick Quiz Banner */}
          <View
            style={{
              backgroundColor: COLORS.slate[900],
              borderRadius: 18,
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15 }}>
                Độ tin cậy hồ sơ: {Math.round(profile.confidenceScore * 100)}%
              </Text>
              <Text style={{ color: COLORS.slate[400], fontSize: 12, marginTop: 3 }}>
                Đã ghi nhận {profile.interactionCount} tương tác • Làm Quiz để thiết lập nhanh 3 vị chính
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleOpenQuiz}
              style={{
                backgroundColor: COLORS.primary[600],
                paddingHorizontal: 14,
                paddingVertical: 9,
                borderRadius: 10,
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 12 }}>Quiz 3 câu</Text>
            </TouchableOpacity>
          </View>

          {/* 6D Radar Chart + Steppers */}
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900] }}>
                Biểu đồ khẩu vị 6 chiều
              </Text>
              {hasUnsavedChanges && (
                <TouchableOpacity onPress={handleResetToProfile} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <RotateCcw size={14} color={COLORS.slate[600]} style={{ marginRight: 4 }} />
                  <Text style={{ fontSize: 12, color: COLORS.slate[600] }}>Hoàn tác</Text>
                </TouchableOpacity>
              )}
            </View>

            {renderRadarChart()}

            <View style={{ gap: 12, marginTop: 8 }}>
              {TASTE_DIMENSIONS.map(({ key, label }) => {
                const value = form.scores[key];
                const setDim = (next: number) =>
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          scores: { ...prev.scores, [key]: roundScore(next) },
                        }
                      : prev,
                  );
                return (
                  <View
                    key={key}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '600', color: COLORS.slate[800], flex: 1 }}>
                      {label}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <TouchableOpacity
                        onPress={() => setDim(value - 0.05)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          backgroundColor: COLORS.slate[100],
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Minus size={16} color={COLORS.slate[700]} />
                      </TouchableOpacity>
                      <Text
                        style={{
                          width: 46,
                          textAlign: 'center',
                          fontSize: 13,
                          fontWeight: 'bold',
                          color: COLORS.primary[700],
                        }}
                      >
                        {Math.round(value * 100)}%
                      </Text>
                      <TouchableOpacity
                        onPress={() => setDim(value + 0.05)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          backgroundColor: COLORS.slate[100],
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Plus size={16} color={COLORS.slate[700]} />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Favorite Cuisines / Dishes */}
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
              gap: 10,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
              Món ăn & Ẩm thực yêu thích
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TASTE_CUISINE_OPTIONS.map((item) => {
                const selected = listIncludes(form.favoriteCuisines, item);
                return (
                  <TouchableOpacity
                    key={item}
                    onPress={() =>
                      setForm({
                        ...form,
                        favoriteCuisines: toggleTasteItem(form.favoriteCuisines, item),
                      })
                    }
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                      backgroundColor: selected ? COLORS.primary[600] : '#ffffff',
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                  >
                    {selected && <Check size={13} color="#ffffff" style={{ marginRight: 4 }} />}
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: selected ? '#ffffff' : COLORS.slate[700],
                      }}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Custom selected items not in presets */}
            {form.favoriteCuisines.filter((x) => !listIncludes(TASTE_CUISINE_OPTIONS, x)).length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {form.favoriteCuisines
                  .filter((x) => !listIncludes(TASTE_CUISINE_OPTIONS, x))
                  .map((custom) => (
                    <TouchableOpacity
                      key={custom}
                      onPress={() =>
                        setForm({
                          ...form,
                          favoriteCuisines: removeTasteItem(form.favoriteCuisines, custom),
                        })
                      }
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 20,
                        backgroundColor: '#ecfdf5',
                        borderWidth: 1,
                        borderColor: COLORS.primary[500],
                        flexDirection: 'row',
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12, color: COLORS.primary[700], marginRight: 4 }}>
                        {custom}
                      </Text>
                      <X size={12} color={COLORS.primary[700]} />
                    </TouchableOpacity>
                  ))}
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={cuisineInput}
                onChangeText={setCuisineInput}
                placeholder="Thêm món hoặc ẩm thực khác..."
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: COLORS.slate[300],
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  fontSize: 13,
                }}
              />
              <TouchableOpacity
                onPress={() =>
                  handleAddCustom('favoriteCuisines', cuisineInput, () => setCuisineInput(''))
                }
                style={{
                  backgroundColor: COLORS.slate[900],
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Thêm</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Dietary Restrictions */}
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
              gap: 10,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
              Chế độ ăn & Lưu ý
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TASTE_DIETARY_OPTIONS.map((item) => {
                const selected = listIncludes(form.dietaryRestrictions, item);
                return (
                  <TouchableOpacity
                    key={item}
                    onPress={() =>
                      setForm({
                        ...form,
                        dietaryRestrictions: toggleTasteItem(form.dietaryRestrictions, item),
                      })
                    }
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: selected ? '#f97316' : COLORS.slate[200],
                      backgroundColor: selected ? '#fff7ed' : '#ffffff',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: selected ? '#c2410c' : COLORS.slate[700],
                      }}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {form.dietaryRestrictions.filter((x) => !listIncludes(TASTE_DIETARY_OPTIONS, x)).length >
              0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {form.dietaryRestrictions
                  .filter((x) => !listIncludes(TASTE_DIETARY_OPTIONS, x))
                  .map((custom) => (
                    <TouchableOpacity
                      key={custom}
                      onPress={() =>
                        setForm({
                          ...form,
                          dietaryRestrictions: removeTasteItem(form.dietaryRestrictions, custom),
                        })
                      }
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 20,
                        backgroundColor: '#fff7ed',
                        borderWidth: 1,
                        borderColor: '#fb923c',
                        flexDirection: 'row',
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12, color: '#c2410c', marginRight: 4 }}>
                        {custom}
                      </Text>
                      <X size={12} color="#c2410c" />
                    </TouchableOpacity>
                  ))}
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={dietaryInput}
                onChangeText={setDietaryInput}
                placeholder="Thêm chế độ ăn khác..."
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: COLORS.slate[300],
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  fontSize: 13,
                }}
              />
              <TouchableOpacity
                onPress={() =>
                  handleAddCustom('dietaryRestrictions', dietaryInput, () => setDietaryInput(''))
                }
                style={{
                  backgroundColor: COLORS.slate[900],
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Thêm</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Disliked Ingredients */}
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
              gap: 10,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
              Nguyên liệu cần tránh
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TASTE_DISLIKED_SUGGESTIONS.map((item) => {
                const selected = listIncludes(form.dislikedIngredients, item);
                return (
                  <TouchableOpacity
                    key={item}
                    onPress={() =>
                      setForm({
                        ...form,
                        dislikedIngredients: toggleTasteItem(form.dislikedIngredients, item),
                      })
                    }
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 20,
                      borderWidth: 1,
                      borderColor: selected ? '#e11d48' : COLORS.slate[200],
                      backgroundColor: selected ? '#fff1f2' : '#ffffff',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '600',
                        color: selected ? '#be123c' : COLORS.slate[700],
                      }}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {form.dislikedIngredients.filter((x) => !listIncludes(TASTE_DISLIKED_SUGGESTIONS, x))
              .length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {form.dislikedIngredients
                  .filter((x) => !listIncludes(TASTE_DISLIKED_SUGGESTIONS, x))
                  .map((custom) => (
                    <TouchableOpacity
                      key={custom}
                      onPress={() =>
                        setForm({
                          ...form,
                          dislikedIngredients: removeTasteItem(form.dislikedIngredients, custom),
                        })
                      }
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 20,
                        backgroundColor: '#fff1f2',
                        borderWidth: 1,
                        borderColor: '#fda4af',
                        flexDirection: 'row',
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 12, color: '#be123c', marginRight: 4 }}>
                        {custom}
                      </Text>
                      <X size={12} color="#be123c" />
                    </TouchableOpacity>
                  ))}
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={dislikedInput}
                onChangeText={setDislikedInput}
                placeholder="Thêm nguyên liệu không ăn được..."
                style={{
                  flex: 1,
                  borderWidth: 1,
                  borderColor: COLORS.slate[300],
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  fontSize: 13,
                }}
              />
              <TouchableOpacity
                onPress={() =>
                  handleAddCustom('dislikedIngredients', dislikedInput, () => setDislikedInput(''))
                }
                style={{
                  backgroundColor: COLORS.slate[900],
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>Thêm</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Budget Preference */}
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 18,
              padding: 16,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
              gap: 10,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: 'bold', color: COLORS.slate[900] }}>
              Ngân sách ưu tiên
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {TASTE_BUDGET_OPTIONS.map((opt) => {
                const selected = form.budgetPreference === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setForm({ ...form, budgetPreference: opt.value })}
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                      backgroundColor: selected ? '#ecfdf5' : '#ffffff',
                      alignItems: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: 'bold',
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

          {/* Save Button */}
          <TouchableOpacity
            onPress={() => void handleSave()}
            disabled={!hasUnsavedChanges || isSaving}
            style={{
              backgroundColor:
                !hasUnsavedChanges || isSaving ? COLORS.slate[300] : COLORS.primary[600],
              paddingVertical: 15,
              borderRadius: 14,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <Save size={18} color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 15 }}>
                  {hasUnsavedChanges ? 'Lưu hồ sơ Taste DNA' : 'Đã đồng bộ với máy chủ'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* Taste Quiz Modal */}
      <Modal
        visible={isQuizOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsQuizOpen(false)}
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
              maxHeight: '88%',
              paddingBottom: Math.max(insets.bottom + 14, 20),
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
                Quiz Khẩu Vị (3 câu hỏi)
              </Text>
              <TouchableOpacity onPress={() => setIsQuizOpen(false)}>
                <X size={22} color={COLORS.slate[600]} />
              </TouchableOpacity>
            </View>

            {quizAnswers && (
              <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
                <Text style={{ fontSize: 12, color: COLORS.slate[600] }}>
                  Hoàn thành 3 câu hỏi bắt buộc để hệ thống thiết lập nhanh mức Cay, Ngọt, Đậm đà.
                </Text>

                {/* Q1: Spicy */}
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                    1. Bạn ăn cay ở mức nào? *
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {TASTE_QUIZ_SPICY_OPTIONS.map((opt) => {
                      const selected = quizAnswers.spicyLevel === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          onPress={() => setQuizAnswers({ ...quizAnswers, spicyLevel: opt.value })}
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 20,
                            borderWidth: 1,
                            borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                            backgroundColor: selected ? COLORS.primary[600] : '#ffffff',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '600',
                              color: selected ? '#ffffff' : COLORS.slate[700],
                            }}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Q2: Sweet */}
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                    2. Bạn thích vị ngọt như thế nào? *
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {TASTE_QUIZ_SWEET_OPTIONS.map((opt) => {
                      const selected = quizAnswers.sweetTooth === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          onPress={() => setQuizAnswers({ ...quizAnswers, sweetTooth: opt.value })}
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 20,
                            borderWidth: 1,
                            borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                            backgroundColor: selected ? COLORS.primary[600] : '#ffffff',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '600',
                              color: selected ? '#ffffff' : COLORS.slate[700],
                            }}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Q3: Savory */}
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                    3. Bạn thích món ăn thanh đạm hay đậm đà? *
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {TASTE_QUIZ_SAVORY_OPTIONS.map((opt) => {
                      const selected = quizAnswers.savoryPreference === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          onPress={() =>
                            setQuizAnswers({ ...quizAnswers, savoryPreference: opt.value })
                          }
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 20,
                            borderWidth: 1,
                            borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                            backgroundColor: selected ? COLORS.primary[600] : '#ffffff',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '600',
                              color: selected ? '#ffffff' : COLORS.slate[700],
                            }}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Budget in Quiz */}
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: COLORS.slate[900] }}>
                    Ngân sách ưu tiên
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {TASTE_BUDGET_OPTIONS.map((opt) => {
                      const selected = quizAnswers.budget === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          onPress={() =>
                            setQuizAnswers({
                              ...quizAnswers,
                              budget: opt.value as TasteBudgetPreference,
                            })
                          }
                          style={{
                            flex: 1,
                            paddingVertical: 9,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: selected ? COLORS.primary[600] : COLORS.slate[200],
                            backgroundColor: selected ? '#ecfdf5' : '#ffffff',
                            alignItems: 'center',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: 'bold',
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
              </ScrollView>
            )}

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
                onPress={() => setIsQuizOpen(false)}
                style={{
                  flex: 1,
                  paddingVertical: 13,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: COLORS.slate[300],
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: COLORS.slate[700] }}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSubmitQuiz}
                disabled={
                  isSubmittingQuiz ||
                  !quizAnswers?.spicyLevel ||
                  !quizAnswers?.sweetTooth ||
                  !quizAnswers?.savoryPreference
                }
                style={{
                  flex: 2,
                  paddingVertical: 13,
                  borderRadius: 14,
                  backgroundColor:
                    isSubmittingQuiz ||
                    !quizAnswers?.spicyLevel ||
                    !quizAnswers?.sweetTooth ||
                    !quizAnswers?.savoryPreference
                      ? COLORS.slate[300]
                      : COLORS.primary[600],
                  alignItems: 'center',
                }}
              >
                {isSubmittingQuiz ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={{ fontSize: 14, fontWeight: 'bold', color: '#ffffff' }}>
                    Cập nhật Taste DNA
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
