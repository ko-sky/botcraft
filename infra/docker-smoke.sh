#!/usr/bin/env bash
# EPIC-07 Stream F — Docker API smoke checks (diagnostic GETs + product POSTs).
# Usage: infra/docker-smoke.sh [API_BASE_URL]
# Default API_BASE_URL: http://localhost:4000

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

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "${FAILURES} check(s) failed."
  exit 1
fi

echo "All Docker smoke checks passed."
