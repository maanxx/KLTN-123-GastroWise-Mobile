# GastroWise Mobile — Manual Simulator & Physical Device Smoke Walkthrough Checklist

**Repository:** `maanxx/KLTN-123-GastroWise-Mobile`
**Branch / PR:** `feat/mobile-p0-explore-nutrition` (PR #10)
**Manual Execution Status:** **BLOCKED / NOT EXECUTED** (Interactive iOS Simulator, Android Emulator, and physical device UI sessions have not been run in this environment.)

---

## 1. Automated Verification vs. Interactive Manual Verification

Do **not** treat automated checks as proof of interactive mobile UI behavior. Both layers are tracked separately:

| Verification Layer | Scope Covered | Execution Evidence Status |
|---|---|---|
| **Static TypeScript Check (`npm run type-check`)** | `tsc --noEmit` across Expo Router screens, stores, and API helpers | **Automated — Executed on PR #10 (0 errors)** |
| **Contract Unit Tests (`npm test`)** | Gateway URL resolution, SecureStore/Web storage, register/logout payloads, 401 expiry cleanup, `GenerateItineraryDto` (no hardcoded coords), Explore pagination/filters, AI Image Search & Nutrition contracts, Taste DNA Quiz/PATCH, Favorites toggle, Avatar upload+PATCH persistence, and source scans | **Automated — Executed on PR #10 (97/97 tests pass)** |
| **Metro Bundle Export (`npx expo export --platform ios` & `--platform android`)** | Native iOS & Android JavaScript/Hermes bundle compilation cleanly without missing module errors | **Automated — Executed on PR #10 (iOS & Android pass)** |
| **Gateway API E2E (`scripts/e2e.sh` / CI)** | Headless HTTP contract & auth/restaurant/itinerary/review roundtrips against `maanxx/KLTN-123-GastroWise-BE` via Nginx `:8080/api/v1` | **Automated API E2E — Executed on PR #10 CI** |
| **Interactive Mobile UI Walkthrough (This Checklist)** | Visual layout, keyboard handling, touch navigation, camera/gallery permissions, GPS permission prompts, persistent session reload, external map intents, live AI chat, nutrition lookup, and itinerary route rendering on real Simulator / Emulator / Device | **Manual — BLOCKED (No interactive simulator/device session in this environment)** |

---

## 2. Pre-Flight Environment Setup (Local Isolated Stack)

1. Start the local GastroWise backend + AI + Nginx Gateway stack (`KLTN-123-GastroWise-BE`):
   - Gateway health must respond `UP` at `http://localhost:8080/health` (never connect Mobile directly to internal service ports `3001`, `3003`, `8000`, or MongoDB `27017`/`mongodb+srv://`).
2. Configure `KLTN-123-GastroWise-Mobile/.env` from `.env.example`:
   - **iOS Simulator:** `EXPO_PUBLIC_API_URL=http://127.0.0.1:8080/api/v1` (default when unset on iOS)
   - **Android Emulator:** `EXPO_PUBLIC_API_URL=http://10.0.2.2:8080/api/v1` (default when unset on Android)
   - **Physical Phone (Expo Go / Dev Client on same Wi-Fi LAN):** `EXPO_PUBLIC_API_URL=http://<HOST_LAN_IPV4>:8080/api/v1`
3. Install dependencies and launch Metro cleanly:
   ```bash
   npm ci --no-audit --no-fund
   npx expo start -c
   ```
4. Open the app on iOS Simulator (`i`), Android Emulator (`a`), or Expo Go / Dev Client on a physical device.

---

## 3. Core User Journey Smoke Checklist

Record **PASS / FAIL / BLOCKED** plus screenshot/log notes for each step during manual execution.

### Journey A — Authentication: Login, Session Persistence & Logout
- [ ] **A1. Login screen validation (`/(auth)/login`):**
  - Enter invalid credentials and tap **Đăng nhập** -> verify readable alert (`Đăng nhập thất bại`) without crashing or hanging spinner.
  - Enter valid demo user credentials and tap **Đăng nhập** -> verify `POST /api/v1/auth/login` succeeds, alert shows `Đăng nhập thành công!`, and tapping `OK` navigates to `/(tabs)`.
- [ ] **A2. Persistent session reload:**
  - Force-close/reload the app (`r` in Metro or reopen app) -> verify user remains signed in (`authStorage` loads token from `expo-secure-store`) and profile metadata displays in tab **Cá Nhân** (`/(tabs)/profile`).
- [ ] **A3. Fail-closed Logout (`/(tabs)/profile`):**
  - Open **Cá Nhân** tab -> scroll to **Đăng Xuất Khỏi Tài Khoản** -> confirm **Đăng xuất**.
  - Verify `POST /api/v1/auth/logout` runs (or fails closed locally if offline), local token/user storage clears, and router replaces back to `/(auth)/login`.
  - Verify revisiting a protected action (e.g., itinerary generation or profile edit) does not reuse stale credentials.

### Journey B — Restaurant Discovery (`/(tabs)/index` & `/(tabs)/explore`)
- [ ] **B1. Home feed (`Trang Chủ`):**
  - Launch `/(tabs)` -> verify featured restaurants load from `GET /api/v1/restaurants` with non-zero prices/addresses/ratings rendered (no blank cards or broken placeholders).
- [ ] **B2. Search & Category Filtering (`Khám Phá`):**
  - Navigate to **Khám Phá** (`/(tabs)/explore`) -> type a query into `Tìm theo tên nhà hàng, loại hình...` (e.g. `Phở`, `Lẩu`, `Quận 1`) and submit.
  - Tap category chips / filters -> verify filtered results update smoothly, cards display rating (`rating` / `diemTrungBinh`), price range, and address, and tapping any card opens `/restaurant/[id]`.

### Journey C — Restaurant Details & Rating Integrity (`/restaurant/[id]`)
- [ ] **C1. Detail view hydration:**
  - From Home or Explore, tap a restaurant card -> verify `/restaurant/[id]` renders title, address, opening hours, price range, average rating (`diemTrungBinh` / `rating`), menu/dishes, and **Đánh Giá Gần Đây**.
- [ ] **C2. Maps & External Actions:**
  - Tap map/address action (`handleOpenMaps`) -> verify native Maps / Google Maps opens to the restaurant coordinates/address (or gracefully handles unsupported simulator map apps).
- [ ] **C3. Review submission & baseline integrity check (optional interactive check):**
  - Tap review button (`/restaurant/review/[id]`), submit a review while logged in, return to `/restaurant/[id]` and confirm review count/rating updates.

### Journey D — AI Recommendation & Copilot Chat (`/ai-assistant`)
- [ ] **D1. Open Copilot chat:**
  - Navigate to **Cá Nhân** (`/(tabs)/profile`) -> tap **Trợ lý AI & Liên hệ CSKH** (or Home AI shortcut) -> opens `/ai-assistant`.
- [ ] **D2. Send recommendation prompt:**
  - Type `"Gợi ý quán phở ngon gần Quận 1 giá hợp lý"` into `Hỏi AI về món ăn, dinh dưỡng, food tour...` and tap Send -> verify `POST /api/v1/restaurants/chat` succeeds via Gateway `:8080`.
  - Verify Vietnamese AI reply renders cleanly without raw JSON or `[object Object]`.
- [ ] **D3. Interactive result cards & quick handoff:**
  - Tap any recommended restaurant card inside the AI reply -> verify navigation to `/restaurant/[id]`.
  - Tap suggested AI action card (e.g., planner or explore) -> verify navigation works cleanly and back button returns to `/ai-assistant`.
- [ ] **D4. Graceful degraded state (if AI key/service disabled):**
  - Verify error bubble shows readable warning (`⚠️ ...`) rather than crashing the screen.

### Journey E — AI Itinerary Generation (`/ai-planner`)
- [ ] **E1. Open planner form:**
  - Open **Lộ Trình AI** tab (`/(tabs)/itineraries`) -> tap create button -> opens `/ai-planner`.
- [ ] **E2. Configure constraints & generate:**
  - Tap **Lấy vị trí hiện tại** (`requestCurrentUserLocation()`) -> verify `Đã xác định vị trí hiện tại` (or deny permission and verify clear retry message without sending POST).
  - Select stop count (`selectedStops`), routing mode (`motorbike` / `walking` / `car`), budget preset (`150.000đ`..`1.000.000đ`), time window (`HH:MM`), and optionally leave **Yêu cầu thêm (không bắt buộc)** empty or enter custom text -> submit generation (`POST /api/v1/itineraries/generate`).
  - Verify loading state resolves to alert `Thành Công!` -> tap **Xem Lộ Trình** -> routes cleanly to `/itinerary/[id]`.

### Journey F — Itinerary Detail & Route Display (`/itinerary/[id]`)
- [ ] **F1. Overview banner & route metrics:**
  - On `/itinerary/[id]`, verify prompt summary, stop count (`Chặng dừng`), transport mode + `total_distance_km` + `total_duration_mins`, CO2 savings badge, and budget summary (`Ngân sách` vs `Dự kiến chi` / `Còn lại`).
- [ ] **F2. Ordered timeline stops & route leg info:**
  - Scroll timeline stops -> verify numbered badges (`1..N`), restaurant names/addresses, arrival/departure windows (`HH:MM - HH:MM`), meal-type badges, estimated cost, and inter-stop leg badges (`distance_to_next_km`, `transit_time_mins`).
- [ ] **F3. Route interaction controls:**
  - Tap **Chỉ Đường** on a stop -> verifies map navigation intent launches with stop destination.
  - Tap **Xem Quán** -> navigates to `/restaurant/[id]`.
  - Test stop reorder (**Move Up** / **Move Down**) or remove stop (**Trash**) -> verifies route recalculates without losing remaining stops or leaving a stuck spinner.
  - Revisit **Lộ Trình AI** (`/(tabs)/itineraries`) -> confirm generated itinerary persists in the saved list.

---

## 4. Tester Sign-Off Log (Leave Blank Until Executed)

| Item | Value |
|---|---|
| **Execution Status** | **PENDING — NOT YET EXECUTED** |
| **Tester Name** | _TBD_ |
| **Device / Simulator / OS** | _e.g., iPhone 16 Simulator (iOS 18.x) / Pixel 8 Emulator (Android 15) / Physical Device_ |
| **Git Commit SHA (`main` / PR)** | _TBD_ |
| **Backend & AI Commit SHAs** | _TBD_ |
| **Gateway Base URL (`EXPO_PUBLIC_API_URL`)** | _TBD_ |
| **Journeys Passed (A–F)** | _0 / 6 executed_ |
| **Screenshots / Issue Links** | _TBD_ |
