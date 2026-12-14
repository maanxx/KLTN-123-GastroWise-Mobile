import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Image } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  User,
  ShieldCheck,
  KeyRound,
  Heart,
  Headphones,
  LogOut,
  ChevronRight,
  LogIn,
  Camera,
  Dna,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore, normalizeAuthUser } from '../../store/authStore';
import { apiClient } from '../../lib/api/client';
import { resolveAvatarUrl } from '../../lib/media/avatarUpload';
import { getStorageItem } from '../../lib/storage/authStorage';
import { API_BASE_URL, COLORS, STORAGE_KEYS } from '../../constants';

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((state) => state.user);
  const setAuth = useAuthStore((state) => state.setAuth);
  const logout = useAuthStore((state) => state.logout);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const avatarUri = resolveAvatarUrl(user?.avatar || user?.picture, API_BASE_URL);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let active = true;
      (async () => {
        try {
          const res = await apiClient.get('/auth/profile');
          const token = await getStorageItem(STORAGE_KEYS.ACCESS_TOKEN);
          if (active && res && token) {
            setAvatarLoadError(false);
            await setAuth(normalizeAuthUser(res), token);
          }
        } catch {
          // Keep cached user if refresh fails transiently
        }
      })();
      return () => {
        active = false;
      };
    }, [user?.id]),
  );

  const handleLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất khỏi ứng dụng GastroWise?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      {/* Top Header */}
      <View
        style={{
          backgroundColor: '#ffffff',
          paddingTop: Math.max(insets.top + 8, 46),
          paddingBottom: 16,
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <Text style={{ fontSize: 22, fontWeight: 'bold', color: COLORS.slate[900] }}>
          Tài Khoản Cá Nhân
        </Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {/* User Info Card */}
        {user ? (
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 20,
              padding: 20,
              flexDirection: 'row',
              alignItems: 'center',
              marginBottom: 20,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
            }}
          >
            <View
              style={{
                width: 60,
                height: 60,
                borderRadius: 30,
                backgroundColor: COLORS.primary[50],
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 16,
                borderWidth: 1,
                borderColor: COLORS.primary[100],
                overflow: 'hidden',
              }}
            >
              {avatarUri && !avatarLoadError ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={{ width: 60, height: 60 }}
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <User size={30} color={COLORS.primary[600]} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
                {user.name}
              </Text>
              <Text style={{ fontSize: 13, color: COLORS.slate[500], marginTop: 2 }}>
                {user.email}
              </Text>
              <View
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: COLORS.primary[50],
                  paddingHorizontal: 10,
                  paddingVertical: 3,
                  borderRadius: 8,
                  marginTop: 6,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: COLORS.primary[700] }}>
                  {user.role === 'super_admin'
                    ? 'Super Admin'
                    : user.role === 'admin'
                      ? 'Quản trị viên'
                      : user.role === 'owner' || user.role === 'restaurant_owner'
                        ? 'Chủ nhà hàng'
                        : 'Khách hàng VIP'}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 20,
              padding: 20,
              alignItems: 'center',
              marginBottom: 20,
              borderWidth: 1,
              borderColor: COLORS.slate[200],
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: COLORS.slate[900], marginBottom: 4 }}>
              Bạn chưa đăng nhập
            </Text>
            <Text style={{ fontSize: 13, color: COLORS.slate[500], textAlign: 'center', marginBottom: 16 }}>
              Đăng nhập ngay để quản lý đơn đặt bàn và lưu nhà hàng yêu thích
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/(auth)/login')}
              style={{
                backgroundColor: COLORS.slate[900],
                paddingHorizontal: 24,
                paddingVertical: 12,
                borderRadius: 12,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <LogIn size={16} color="#ffffff" style={{ marginRight: 8 }} />
              <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 14 }}>
                Đăng Nhập Ngay
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Menu Settings Section */}
        <View style={{ backgroundColor: '#ffffff', borderRadius: 20, padding: 8, marginBottom: 20, borderWidth: 1, borderColor: COLORS.slate[200] }}>
          <TouchableOpacity
            onPress={() => router.push('/profile/edit')}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.slate[100], alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <User size={18} color={COLORS.slate[700]} />
            </View>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: COLORS.slate[800] }}>
              Cập nhật thông tin cá nhân
            </Text>
            <ChevronRight size={18} color={COLORS.slate[400]} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/profile/taste-dna' as any)}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.primary[50], alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Dna size={18} color={COLORS.primary[600]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: COLORS.slate[800] }}>
                Bản đồ Khẩu vị Taste DNA 6-D
              </Text>
              <Text style={{ fontSize: 11, color: COLORS.primary[600], fontWeight: '500' }}>
                Biểu đồ Radar & tinh chỉnh khẩu vị AI
              </Text>
            </View>
            <ChevronRight size={18} color={COLORS.slate[400]} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/favorites')}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: '#fef2f2', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Heart size={18} color="#ef4444" />
            </View>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: COLORS.slate[800] }}>
              Danh sách Quán Yêu thích
            </Text>
            <ChevronRight size={18} color={COLORS.slate[400]} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/ai-nutri')}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.primary[50], alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Camera size={18} color={COLORS.primary[600]} />
            </View>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: COLORS.slate[800] }}>
              AI Nutri Food Camera (Quét Calo)
            </Text>
            <ChevronRight size={18} color={COLORS.slate[400]} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/profile/two-factor')}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.primary[50], alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <ShieldCheck size={18} color={COLORS.primary[600]} />
            </View>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: COLORS.slate[800] }}>
              Bảo mật 2FA (Google Authenticator)
            </Text>
            <ChevronRight size={18} color={COLORS.slate[400]} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/ai-assistant')}
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}
          >
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: COLORS.slate[100], alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
              <Headphones size={18} color={COLORS.slate[700]} />
            </View>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: COLORS.slate[800] }}>
              Trợ lý AI & Liên hệ CSKH
            </Text>
            <ChevronRight size={18} color={COLORS.slate[400]} />
          </TouchableOpacity>
        </View>

        {/* Logout Button */}
        {user && (
          <TouchableOpacity
            onPress={handleLogout}
            style={{
              backgroundColor: '#fef2f2',
              borderRadius: 16,
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: '#fecaca',
            }}
          >
            <LogOut size={18} color="#dc2626" style={{ marginRight: 8 }} />
            <Text style={{ color: '#dc2626', fontWeight: 'bold', fontSize: 15 }}>
              Đăng Xuất Khỏi Tài Khoản
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}
