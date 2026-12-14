import React from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Bell, Compass, Sparkles } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants';

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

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
          borderBottomWidth: 1,
          borderBottomColor: COLORS.slate[200],
        }}
      >
        <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}>
          <ArrowLeft size={22} color={COLORS.slate[800]} />
        </TouchableOpacity>
        <Text style={{ fontSize: 18, fontWeight: 'bold', color: COLORS.slate[900] }}>
          Thông Báo
        </Text>
      </View>

      {/* Honest Empty State (no backend /notifications API yet) */}
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          padding: 24,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: 36,
            backgroundColor: COLORS.slate[100],
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
        >
          <Bell size={34} color={COLORS.slate[400]} />
        </View>
        <Text
          style={{
            fontSize: 17,
            fontWeight: 'bold',
            color: COLORS.slate[900],
            textAlign: 'center',
          }}
        >
          Chưa có thông báo nào
        </Text>
        <Text
          style={{
            marginTop: 8,
            fontSize: 13,
            color: COLORS.slate[500],
            textAlign: 'center',
            lineHeight: 20,
            maxWidth: 300,
          }}
        >
          Tính năng đồng bộ thông báo thời gian thực đang được hoàn thiện trên máy chủ. Bạn vẫn có thể khám phá nhà hàng và tạo lộ trình AI bình thường.
        </Text>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/explore')}
            style={{
              backgroundColor: COLORS.primary[600],
              paddingHorizontal: 16,
              paddingVertical: 11,
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Compass size={16} color="#ffffff" style={{ marginRight: 6 }} />
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
              Khám phá quán
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/ai-planner')}
            style={{
              backgroundColor: COLORS.slate[900],
              paddingHorizontal: 16,
              paddingVertical: 11,
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Sparkles size={16} color="#ffffff" style={{ marginRight: 6 }} />
            <Text style={{ color: '#ffffff', fontWeight: 'bold', fontSize: 13 }}>
              Lên lộ trình AI
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
