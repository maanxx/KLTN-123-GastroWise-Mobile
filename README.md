# GastroWise Mobile (`KLTN-123-GastroWise-Mobile`)

Expo Router / React Native mobile application connecting to the GastroWise microservices backend through the Nginx API Gateway (`/api/v1`).

## Environment Variables

Copy `.env.example` to `.env` (never commit `.env` or real host IPs):

| Target Environment | `EXPO_PUBLIC_API_URL` | Notes |
|---|---|---|
| iOS Simulator / Expo Web | `http://127.0.0.1:8080/api/v1` | Default non-Android fallback |
| Android Emulator | `http://10.0.2.2:8080/api/v1` | Default Android fallback (`usesCleartextTraffic: true`) |
| Physical Device (Expo Go) | `http://<HOST_LAN_IP>:8080/api/v1` | Ensure local firewall permits TCP `8080` |
| Free-tier Staging | `https://<STAGING_GATEWAY_HOST>/api/v1` | HTTPS Gateway tunnel / proxy |

## Verification Commands

```bash
npm ci
npx --yes expo-doctor
npm run type-check
npm test
npx expo export --platform web
```

## Rollback Instructions

- **Git revert:** `git revert <commit_sha>` and push to trigger CI/Expo update.
- **EAS / Expo Web static rollback:** Redeploy previous git commit SHA or promote the previous EAS Update channel revision.
