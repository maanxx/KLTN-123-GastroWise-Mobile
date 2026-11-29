# M6.2.1 CI Integration Automation Report (Updated for PR #1 Merge Readiness)

## 1. Executive Summary
- **Target Repository:** `maanxx/KLTN-123-GastroWise-Mobile`
- **Reference Backend Repository:** `maanxx/KLTN-123-GastroWise-BE` (branch: `main`, updated from legacy `fix/m2.3-backend-integration-security`)
- **Objective:** Automate End-to-End API integration testing via GitHub Actions CI to prevent contract regressions between Mobile App, Nginx API Gateway (`:8080`), Core Service (`:3001`), and Planning Service (`:3003`).
- **Status:** IMPLEMENTED & UPDATED FOR BACKEND `main` BASELINE

## 2. Implemented Components

### 2.1 E2E Test Runner (`scripts/e2e.sh`)
- Registers a fresh isolated test user via `POST /api/v1/auth/register` and verifies `POST /api/v1/auth/login` against Nginx API Gateway (`http://localhost:8080/api/v1`).
- Enforces Gateway-only routing (rejects direct internal service ports `3001`, `3003`, `5000`, `27017`).
- Validates HTTP status codes, JSON response contracts, and prints diagnostic error output on failures for:
  - `AUTH-01` `POST /auth/register` (`201 Created`, asserts `accessToken` + `user.email`)
  - `AUTH-02` `POST /auth/login` (`200 OK`, asserts `accessToken` + `user.email`)
  - `AUTH-03` `GET /auth/profile` (`200 OK`, asserts authenticated user email & id)
  - `AUTH-04` `GET /auth/profile` with invalid JWT (`401 Unauthorized` fail-closed)
  - `REST-01` `GET /restaurants?page=1&limit=10` (`200 OK`, asserts non-empty `data` array)
  - `REST-02` `GET /restaurants/:id` & `GET /restaurants/:id/dishes` (`200 OK`)
  - `REST-03` `GET /restaurants/weather-recommend` (`200 OK`, asserts `weather` object)
  - `PLAN-01` `POST /itineraries/generate` (`201 Created`, asserts `_id`/`id` & `stops` array)
  - `PLAN-02` `GET /itineraries/:id` (`200 OK`, asserts matching itinerary id)
  - `PLAN-03` `PATCH /itineraries/:id` `{ "status": "confirmed" }` (`200 OK`, asserts `status === "confirmed"`)
  - `AUTH-05` `POST /auth/logout` (`200 OK`)
- Exits with non-zero code on any status or schema mismatch.

### 2.2 GitHub Actions Workflows
- `.github/workflows/e2e-integration.yml`:
  - Triggers on `push`, `pull_request`, and `workflow_dispatch`.
  - Checks out `maanxx/KLTN-123-GastroWise-Mobile` and stable `maanxx/KLTN-123-GastroWise-BE` (`ref: main`).
  - Generates an ephemeral isolated `.env.docker.ci` (no Atlas, no real secrets), builds & starts `mongo-test`, `core-service`, `planning-service`, and `nginx-gateway`, seeds isolated CI restaurants in `gastro_core_test`, runs `./scripts/e2e.sh`, uploads Docker logs on failure, and always cleans up via `docker compose --env-file .env.docker.ci down -v && rm -f .env.docker.ci`.
- `.github/workflows/mobile-ci.yml`:
  - Runs `npm ci`, `npm run type-check`, `npm test`, Metro iOS & Android Hermes bundle exports (`expo export`), and publishes an advisory `expo-doctor` diagnostic summary.

## 3. Configuration & Isolation
- Isolated transient MongoDB 7.0 test container (`gastro_core_test`, `gastro_planning_test`) with automatic volume teardown (`down -v`).
- No `.env` files, Atlas URIs, or internal service secrets are committed or exposed to Mobile.
