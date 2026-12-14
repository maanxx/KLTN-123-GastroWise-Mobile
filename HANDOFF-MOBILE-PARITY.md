# Handoff — Mobile User App Parity với User Web (P0–P2)

- **Repository:** `maanxx/KLTN-123-GastroWise-Mobile`
- **Branch:** `feat/mobile-p0-explore-nutrition` (PR #10, từ `origin/main` `fac4aa03`)
- **Đối chiếu User Web:** `origin/main` `154def7`
- **Đối chiếu Backend Core & Planning:** `origin/main` `9b494df`

## 1. Nghiệp vụ đã hoàn thiện

### P0
- **Khám phá nhà hàng (`src/app/(tabs)/explore.tsx`, `src/lib/restaurant/explore.ts`, `src/lib/location/userLocation.ts`):**
  - Phân trang & infinite scroll (`FlatList`, `limit=16`, deduplicate theo ID, pull-to-refresh, empty/error/retry, guard chống race condition).
  - Đồng bộ bộ lọc Web: danh mục chính/phụ (`tags`), mức đánh giá (`rating`), đang mở cửa (`openNow`), sắp xếp (`diemTrungBinh`, `diemGiaCa`, `diemViTri`); bỏ pill `Giá tốt` không có logic.
  - Tiếp nhận `search`, `category`, `filter=nearby` từ Home và AI Assistant.
  - Xin quyền vị trí qua `expo-location` cho chế độ `Gần bạn (3km)` (`/restaurants/nearby`); từ chối quyền sẽ hiện fallback rõ ràng, không dùng tọa độ cố định.
- **AI Nutrition (`src/app/ai-nutri.tsx`, `src/lib/nutrition/*`, `src/lib/media/imagePicker.ts`):**
  - **Nhận diện ảnh món ăn:** chụp camera / chọn thư viện (`expo-image-picker`), kiểm tra MIME (`jpeg/png/webp`) và dung lượng `<= 8MB`, preview, upload multipart `file` tới `POST /restaurants/search-by-image`, xử lý trạng thái `analyzing`, `recognized`, `unrecognized`, `error` và retry.
  - **Tra cứu dinh dưỡng:** tích hợp `GET /nutrition/dishes`, `GET /nutrition/dishes/:dishKey`, `GET /nutrition/ingredients/:ingredientId`, `POST /nutrition/dishes/:dishKey/portion` qua client riêng (không gắn 401 logout interceptor), xử lý 429 countdown, 503 trung thực, opt-in giá trị tham chiếu FNDDS, xóa bỏ hoàn toàn `SAMPLE_DISHES`/ảnh Unsplash/chỉ số hardcode.

### P1
- **Taste DNA (`src/app/profile/taste-dna.tsx`, `src/lib/tasteDna/tasteDnaForm.ts`):** Quiz 3 câu bắt buộc (`POST /taste-dna/quiz`), xác nhận ghi đè khi có chỉnh sửa chưa lưu, danh sách món/ẩm thực, chế độ ăn, nguyên liệu cần tránh (có thêm mục tùy chỉnh), ngân sách, đồng bộ state từ Backend.
- **Favorites (`src/app/favorites.tsx`, `src/lib/restaurant/favorites.ts`):** Tìm kiếm, 5 danh mục tương đương Web, `useFocusEffect` đồng bộ lại khi quay từ chi tiết quán, chỉ xóa UI khi `POST /favorites/toggle` trả `isFavorite === false`.
- **Avatar Upload (`src/app/profile/edit.tsx`, `src/app/(tabs)/profile.tsx`, `src/lib/media/avatarUpload.ts`):** Chọn ảnh từ thư viện, kiểm tra MIME/5MB, preview, upload `POST /auth/avatar` rồi lưu vào hồ sơ qua `PATCH /auth/profile`, đồng bộ Auth Store và `GET /auth/profile`.
- **AI Assistant & Planner (`src/app/ai-assistant.tsx`, `src/app/ai-planner.tsx`, `src/lib/itinerary/payload.ts`):** Bỏ tọa độ cố định ở chat & Planner; truyền `district`/`budget`/`filter=nearby` từ Action Card; bổ sung ẩm thực & chế độ ăn; chống gửi lặp POST.

### P2
- **Notifications (`src/app/notifications.tsx`):** Loại bỏ `INITIAL_NOTIFICATIONS` giả, hiển thị empty state trung thực.
- **Reservations (`src/app/restaurant/booking/[id].tsx`):** Giữ trạng thái đặt bàn trực tuyến chưa hỗ trợ và cho phép gọi điện trực tiếp khi nhà hàng có số hợp lệ.

## 2. API đã tích hợp và chưa được Backend hỗ trợ
- **Đã tích hợp:** `GET /restaurants`, `GET /restaurants/nearby`, `POST /restaurants/search-by-image`, `GET /nutrition/dishes`, `GET /nutrition/dishes/:dishKey`, `GET /nutrition/ingredients/:ingredientId`, `POST /nutrition/dishes/:dishKey/portion`, `GET /taste-dna/me`, `PATCH /taste-dna/me`, `POST /taste-dna/quiz`, `GET /favorites`, `POST /favorites/toggle`, `POST /auth/avatar`, `GET /auth/profile`, `PATCH /auth/profile`, `POST /restaurants/chat`, `POST /itineraries/generate`.
- **Chưa được Backend hỗ trợ:** `/notifications`, `/reservations`, và API lưu folder Favorites tùy chỉnh.

## 3. Các lỗi đã sửa trong vòng Final Review
1. **Avatar Upload persistence:** `POST /auth/avatar` chỉ lưu file và trả `{ picture }`, không tự cập nhật user document. Đã sửa luồng sang `POST /auth/avatar` → `PATCH /auth/profile` với `{ picture }` → chỉ cập nhật Auth Store và báo thành công khi `PATCH` thành công; nếu `PATCH` thất bại sẽ giữ nguyên avatar cũ trong Auth Store.
2. **AI Planner hardcoded coordinates & `startLocation`:** Đã loại bỏ hoàn toàn tọa độ mặc định `10.8354, 106.666` trong `buildMobileItineraryPayload()`; tích hợp `requestCurrentUserLocation()` lấy tọa độ GPS thực của thiết bị (bắt buộc bởi `GenerateItineraryDto` ở Planning Service), truyền `startLocation` làm ngữ cảnh khu vực trong `prompt`, và thông báo rõ nếu thiếu quyền vị trí thay vì tự bịa tọa độ.

## 4. Cách kiểm thử local
```bash
npm run type-check
npm test
npx expo export --platform ios
npx expo export --platform android
```
- Để chạy trên máy thật / simulator với Gateway local: cấu hình `EXPO_PUBLIC_API_URL` và `EXPO_PUBLIC_PLANNING_API_URL`, sau đó chạy `npx expo start`.

## 5. Lưu ý khi phát hành EAS Preview
- PR này bổ sung 2 native module (`expo-location`, `expo-image-picker`) và cấu hình plugin trong `app.json`.
- Nếu bản EAS Preview binary hiện tại được build trước khi có 2 module trên, cần build lại native binary (`eas build --profile preview`) trước khi chạy `npm run update:preview` (`eas update --branch preview --environment preview`).

## 6. Giới hạn còn tồn tại
- Planning Service (`GenerateItineraryDto`) yêu cầu `lat`/`lng` thực và chưa có geocoding từ địa chỉ văn bản, nên người dùng cần cấp quyền GPS khi tạo lộ trình AI; `startLocation` chỉ đóng vai trò ngữ cảnh trong `prompt`.
- `expo export --platform web` chưa chạy được do repository không cài `react-dom` / `react-native-web` (app nhắm tới iOS/Android).
- Thông báo thời gian thực và đặt bàn trực tuyến phụ thuộc vào việc Backend bổ sung `/notifications` và `/reservations`.
