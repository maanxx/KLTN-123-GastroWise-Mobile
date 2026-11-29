# M6.2.2 GastroWise Remote CI Verification Report (Updated for PR #1 Merge Readiness)

## 1. Executive Summary
- **Repository:** `maanxx/KLTN-123-GastroWise-Mobile`
- **Branch:** `feature/m6-2-1-ci-integration-automation`
- **Target Branch:** `main`
- **Pull Request:** [#1 — ci: add automated end-to-end integration testing](https://github.com/maanxx/KLTN-123-GastroWise-Mobile/pull/1)
- **Backend Baseline:** `maanxx/KLTN-123-GastroWise-BE` `main` (upgraded from legacy `fix/m2.3-backend-integration-security`)
- **Historical Initial Run (M6.2.2 baseline):** [Run #45443536606](https://github.com/maanxx/KLTN-123-GastroWise-Mobile/actions/runs/45443536606) (`64a8269`)

---

## 2. Updated Remote Workflow Architecture (PR #1 Merge Readiness)

| Workflow | Scope | Notes |
|---|---|---|
| `.github/workflows/e2e-integration.yml` | Live Docker Compose E2E against Backend `main` | Ephemeral `.env.docker.ci` (no Atlas), builds `core-service` + `planning-service`, seeds `gastro_core_test`, runs `scripts/e2e.sh` via Nginx Gateway `:8080`, cleans up with `docker compose down -v` |
| `.github/workflows/mobile-ci.yml` | TypeScript, Unit Contracts & Metro Exports | `npm ci`, `npm run type-check`, `npm test` (`7/7`), `expo export --platform ios` (`3121` modules), `expo export --platform android` (`3212` modules), advisory `expo-doctor` |

---

## 3. End-to-End Endpoint Matrix (`scripts/e2e.sh`)

All tests execute strictly through **Nginx API Gateway (`http://localhost:8080/api/v1`)** with both status-code and JSON payload assertions:

| Test ID | Method & Route | Upstream Service | Expected Status | Payload Assertions |
|---|---|---|:---:|---|
| **AUTH-01** | `POST /auth/register` | `core-service:3001` | `201` | `accessToken` string + `user.email` |
| **AUTH-02** | `POST /auth/login` | `core-service:3001` | `200` | `accessToken` string + `user.email` |
| **AUTH-03** | `GET /auth/profile` (valid JWT) | `core-service:3001` | `200` | `email` matches user + string `id` |
| **AUTH-04** | `GET /auth/profile` (invalid JWT) | `core-service:3001` | `401` | Fail-closed authentication denial |
| **REST-01** | `GET /restaurants?page=1&limit=10` | `core-service:3001` | `200` | Non-empty `data` array |
| **REST-02** | `GET /restaurants/:id` & `/restaurants/:id/dishes` | `core-service:3001` | `200` | Restaurant name + `data` dishes array |
| **REST-03** | `GET /restaurants/weather-recommend` | `core-service:3001` | `200` | `weather` object present |
| **PLAN-01** | `POST /itineraries/generate` | `planning-service:3003` | `201` | Itinerary `_id`/`id` + `stops` array |
| **PLAN-02** | `GET /itineraries/:id` | `planning-service:3003` | `200` | Matching itinerary `_id`/`id` |
| **PLAN-03** | `PATCH /itineraries/:id` (`status: confirmed`) | `planning-service:3003` | `200` | Persisted `status === "confirmed"` |
| **AUTH-05** | `POST /auth/logout` | `core-service:3001` | `200` | Server-side refresh token revocation |

---

## 4. Security & Isolation Verification
- **Secret Zero-Leakage:** No `.env` files, Atlas credentials, or real user data are committed.
- **Test Database Isolation:** Ephemeral MongoDB 7.0 container (`gastro_core_test`, `gastro_planning_test`) torn down with `docker compose --env-file .env.docker.ci down -v` and `.env.docker.ci` deleted in `if: always()`.
- **Port Compliance:** `scripts/e2e.sh` actively rejects direct internal ports (`3001`, `3003`, `5000`, `27017`) and routes 100% of traffic through Nginx Gateway (`:8080/api/v1`).
- **Physical Device Limitation:** Interactive Expo Go / physical-device UI testing is not executed inside Linux GitHub Actions runners and requires a manual device/simulator check.
