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
