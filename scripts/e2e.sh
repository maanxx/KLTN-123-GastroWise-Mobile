#!/usr/bin/env bash
set -euo pipefail

log() { echo "=== $*"; }

# Use provided EXPO_PUBLIC_API_URL or default to local Nginx API Gateway
: "${EXPO_PUBLIC_API_URL:=http://localhost:8080/api/v1}"
log "API Gateway base URL: $EXPO_PUBLIC_API_URL"

# Verify request stays on Nginx Gateway (never direct internal ports)
if [[ "$EXPO_PUBLIC_API_URL" =~ :(3001|3003|5000|27017)(/|$) ]]; then
  echo "FAIL: EXPO_PUBLIC_API_URL must point to Nginx Gateway (:8080), not internal service ports: $EXPO_PUBLIC_API_URL"
  exit 1
fi

HTTP_STATUS=""
HTTP_BODY=""

call_api() {
  local method=$1
  local endpoint=$2
  local auth_token=${3:-}
  local payload=${4:-}

  local tmp_body
  tmp_body=$(mktemp)

  local curl_args=(-sS -o "$tmp_body" -w "%{http_code}" -X "$method" -H "Content-Type: application/json")
  if [[ -n "$auth_token" ]]; then
    curl_args+=(-H "Authorization: Bearer $auth_token")
  fi
  if [[ -n "$payload" ]]; then
    curl_args+=(-d "$payload")
  fi

  HTTP_STATUS=$(curl "${curl_args[@]}" "$EXPO_PUBLIC_API_URL$endpoint")
  HTTP_BODY=$(cat "$tmp_body")
  rm -f "$tmp_body"
}

assert_status() {
  local label=$1
  local expected=$2
  if [[ "$HTTP_STATUS" != "$expected" ]]; then
    echo "FAIL [$label]: expected HTTP $expected, got HTTP $HTTP_STATUS"
    echo "Response body: ${HTTP_BODY:0:500}"
    exit 1
  fi
}

assert_json() {
  local label=$1
  local js_check=$2
  if ! node -e "
    const data = JSON.parse(process.argv[1]);
    const ok = ($js_check);
    if (!ok) {
      console.error('Assertion failed for $label');
      process.exit(1);
    }
  " "$HTTP_BODY"; then
    echo "FAIL [$label]: response schema/data assertion failed (HTTP $HTTP_STATUS)"
    echo "Response body: ${HTTP_BODY:0:500}"
    exit 1
  fi
}

RANDOM_SUFFIX="$(date +%s)_$RANDOM"
EMAIL="testci_${RANDOM_SUFFIX}@local.gastrowise.test"
USERNAME="user_${RANDOM_SUFFIX}"
PASSWORD="TestCiPass!${RANDOM_SUFFIX}"

# ---------------------------------------------------------------------------
# AUTH-01: Register test user via Gateway
# ---------------------------------------------------------------------------
log "AUTH-01 POST /auth/register (expect 201)"
REG_PAYLOAD=$(printf '{"username":"%s","email":"%s","password":"%s"}' "$USERNAME" "$EMAIL" "$PASSWORD")
call_api POST "/auth/register" "" "$REG_PAYLOAD"
assert_status "AUTH-01 Register" "201"
assert_json "AUTH-01 Register" "typeof (data.accessToken || data.token) === 'string' && (data.accessToken || data.token).length > 20 && data.user && data.user.email === '$EMAIL'"
log "PASS AUTH-01 Register (HTTP $HTTP_STATUS)"

# ---------------------------------------------------------------------------
# AUTH-02: Login with registered credentials via Gateway
# ---------------------------------------------------------------------------
log "AUTH-02 POST /auth/login (expect 200)"
LOGIN_PAYLOAD=$(printf '{"email":"%s","password":"%s"}' "$EMAIL" "$PASSWORD")
call_api POST "/auth/login" "" "$LOGIN_PAYLOAD"
assert_status "AUTH-02 Login" "200"
assert_json "AUTH-02 Login" "typeof (data.accessToken || data.token) === 'string' && data.user && data.user.email === '$EMAIL'"

TOKEN=$(node -e 'const d = JSON.parse(process.argv[1]); console.log(d.accessToken || d.token || "");' "$HTTP_BODY")
if [[ -z "$TOKEN" ]]; then
  echo "FAIL [AUTH-02 Login]: empty accessToken"
  exit 1
fi
log "PASS AUTH-02 Login (HTTP $HTTP_STATUS)"

# ---------------------------------------------------------------------------
# AUTH-03: Authenticated profile retrieval
# ---------------------------------------------------------------------------
log "AUTH-03 GET /auth/profile with valid JWT (expect 200)"
call_api GET "/auth/profile" "$TOKEN"
assert_status "AUTH-03 Profile" "200"
assert_json "AUTH-03 Profile" "data && data.email === '$EMAIL' && typeof data.id === 'string'"
log "PASS AUTH-03 Profile (HTTP $HTTP_STATUS)"

# ---------------------------------------------------------------------------
# AUTH-04: Fail-closed invalid JWT check
# ---------------------------------------------------------------------------
log "AUTH-04 GET /auth/profile with invalid JWT (expect 401)"
call_api GET "/auth/profile" "invalid.expired.jwt"
assert_status "AUTH-04 Invalid JWT" "401"
log "PASS AUTH-04 Invalid JWT rejected (HTTP $HTTP_STATUS)"

# ---------------------------------------------------------------------------
# REST-01: Restaurant discovery list
# ---------------------------------------------------------------------------
log "REST-01 GET /restaurants (expect 200 + data array)"
call_api GET "/restaurants?page=1&limit=10" "$TOKEN"
assert_status "REST-01 List Restaurants" "200"
assert_json "REST-01 List Restaurants" "Array.isArray(data.data) && data.data.length >= 1"
FIRST_REST_ID=$(node -e 'const d = JSON.parse(process.argv[1]); console.log((d.data[0] && (d.data[0]._id || d.data[0].id)) || "");' "$HTTP_BODY")
log "PASS REST-01 List Restaurants (HTTP $HTTP_STATUS, sampleId=$FIRST_REST_ID)"

# ---------------------------------------------------------------------------
# REST-02: Restaurant detail & dishes
# ---------------------------------------------------------------------------
log "REST-02 GET /restaurants/:id and /restaurants/:id/dishes (expect 200)"
call_api GET "/restaurants/${FIRST_REST_ID}" "$TOKEN"
assert_status "REST-02 Restaurant Detail" "200"
assert_json "REST-02 Restaurant Detail" "Boolean(data && (data.tenQuan || data.name))"

call_api GET "/restaurants/${FIRST_REST_ID}/dishes?page=1&limit=20" "$TOKEN"
assert_status "REST-02 Restaurant Dishes" "200"
assert_json "REST-02 Restaurant Dishes" "Array.isArray(data.data)"
log "PASS REST-02 Restaurant Detail & Dishes (HTTP $HTTP_STATUS)"

# ---------------------------------------------------------------------------
# REST-03: Weather recommendation endpoint
# ---------------------------------------------------------------------------
# Backend contract (BE #51): Core only returns 200 with real weather from the
# AI service; when the AI service is unreachable it returns 503 with the
# standard error body and never fabricated weather. The CI stack does not
# start ai-service, so 503 is the only correct answer there and a 200 would
# mean fabricated weather. Set E2E_AI_SERVICE_AVAILABLE=true only when the
# stack under test runs a real AI service.
: "${E2E_AI_SERVICE_AVAILABLE:=false}"
call_api_weather() {
  call_api GET "/restaurants/weather-recommend?lat=10.7769&lon=106.7009" "$TOKEN"
}
if [[ "$E2E_AI_SERVICE_AVAILABLE" == "true" ]]; then
  log "REST-03 GET /restaurants/weather-recommend with AI service (expect 200 + weather object)"
  call_api_weather
  assert_status "REST-03 Weather Recommendation" "200"
  assert_json "REST-03 Weather Recommendation" "Boolean(data && data.weather && typeof data.weather === 'object' && !Array.isArray(data.weather)) && Array.isArray(data.data)"
  log "PASS REST-03 Weather Recommendation (HTTP $HTTP_STATUS, AI service available)"
elif [[ "$E2E_AI_SERVICE_AVAILABLE" == "false" ]]; then
  log "REST-03 GET /restaurants/weather-recommend without AI service (expect 503 error contract, no weather)"
  call_api_weather
  if [[ "$HTTP_STATUS" == "200" ]]; then
    echo "FAIL [REST-03 Weather Recommendation]: HTTP 200 although no AI service runs in this stack (fabricated weather)"
    echo "Response body: ${HTTP_BODY:0:500}"
    exit 1
  fi
  assert_status "REST-03 Weather Recommendation" "503"
  assert_json "REST-03 Weather Recommendation" "data && data.statusCode === 503 && data.error === 'Service Unavailable' && typeof data.message === 'string' && data.message.trim().length > 0 && !('weather' in data) && !('data' in data)"
  log "PASS REST-03 Weather Recommendation (HTTP $HTTP_STATUS, AI service unavailable -> 503 error contract)"
else
  echo "FAIL [REST-03 Weather Recommendation]: E2E_AI_SERVICE_AVAILABLE must be 'true' or 'false', got '$E2E_AI_SERVICE_AVAILABLE'"
  exit 1
fi

# ---------------------------------------------------------------------------
# PLAN-01..03: Generate, retrieve, and confirm (save) itinerary
# ---------------------------------------------------------------------------
log "PLAN-01 POST /itineraries/generate (expect 201 + itinerary id & stops)"
ITIN_PAYLOAD='{"prompt":"Kham pha am thuc Sai Gon","start_time":"11:00","end_time":"17:00","budget":250000,"lat":10.7769,"lng":106.7009,"desired_stops":2,"routing_mode":"motorbike"}'
call_api POST "/itineraries/generate" "$TOKEN" "$ITIN_PAYLOAD"
assert_status "PLAN-01 Generate Itinerary" "201"
assert_json "PLAN-01 Generate Itinerary" "Boolean(data && (data._id || data.id) && Array.isArray(data.stops))"
ITIN_ID=$(node -e 'const d = JSON.parse(process.argv[1]); console.log(d._id || d.id || "");' "$HTTP_BODY")
log "PASS PLAN-01 Generate Itinerary (HTTP $HTTP_STATUS, itineraryId=$ITIN_ID)"
# Informational only (does not change pass/fail): which solver built the route.
# 'OR-Tools TSPTW' = AI optimizer; 'Gastronomic Greedy Fallback' / 'Gastronomic
# Progression Heuristic' = Planning fallback (expected when the stack has no ai-service).
PLAN_SOLVER_INFO=$(node -e 'const d = JSON.parse(process.argv[1]); console.log("optimizedBy=" + JSON.stringify(d.optimizedBy ?? null) + " stops=" + (Array.isArray(d.stops) ? d.stops.length : "n/a"));' "$HTTP_BODY")
log "INFO PLAN-01 solver: $PLAN_SOLVER_INFO (E2E_AI_SERVICE_AVAILABLE=$E2E_AI_SERVICE_AVAILABLE)"

log "PLAN-02 GET /itineraries/:id (expect 200)"
call_api GET "/itineraries/${ITIN_ID}" "$TOKEN"
assert_status "PLAN-02 Get Itinerary Detail" "200"
assert_json "PLAN-02 Get Itinerary Detail" "(data._id || data.id) === '$ITIN_ID'"
log "PASS PLAN-02 Get Itinerary Detail (HTTP $HTTP_STATUS)"

log "PLAN-03 PATCH /itineraries/:id confirm/save (expect 200 + status=confirmed)"
call_api PATCH "/itineraries/${ITIN_ID}" "$TOKEN" '{"status":"confirmed"}'
assert_status "PLAN-03 Confirm Itinerary" "200"
assert_json "PLAN-03 Confirm Itinerary" "data && data.status === 'confirmed'"
log "PASS PLAN-03 Confirm Itinerary (HTTP $HTTP_STATUS)"

# ---------------------------------------------------------------------------
# AUTH-05: Logout
# ---------------------------------------------------------------------------
log "AUTH-05 POST /auth/logout (expect 200)"
call_api POST "/auth/logout" "$TOKEN"
assert_status "AUTH-05 Logout" "200"
log "PASS AUTH-05 Logout (HTTP $HTTP_STATUS)"

log "All Mobile <-> Gateway E2E integration checks passed successfully!"
