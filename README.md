# GastroWise Mobile (`KLTN-123-GastroWise-Mobile`)

Expo Router / React Native mobile application connecting to the GastroWise microservices backend through the Nginx API Gateway (`/api/v1`).

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env` or real host IPs):

| Target Environment | `EXPO_PUBLIC_API_URL` | Notes |
|---|---|---|
| Physical iPhone (Expo Go) | `http://<MAC_LAN_IP>:8080/api/v1` | Must use MacBook Wi-Fi LAN IP (`ipconfig getifaddr en0`) |
| Android Emulator | `http://10.0.2.2:8080/api/v1` | Default Android fallback (routes to Nginx Gateway `:8080`, never `:3001`) |
| iOS Simulator / Expo Web | `http://127.0.0.1:8080/api/v1` | Default non-Android fallback |
| Free-tier Staging | `https://<STAGING_GATEWAY_HOST>/api/v1` | HTTPS Gateway tunnel / proxy |

### Updating `.env` & Reloading Expo Go (Required Procedure)

Expo inlines `EXPO_PUBLIC_*` variables at bundle transform time and caches them in Metro. Whenever you edit `.env` (for example, when switching Wi-Fi networks and updating `<MAC_LAN_IP>`), follow **all 6 steps**:

1. **Stop Metro** (`Ctrl+C` in the terminal running Expo, or terminate the stale Node/Metro process).
2. **Confirm the correct `.env` file** (`KLTN-123-GastroWise-Mobile/.env` has `EXPO_PUBLIC_API_URL=http://<MAC_LAN_IP>:8080/api/v1` with no trailing slash or internal port `:3001`).
3. **Restart using cache clear:**
   ```bash
   npx expo start --clear
   ```
4. **Reload Expo Go** on the device (scan the new QR code or shake device -> Reload).
5. **Check iOS Local Network permission:** On iPhone, ensure **Settings -> Privacy & Security -> Local Network -> Expo Go** is enabled.
6. **Verify Gateway accessibility from iPhone Safari:** Open `http://<MAC_LAN_IP>:8080/health` in iPhone Safari and confirm it returns `{"status":"UP","gateway":"nginx-api-gateway",...}`.

> **Important:** Restarting Metro with `--clear` fixes stale cached `EXPO_PUBLIC_API_URL` values, **but it cannot fix Wi-Fi Client Isolation (AP Isolation) or denied iOS Local Network permissions**. If iPhone Safari times out on `http://<MAC_LAN_IP>:8080/health`, switch both devices to a Personal Hotspot or home router without Client Isolation.

## Render Deployment (Preview) — Core and Planning on Separate Hosts

On Render, Core and Planning are two independent web services:

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://gastrowise-core.onrender.com/api/v1` |
| `EXPO_PUBLIC_PLANNING_API_URL` | `https://gastrowise-planning.onrender.com/api/v1` |

`src/lib/api/client.ts` sends `/itineraries` and `/itineraries/*` to Planning and every other endpoint to Core. Health checks are served outside the prefix (`/health`, `/health/ready`).

### Cold start handling

Free-tier Render services sleep when idle. The first request after a sleep has been measured at **~33 s (Core)** and **~28 s (Planning)**, which is longer than the normal 15 s request timeout. The app handles this as follows:

- **Warm-up at launch** (`src/lib/api/warmup.ts`): pings Core `/health` and Planning `/health` in parallel. Each service gets a 60 s budget and at most 3 attempts. The warm-up runs once per app session and does not block the UI.
- **Status banner** (`src/components/BackendStatusBanner.tsx`): shows "Đang kết nối máy chủ GastroWise...", then "Máy chủ đang khởi động..." after 4 s, and offers "Thử lại" if Core cannot be reached.
- **Itinerary screens** call `ensureServiceReady('planning')` before loading or generating. The call is bounded and reuses the launch warm-up. A service seen healthy within 10 minutes, through a health check or any API response, is not checked again.
- **Single retry**: only `GET`/`HEAD` requests are retried, and only once (after a 0.8 s pause), and only when no HTTP response arrived (timeout or network error). Responses with 401/403/404/4xx/5xx are never retried. `POST`/`PUT`/`PATCH`/`DELETE` requests are never retried automatically; this covers generate itinerary, AI chat, image search, reviews and favorites.

## Publishing the Preview Update (EAS Update)

The project is on **SDK 58**. For SDK 55 and later, `eas update` requires `--environment`. With that flag, **local `.env` files are ignored**: eas-cli sets `EXPO_NO_DOTENV=1`, and only the variables stored in the EAS environment are inlined. If those variables are missing, the bundle silently falls back to the simulator defaults `127.0.0.1` / `10.0.2.2`. `metro.config.js` (with `scripts/public-api-env.js`) blocks this: any EAS-managed bundle (`EXPO_NO_DOTENV=1` or `EAS_BUILD=true`) fails unless both URLs are `https://` and do not point at localhost or a LAN address. The guard lives in the Metro config, not `app.config.js`, because eas-cli also evaluates the app config for `eas env:list` / `eas env:create` before the variables exist. Local development and the CI bundle export are not affected.

One-time setup (requires access to the Expo project; these values are public URLs, not secrets):

```bash
eas env:create --environment preview --name EXPO_PUBLIC_API_URL \
  --value https://gastrowise-core.onrender.com/api/v1 --visibility plaintext
eas env:create --environment preview --name EXPO_PUBLIC_PLANNING_API_URL \
  --value https://gastrowise-planning.onrender.com/api/v1 --visibility plaintext
npm run env:check:preview   # eas env:list --environment preview
```

Publish and verify:

```bash
npm run update:preview      # eas update --branch preview --environment preview
```

- `eas.json` maps the `preview` build profile to channel `preview` and EAS environment `preview`. Internal preview builds therefore receive updates published to branch `preview`.
- `runtimeVersion` uses the `appVersion` policy, so it currently resolves to `1.0.0`. **Do not change it** without rebuilding: an update only reaches binaries with the same runtime version.
- After publishing, open the update group from the Expo dashboard (or with `eas update:view <group-id>`) and check the platform, runtime version and branch. Opening the preview inside a development or preview build is the documented path. Loading an `exp://u.expo.dev/...` link in Expo Go with runtime `1.0.0` has not been verified.

## Verification Commands

```bash
npm ci
npx --yes expo-doctor
npm run type-check
npm test
npx expo export --platform ios --output-dir .temp/ios-export && rm -rf .temp/ios-export
npx expo export --platform android --output-dir .temp/android-export && rm -rf .temp/android-export
```

## Manual Simulator / Device Walkthrough

Automated CI covers TypeScript compilation, API/storage contract tests, Metro native iOS/Android bundle exports, and Gateway HTTP E2E integration (`scripts/e2e.sh`). Interactive UI flows require an iOS Simulator, Android Emulator, or physical device session following the step-by-step smoke checklist:

- [Mobile Manual Simulator & Device Smoke Checklist](./docs/MOBILE_MANUAL_SMOKE_CHECKLIST.md) (Login/Logout, Discovery, Restaurant Details, AI Chat, Itinerary Generation, Itinerary Route Display)

## Rollback Instructions

- **Git revert:** `git revert <commit_sha>` and push to trigger CI/Expo update.
- **EAS / Expo Web static rollback:** Redeploy previous git commit SHA or promote the previous EAS Update channel revision.
