# HANDOFF — MOBILE CORE BUSINESS COMPLETION (FINAL)

- **Repository:** `maanxx/KLTN-123-GastroWise-Mobile`
- **Branch:** `feat/mobile-p0-explore-nutrition`
- **PR:** https://github.com/maanxx/KLTN-123-GastroWise-Mobile/pull/10
- **Đối chiếu User Web:** `origin/main` `154def7`
- **Đối chiếu Backend Core & Planning:** `origin/main` `9b494df`

## 1. Những nghiệp vụ đã kiểm tra
- **A. Home & Khám phá nhà hàng:** `src/app/(tabs)/index.tsx`, `src/app/(tabs)/explore.tsx`
- **B. Restaurant Detail & Reviews:** `src/app/restaurant/[id].tsx`, `src/app/restaurant/review/[id].tsx`
- **C. Favorites:** `src/app/favorites.tsx`
- **D. Taste DNA:** `src/app/profile/taste-dna.tsx`
- **E. AI Assistant:** `src/app/ai-assistant.tsx`
- **F. AI Planner & Quản lý lộ trình:** `src/app/ai-planner.tsx`, `src/app/(tabs)/itineraries.tsx`, `src/app/itinerary/[id].tsx`
- **G. AI Nutrition:** `src/app/ai-nutri.tsx` (kèm probe trực tiếp Render Core `/api/v1/nutrition/dishes`)
- **H. Tài khoản & Hồ sơ:** `src/app/(auth)/login.tsx`, `register.tsx`, `forgot-password.tsx`, `src/app/(tabs)/profile.tsx`, `src/app/profile/edit.tsx`
- **Ngoài phạm vi (giữ trạng thái trung thực):** `notifications.tsx` (empty state, chưa có API `/notifications`), `restaurant/booking/[id].tsx` (đặt bàn trực tuyến chưa hỗ trợ, cho phép gọi `tel:` nếu có số hợp lệ), `2FA`.

## 2. Những nghiệp vụ đã sửa trong vòng hoàn thiện cuối & Final Cleanup
1. **Home (`src/app/(tabs)/index.tsx`, `src/lib/location/userLocation.ts`):**
   - Loại bỏ tọa độ GPS cố định `10.7769, 106.7009` khi gọi `/restaurants/recommended`.
   - Tách `getOptionalUserLocationIfPermitted()`: Home chỉ đọc tọa độ nếu người dùng **đã** cấp quyền trước đó, không tự bật hộp thoại xin quyền khi mở app hoặc pull-to-refresh; danh sách nhà hàng nổi bật tải ngay song song không chờ GPS. Nếu chưa có quyền vẫn gọi `/restaurants/recommended?limit=8` để Backend gợi ý theo `userId` và Taste DNA.
   - Loại bỏ banner thời tiết mặc định `"Gợi Ý Theo Thời Tiết Nắng Nóng (32°C)"` và thành phố mặc định `"Hồ Chí Minh"`; chỉ hiển thị banner thời tiết khi API trả dữ liệu hợp lệ; lỗi API thời tiết không làm hỏng Home.
   - Bổ sung error/retry và empty state cho danh sách nhà hàng nổi bật.
2. **Restaurant Detail & Reviews (`src/app/restaurant/[id].tsx`, `src/app/restaurant/review/[id].tsx`):**
   - Đổi `useEffect` sang `useFocusEffect` ở `restaurant/[id].tsx` để tự động làm mới danh sách đánh giá khi quay lại từ màn hình viết đánh giá.
   - Loại bỏ hashtag mẫu `['#quanngon', '#phucvutot', '#gastrowise_ai']` và sentiment fallback tự suy luận ở `review/[id].tsx`.
   - Gỡ nút `"Đính kèm hình ảnh món ăn (Tùy chọn)"` chưa có API upload thực tế (cùng import `Camera` không dùng).
   - Sửa nhãn đánh giá đủ 5 mức: `1/5★` (`Rất không hài lòng`), `2/5★` (`Không hài lòng`), `3/5★` (`Bình thường`), `4/5★` (`Rất tốt`), `5/5★` (`Tuyệt vời`).
3. **Lộ trình AI (`src/app/(tabs)/itineraries.tsx`, `src/app/itinerary/[id].tsx`, `src/app/ai-planner.tsx`, `src/lib/itinerary/payload.ts`):**
   - **AI Planner UX:** Bỏ ô nhập địa chỉ thủ công và prompt mẫu `'Lẩu nướng & trà sữa ở Gò Vấp'`. Thay bằng khu vực **Điểm xuất phát của bạn** với nút `Lấy vị trí hiện tại` / `Cập nhật vị trí` (`requestCurrentUserLocation()` + reverse geocode khu vực tùy chọn); mục **Ngân sách dự kiến** chọn nhanh 4 mức VND; mục **Yêu cầu thêm (không bắt buộc)** cho phép để trống (tạo prompt trung lập `DEFAULT_NEUTRAL_ITINERARY_PROMPT` + ẩm thực/chế độ ăn ở tầng payload).
   - **Chi tiết lộ trình:** Loại bỏ chỉ số hardcode `Giảm ~1.5kg CO2`, `co2SavedKg || 1.5`, `total_duration_mins || 120` và `total_distance_km ?? 0` (`0 km` giả). Chỉ hiển thị khi Backend trả số liệu thực.
   - **Quản Lý Lộ Trình:** Đổi tiêu đề `Trạng Thái Lộ Trình` → `Quản Lý Lộ Trình`, loại bỏ nút `Hủy Chuyến Đi Này` (`PATCH status: 'cancelled'`) khỏi Mobile UI; giữ `Đánh Dấu Đã Hoàn Thành` và `Xóa Vĩnh Viễn Lộ Trình`. Dữ liệu lịch sử có `status: 'cancelled'` vẫn đọc/hiển thị an toàn.

## 3. Những nghiệp vụ đã hoàn thiện xuyên suốt PR #10
- Khám phá nhà hàng có phân trang (`limit=16`), deduplicate, bộ lọc đồng bộ Web, và `expo-location` cho tìm kiếm gần bạn.
- AI Nutrition: nhận diện ảnh thật (`POST /restaurants/search-by-image`) + tra cứu dinh dưỡng (`/nutrition/*`) tách client không bị 401 logout, xử lý 429 countdown & 503 trung thực.
- Taste DNA: Quiz 3 câu bắt buộc (`POST /taste-dna/quiz`), chỉnh 6 chiều, danh sách món/ẩm thực, chế độ ăn, nguyên liệu cần tránh, ngân sách.
- Favorites: tìm kiếm, 5 danh mục Web, `useFocusEffect`, chỉ xóa UI khi API xác nhận.
- Avatar Upload: `POST /auth/avatar` → `PATCH /auth/profile` → cập nhật Auth Store & đồng bộ `GET /auth/profile`.
- AI Assistant & Planner: không dùng tọa độ cố định; lấy GPS thực và truyền `startLocation` làm ngữ cảnh `prompt`.

## 4. Danh sách API đã xác minh
- Core: `/restaurants`, `/restaurants/nearby`, `/restaurants/recommended`, `/restaurants/weather-recommend`, `/restaurants/search-by-image`, `/restaurants/chat`, `/restaurants/:id`, `/restaurants/:id/dishes`, `/reviews/restaurant/:id`, `/reviews`, `/favorites`, `/favorites/toggle`, `/taste-dna/me`, `/taste-dna/quiz`, `/nutrition/dishes`, `/nutrition/dishes/:dishKey`, `/nutrition/ingredients/:ingredientId`, `/nutrition/dishes/:dishKey/portion`, `/auth/login`, `/auth/register`, `/auth/logout`, `/auth/profile`, `/auth/avatar`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/2fa/reset-password`.
- Planning: `/itineraries/generate`, `/itineraries`, `/itineraries/:id`, `/itineraries/:id/reorder`, `/itineraries/:id/stops`, `/itineraries/:id/stops/:stopId`, `/itineraries/:id/recalculate`, `/itineraries/:id/status`.
- Probe Render Core (`GET https://gastrowise-core.onrender.com/api/v1/nutrition/dishes`): trả **HTTP 200** với dữ liệu món (`pho_bo`, `banh_mi_thit`, ... ở trạng thái `reference_proxy` / `official: false` kèm `blockers` từ AI dataset).

## 5. Kiểm thử & CI
- `npm run type-check`: **PASS** (0 lỗi)
- `npm test`: **PASS** (`97/97` tests)
- `npx expo export --platform ios`: **PASS** (3170 modules)
- `npx expo export --platform android`: **PASS** (3165 modules)
- `docs/MOBILE_MANUAL_SMOKE_CHECKLIST.md`: đã cập nhật; phần kiểm thử UI thủ công trên simulator/thiết bị thật ghi trạng thái **BLOCKED** do môi trường hiện tại không chạy session simulator/thiết bị tương tác.

## 6. Blocker phụ thuộc môi trường / Backend & Các bước demo thiết bị thật
- **Blocker dữ liệu dinh dưỡng chính thức:** Render Core `/nutrition/dishes` trả HTTP 200 nhưng các món hiện ở `official: false` (`reference_proxy`) do dataset dinh dưỡng chưa hoàn tất cân đo công thức. Mobile hiển thị trung thực blockers và cho phép xem giá trị tham chiếu FNDDS khi người dùng chủ động yêu cầu.
- **Render Cold Start:** Lần request đầu tiên lên Render Free Tier có thể mất ~28–35 giây; app đã có cơ chế warm-up và timeout 35s cho Nutrition.
- **Demo trên thiết bị thật:**
  1. Do PR #10 thêm `expo-location` và `expo-image-picker`, cần build lại native binary Preview (`eas build --profile preview`) trước khi phát hành OTA (`npm run update:preview`).
  2. Trên thiết bị thật, cấp quyền Vị trí (cho Home, Explore Gần bạn, AI Planner) và quyền Camera/Thư viện ảnh (cho AI Nutri, Avatar Upload).
  3. Thực hiện smoke walkthrough theo `docs/MOBILE_MANUAL_SMOKE_CHECKLIST.md`.
