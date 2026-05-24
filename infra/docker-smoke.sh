#!/usr/bin/env bash
# EPIC-07 / EPIC-07.5 Stream G — Docker API smoke checks (diagnostic GETs + product POSTs).
# Usage: infra/docker-smoke.sh [API_BASE_URL]
# Default API_BASE_URL: http://localhost:4000
# Prerequisite: docker compose -f infra/docker-compose.local.yml up --build -d  (web + api only)

set -euo pipefail

API_BASE_URL="${1:-http://localhost:4000}"
FAILURES=0

pass() {
  echo "PASS  $1"
}

fail() {
  echo "FAIL  $1"
  FAILURES=$((FAILURES + 1))
}

check_http() {
  local method="$1"
  local path="$2"
  local expected="${3:-200}"
  local body="${4:-}"

  local url="${API_BASE_URL}${path}"
  local response
  local status

  if [[ "$method" == "GET" ]]; then
    response="$(curl -sS -w "\n%{http_code}" "$url")"
  else
    response="$(curl -sS -w "\n%{http_code}" -X "$method" -H "Content-Type: application/json" -d "$body" "$url")"
  fi

  status="$(echo "$response" | tail -n1)"
  local payload
  payload="$(echo "$response" | sed '$d')"

  if [[ "$status" != "$expected" ]]; then
    fail "${method} ${path} — expected HTTP ${expected}, got ${status}"
    echo "      body: ${payload}"
    return 1
  fi

  pass "${method} ${path} — HTTP ${status}"
  echo "$payload"
}

echo "ModuBot Docker smoke — ${API_BASE_URL}"
echo

health="$(check_http GET /health 200)"
if echo "$health" | grep -q '"status":"ok"'; then
  pass "GET /health body contains status ok"
else
  fail "GET /health body missing status ok"
fi

domain="$(check_http GET /domain/mvp 200)"
if echo "$domain" | grep -q 'simple_car_v1'; then
  pass "GET /domain/mvp body contains simple_car_v1"
else
  fail "GET /domain/mvp body missing simple_car_v1"
fi

sim_smoke="$(check_http GET /simulation/smoke 200)"
if echo "$sim_smoke" | grep -q '2.832'; then
  pass "GET /simulation/smoke body contains baseline undershoot ~2.832 m"
else
  fail "GET /simulation/smoke body missing baseline undershoot marker"
fi

check_http GET /compiler/smoke 200 >/dev/null

mission="$(check_http POST /mission/run 200 '{"missionText":"drive 10 meters"}')"
if echo "$mission" | grep -q '"ok":true'; then
  pass "POST /mission/run returned ok:true"
else
  fail "POST /mission/run missing ok:true"
fi

if echo "$mission" | grep -q '"missionStatus":"failed"'; then
  pass "POST /mission/run baseline missionStatus failed (undershoot by design on run 0)"
else
  fail "POST /mission/run expected missionStatus failed for single-run baseline"
fi

training="$(check_http POST /training/run 200 '{"missionText":"drive 10 meters","maxRuns":5}')"
if echo "$training" | grep -q '"ok":true'; then
  pass "POST /training/run returned ok:true"
else
  fail "POST /training/run missing ok:true"
fi

if echo "$training" | grep -q '"stopReason":"success"'; then
  pass "POST /training/run stopReason success"
else
  fail "POST /training/run expected stopReason success"
fi

if echo "$training" | grep -q '"runIndex":1'; then
  pass "POST /training/run includes patched run history"
else
  fail "POST /training/run missing run history"
fi

if echo "$training" | grep -q '"runCount":2'; then
  pass "POST /training/run EPIC-07 anchor — 2 runs"
else
  fail "POST /training/run expected runCount 2"
fi

if echo "$training" | grep -q '"initialActualDistanceMeters":2.832'; then
  pass "POST /training/run EPIC-07 anchor — baseline initial ~2.832 m"
else
  fail "POST /training/run missing baseline initial actual distance"
fi

if echo "$training" | grep -q '"patchSource":"heuristic_optimizer"'; then
  pass "POST /training/run migration anchor — heuristic patch source"
else
  fail "POST /training/run missing heuristic_optimizer patch source"
fi

if echo "$training" | grep -q '"durationMs":4942'; then
  pass "POST /training/run EPIC-07 anchor — patched duration ~49427 ms"
else
  fail "POST /training/run missing patched duration marker (~49420 ms)"
fi

if echo "$training" | grep -q '"reason":"not_implemented"'; then
  pass "POST /training/run migration anchor — localAi placeholder disabled"
else
  fail "POST /training/run missing localAi not_implemented placeholder"
fi

CONTROLLER_BASE_URL="${CONTROLLER_BASE_URL:-http://localhost:8081}"
controller_health_status="$(curl -sS -o /dev/null -w '%{http_code}' "${CONTROLLER_BASE_URL}/health" 2>/dev/null || echo 000)"

if [[ "$controller_health_status" == "200" ]]; then
  echo "SKIP  POST /training/run local_ai unavailable — optional controller is running (stop controller profile for baseline-only check)"
else
  local_ai_unavailable="$(check_http POST /training/run 503 '{"missionText":"drive 10 meters","trainingStrategy":"local_ai","fallbackToHeuristic":false}')"
  if echo "$local_ai_unavailable" | grep -q 'LOCAL_AI_UNAVAILABLE'; then
    pass "POST /training/run local_ai unavailable without optional controller"
  else
    fail "POST /training/run expected LOCAL_AI_UNAVAILABLE when controller is not running"
  fi

  ai_run_unavailable="$(check_http POST /ai/run 503 '{"missionText":"drive 10 meters","targetPoint":{"x":10,"y":0}}')"
  if echo "$ai_run_unavailable" | grep -q 'AI_CONTROLLER_UNAVAILABLE'; then
    pass "POST /ai/run AI_CONTROLLER_UNAVAILABLE without optional controller"
  else
    fail "POST /ai/run expected AI_CONTROLLER_UNAVAILABLE when controller is not running"
  fi

  ai_train_unavailable="$(check_http POST /ai/train 503 '{"missionText":"drive 10 meters","targetPoint":{"x":10,"y":0},"maxRuns":3}')"
  if echo "$ai_train_unavailable" | grep -q 'AI_CONTROLLER_UNAVAILABLE'; then
    pass "POST /ai/train AI_CONTROLLER_UNAVAILABLE without optional controller"
  else
    fail "POST /ai/train expected AI_CONTROLLER_UNAVAILABLE when controller is not running"
  fi
fi

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "${FAILURES} check(s) failed."
  exit 1
fi

echo "All Docker smoke checks passed."
