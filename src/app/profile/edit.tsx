import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, User, Phone, Mail, Camera, CheckCircle2 } from 'lucide-react-native';
import { useAuthStore } from '../../store/authStore';
import { apiClient } from '../../lib/api/client';
import { getStorageItem } from '../../lib/storage/authStorage';
import { pickImageFromLibrary } from '../../lib/media/imagePicker';
import {
  parseAvatarUploadResponse,
  resolveAvatarUrl,
  validateAvatarAsset,
} from '../../lib/media/avatarUpload';
import { API_BASE_URL, COLORS, STORAGE_KEYS } from '../../constants';

export default function EditProfileScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email] = useState(user?.email || '');
  const [isLoading, setIsLoading] = useState(false);

  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarStatus, setAvatarStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const currentAvatarUri =
    previewUri ?? resolveAvatarUrl(user?.avatar || user?.picture, API_BASE_URL);

  const handlePickAndUploadAvatar = async () => {
    if (isUploadingAvatar) return;
    setAvatarStatus(null);

    const picked = await pickImageFromLibrary();
    if (picked.status === 'cancelled') return;
    if (picked.status === 'denied' || picked.status === 'error') {
      setAvatarStatus({ type: 'error', text: picked.message });
      return;
    }

    const validationError = validateAvatarAsset(picked.asset);
    if (validationError) {
      setAvatarStatus({ type: 'error', text: validationError });
      return;
    }

    setPreviewUri(picked.asset.uri);
    setIsUploadingAvatar(true);

    try {
      const formData = new FormData();
      if (Platform.OS === 'web') {
        const blobRes = await fetch(picked.asset.uri);
        const blob = await blobRes.blob();
        formData.append('file', blob, picked.asset.fileName);
      } else {
        formData.append('file', {
          uri: picked.asset.uri,
          name: picked.asset.fileName,
          type: picked.asset.mimeType,
        } as any);
      }

      const res = await apiClient.post('/auth/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        transformRequest: (data) => data,
      });

      const returnedUrl = parseAvatarUploadResponse(res);
      if (!returnedUrl) {
        setAvatarStatus({
          type: 'error',
          text: 'Máy chủ không trả về đường dẫn ảnh đại diện hợp lệ.',
        });
        setPreviewUri(null);
        return;
      }

      if (user) {
        const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
        if (token) {
          await useAuthStore.getState().setAuth(
            { ...user, avatar: returnedUrl, picture: returnedUrl },
            token,
          );
        }
      }

      setPreviewUri(null);
      setAvatarStatus({ type: 'success', text: 'Ảnh đại diện đã được cập nhật!' });
    } catch (err: any) {
      setPreviewUri(null);
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể tải ảnh đại diện lên lúc này.';
      setAvatarStatus({
        type: 'error',
        text: typeof msg === 'string' ? msg : 'Tải ảnh đại diện thất bại.',
      });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!name.trim()) {
      Alert.alert('Thông báo', 'Họ và tên không được để trống!');
      return;
    }

    try {
      setIsLoading(true);
      await apiClient.patch('/auth/profile', {
        firstName: name.trim(),
        phone: phone.trim(),
      });

      if (user) {
        const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
        if (token) {
          await useAuthStore.getState().setAuth(
            { ...user, firstName: name.trim(), fullName: name.trim(), name: name.trim(), phone: phone.trim() },
            token,
          );
        }
      }

      setIsLoading(false);

      Alert.alert('Thành Công! 🎉', 'Thông tin cá nhân đã được cập nhật!', [
        {
          text: 'Quay lại Hồ sơ',
          onPress: () => router.back(),
        },
      ]);
    } catch (err: any) {
      setIsLoading(false);
      Alert.alert('Cập nhật thất bại', err?.message || 'Không thể cập nhật thông tin lúc này.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#ffffff' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
        {/* Header */}
        <View
          style={{
            backgroundColor: '#ffffff',
            paddingTop: 50,
            paddingBottom: 16,
            paddingHorizontal: 20,
            flexDirection: 'row',
            alignItems: 'center',
            borderBottomWidth: 1,
            borderBottomColor: COLORS.slate[200],
          }}
        >
          <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
            <ArrowLeft size={22} color={COLORS.slate[800]} />
          </TouchableOpacity>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
            Cập Nhật Thông Tin Cá Nhân
          </Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20 }}>
          {/* Avatar Section */}
          <View style={{ alignItems: 'center', marginVertical: 20 }}>
            <View style={{ position: 'relative' }}>
              <View
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 48,
                  backgroundColor: COLORS.primary[100],
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: COLORS.primary[600],
                  overflow: 'hidden',
                }}
              >
                {currentAvatarUri ? (
                  <Image source={{ uri: currentAvatarUri }} style={{ width: 96, height: 96 }} />
                ) : (
                  <User size={46} color={COLORS.primary[700]} />
                )}
                {isUploadingAvatar && (
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                      backgroundColor: 'rgba(15, 23, 42, 0.45)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ActivityIndicator size="small" color="#ffffff" />
                  </View>
                )}
              </View>

              <TouchableOpacity
                onPress={() => void handlePickAndUploadAvatar()}
                disabled={isUploadingAvatar}
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  backgroundColor: COLORS.slate[900],
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: '#ffffff',
                }}
              >
                <Camera size={16} color="#ffffff" />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: COLORS.slate[500], marginTop: 10 }}>
              Chạm vào biểu tượng camera để đổi ảnh đại diện (tối đa 5MB)
            </Text>
            {avatarStatus && (
              <Text
                style={{
                  marginTop: 6,
                  fontSize: 12,
                  fontWeight: '600',
                  color: avatarStatus.type === 'success' ? COLORS.primary[700] : '#e11d48',
                  textAlign: 'center',
                }}
              >
                {avatarStatus.text}
              </Text>
            )}
          </View>

          {/* Form Fields */}
          <View style={{ gap: 16 }}>
            {/* Name */}
            <View>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800], marginBottom: 6 }}>
                Họ và Tên
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: COLORS.slate[200] }}>
                <User size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
                <TextInput
                  style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
                  value={name}
                  onChangeText={setName}
                  placeholder="Nhập họ tên..."
                />
              </View>
            </View>

            {/* Phone */}
            <View>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800], marginBottom: 6 }}>
                Số Điện Thoại
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: COLORS.slate[200] }}>
                <Phone size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
                <TextInput
                  style={{ flex: 1, fontSize: 14, color: COLORS.slate[900] }}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="Nhập số điện thoại..."
                  keyboardType="phone-pad"
                />
              </View>
            </View>

            {/* Email (Disabled) */}
            <View>
              <Text style={{ fontSize: 13, fontWeight: 'bold', color: COLORS.slate[800], marginBottom: 6 }}>
                Địa Chỉ Email (Cố định)
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.slate[100], borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: COLORS.slate[200] }}>
                <Mail size={18} color={COLORS.slate[400]} style={{ marginRight: 10 }} />
                <Text style={{ fontSize: 14, color: COLORS.slate[500] }}>{email}</Text>
              </View>
            </View>
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            onPress={handleSaveProfile}
            disabled={isLoading}
            style={{
              backgroundColor: COLORS.primary[600],
              height: 52,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              marginTop: 30,
            }}
          >
            {isLoading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <CheckCircle2 size={20} color="#ffffff" style={{ marginRight: 8 }} />
                <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: 'bold' }}>
                  LƯU THÔNG TIN
                </Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
