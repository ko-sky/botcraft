#!/usr/bin/env bash
# EPIC-08 Stream G — Docker smoke with optional local AI controller (ai-lab profile).
# Usage: infra/docker-smoke-ai-lab.sh [API_BASE_URL] [CONTROLLER_BASE_URL]
# Prerequisite:
#   docker compose -f infra/docker-compose.local.yml --profile controller --profile ai-lab up --build -d
#   (controller profile alone is enough for controller + /ai/* smoke; ai-lab adds n8n/Ollama)

set -euo pipefail

API_BASE_URL="${1:-http://localhost:4000}"
CONTROLLER_BASE_URL="${2:-http://localhost:8081}"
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
  local base_url="${5:-$API_BASE_URL}"

  local url="${base_url}${path}"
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

echo "ModuBot Docker AI-lab smoke — API ${API_BASE_URL}, controller ${CONTROLLER_BASE_URL}"
echo

controller_health="$(check_http GET /health 200 "" "$CONTROLLER_BASE_URL")"
if echo "$controller_health" | grep -q '"status":"ok"'; then
  pass "Controller GET /health body contains status ok"
else
  fail "Controller GET /health body missing status ok"
fi

check_http GET /metadata 200 "" "$CONTROLLER_BASE_URL" >/dev/null

training="$(check_http POST /training/run 200 '{"missionText":"drive 10 meters","maxRuns":5,"trainingStrategy":"local_ai"}')"
if echo "$training" | grep -q '"ok":true'; then
  pass "POST /training/run local_ai returned ok:true"
else
  fail "POST /training/run local_ai missing ok:true"
fi

if echo "$training" | grep -q '"patchSource":"ai_controller"'; then
  pass "POST /training/run local_ai used ai_controller patch source"
else
  fail "POST /training/run local_ai missing ai_controller patch source"
fi

if echo "$training" | grep -q '"enabled":true'; then
  pass "POST /training/run local_ai localAi enabled"
else
  fail "POST /training/run local_ai missing localAi enabled marker"
fi

if echo "$training" | grep -q '"experiencesSubmitted"'; then
  pass "POST /training/run local_ai includes experience submission metadata"
else
  fail "POST /training/run local_ai missing experiencesSubmitted"
fi

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "${FAILURES} check(s) failed."
  exit 1
fi

echo "All Docker AI-lab smoke checks passed."
echo
echo "Tip: run 'pnpm docker:smoke:learning' for multi-session policy/checkpoint verification."
