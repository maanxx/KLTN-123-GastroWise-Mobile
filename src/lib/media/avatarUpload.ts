/**
 * Validation & response parsing for Avatar Upload (`POST /auth/avatar`).
 * Matches BE `avatar-upload.util.ts` (max 5MB, JPEG/PNG/GIF/WEBP).
 * Pure TypeScript so `node --test` can run directly.
 */

export const MAX_AVATAR_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_AVATAR_MIME = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
] as const;

function inferAvatarMimeFromUri(uri?: string): string {
  if (!uri) return '';
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.webp')) return 'image/webp';
  return '';
}

export function validateAvatarAsset(asset: {
  mimeType?: string;
  type?: string;
  fileSize?: number;
  size?: number;
  uri?: string;
}): string | null {
  const mime = (asset.mimeType || asset.type || inferAvatarMimeFromUri(asset.uri)).toLowerCase();
  if (!(ALLOWED_AVATAR_MIME as readonly string[]).includes(mime)) {
    return 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPEG, PNG, GIF, WEBP).';
  }
  const size = asset.fileSize ?? asset.size;
  if (typeof size === 'number') {
    if (size <= 0) return 'Tệp ảnh rỗng, vui lòng chọn ảnh khác.';
    if (size > MAX_AVATAR_FILE_SIZE_BYTES) {
      return 'Ảnh đại diện vượt quá giới hạn 5MB.';
    }
  }
  return null;
}

export function parseAvatarUploadResponse(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const candidate = obj.picture ?? obj.avatar ?? (obj.data as Record<string, unknown> | undefined)?.picture;
  if (typeof candidate === 'string' && candidate.trim() !== '') {
    return candidate.trim();
  }
  return null;
}

/**
 * Chuẩn hóa URL ảnh đại diện từ Backend:
 * - Nếu là http(s) URL đầy đủ → giữ nguyên.
 * - Nếu là đường dẫn tương đối (/api/v1/media/avatars/...) → ghép với origin của API_BASE_URL.
 * - Không tự dựng URL nếu Backend không trả về.
 */
export function resolveAvatarUrl(rawUrl: string | null | undefined, apiBaseUrl: string): string | null {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') return null;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    const match = apiBaseUrl.match(/^(https?:\/\/[^/]+)/i);
    if (match) {
      return `${match[1]}${trimmed}`;
    }
  }
  return null;
}

/**
 * Luồng lưu ảnh đại diện chuẩn BE:
 * 1. POST /auth/avatar -> nhận { picture }
 * 2. PATCH /auth/profile với { picture }
 * Chỉ trả về URL cuối cùng khi cả 2 bước thành công.
 */
export async function uploadAndPersistAvatar(deps: {
  uploadAvatar: () => Promise<unknown>;
  saveProfilePicture: (picture: string) => Promise<unknown>;
}): Promise<string> {
  const uploadRes = await deps.uploadAvatar();
  const returnedUrl = parseAvatarUploadResponse(uploadRes);
  if (!returnedUrl) {
    throw new Error('Máy chủ không trả về đường dẫn ảnh đại diện hợp lệ.');
  }

  const profileRes = await deps.saveProfilePicture(returnedUrl);
  const persistedUrl = parseAvatarUploadResponse(profileRes) ?? returnedUrl;
  return persistedUrl;
}
