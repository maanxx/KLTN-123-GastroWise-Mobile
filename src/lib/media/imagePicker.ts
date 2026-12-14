import * as ImagePicker from 'expo-image-picker';

export interface PickedImageAsset {
  uri: string;
  mimeType: string;
  fileName: string;
  fileSize?: number;
}

export type ImagePickResult =
  | { status: 'picked'; asset: PickedImageAsset }
  | { status: 'cancelled' }
  | { status: 'denied'; message: string }
  | { status: 'error'; message: string };

function inferMimeTypeFromUri(uri: string): string {
  const lower = uri.split('?')[0].toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function inferFileName(uri: string, mimeType: string): string {
  const segment = uri.split('?')[0].split('/').pop();
  if (segment && segment.includes('.')) return segment;
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `photo-${Date.now()}.${ext}`;
}

function normalizePickerResult(result: ImagePicker.ImagePickerResult): ImagePickResult {
  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'cancelled' };
  }
  const first = result.assets[0];
  if (!first?.uri) {
    return { status: 'error', message: 'Không đọc được tệp ảnh đã chọn.' };
  }
  const mimeType = (first.mimeType || inferMimeTypeFromUri(first.uri)).toLowerCase();
  const fileName = first.fileName || inferFileName(first.uri, mimeType);
  return {
    status: 'picked',
    asset: {
      uri: first.uri,
      mimeType,
      fileName,
      fileSize: typeof first.fileSize === 'number' ? first.fileSize : undefined,
    },
  };
}

export async function pickImageFromLibrary(): Promise<ImagePickResult> {
  try {
    const existing = await ImagePicker.getMediaLibraryPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const req = await ImagePicker.requestMediaLibraryPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') {
      return {
        status: 'denied',
        message: 'Bạn chưa cấp quyền truy cập thư viện ảnh. Vui lòng bật quyền trong Cài đặt.',
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    return normalizePickerResult(result);
  } catch {
    return {
      status: 'error',
      message: 'Không thể mở thư viện ảnh lúc này. Vui lòng thử lại.',
    };
  }
}

export async function captureImageWithCamera(): Promise<ImagePickResult> {
  try {
    const existing = await ImagePicker.getCameraPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const req = await ImagePicker.requestCameraPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') {
      return {
        status: 'denied',
        message: 'Bạn chưa cấp quyền sử dụng camera. Vui lòng bật quyền camera trong Cài đặt.',
      };
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    return normalizePickerResult(result);
  } catch {
    return {
      status: 'error',
      message: 'Không thể mở camera lúc này. Vui lòng thử lại.',
    };
  }
}
