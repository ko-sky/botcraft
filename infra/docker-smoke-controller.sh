#!/usr/bin/env bash
# EPIC-10 Stream H — Docker smoke with controller profile only (no Ollama/n8n).
# Usage: infra/docker-smoke-controller.sh [API_BASE_URL] [CONTROLLER_BASE_URL]
# Prerequisite:
#   docker compose -f infra/docker-compose.local.yml --profile controller up --build -d

set -euo pipefail

API_BASE_URL="${1:-http://localhost:4000}"
CONTROLLER_BASE_URL="${2:-http://localhost:8081}"
FAILURES=0

pass() {
  echo "PASS  $1" >&2
}

fail() {
  echo "FAIL  $1" >&2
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
    echo "      body: ${payload}" >&2
    return 1
  fi

  pass "${method} ${path} — HTTP ${status}"
  echo "$payload"
}

json_get() {
  local json="$1"
  local expr="$2"
  node -e "
    const data = JSON.parse(process.argv[1]);
    const value = ${expr};
    if (value === undefined || value === null) process.exit(2);
    if (typeof value === 'boolean') process.stdout.write(value ? 'true' : 'false');
    else process.stdout.write(String(value));
  " "$json"
}

echo "ModuBot Docker controller smoke — API ${API_BASE_URL}, controller ${CONTROLLER_BASE_URL}"
echo

controller_health="$(check_http GET /health 200 "" "$CONTROLLER_BASE_URL")"
if echo "$controller_health" | grep -q '"status":"ok"'; then
  pass "Controller GET /health body contains status ok"
else
  fail "Controller GET /health body missing status ok"
fi

check_http GET /metadata 200 "" "$CONTROLLER_BASE_URL" >/dev/null

metadata_before="$(check_http GET /metadata 200 "" "$CONTROLLER_BASE_URL")"
policy_before="$(json_get "$metadata_before" "data.policyVersion")"
pass "Controller metadata policyVersion before=${policy_before}"

ai_run="$(check_http POST /ai/run 200 '{"missionText":"drive 10 meters","targetPoint":{"x":10,"y":0}}')"
if echo "$ai_run" | grep -q '"mode":"inference"'; then
  pass "POST /ai/run mode inference"
else
  fail "POST /ai/run missing mode inference"
fi

run_policy_before="$(json_get "$ai_run" "data.data.policy.before.policyVersion")"
run_policy_after="$(json_get "$ai_run" "data.data.policy.after.policyVersion")"
run_train_applied="$(json_get "$ai_run" "data.data.learning.trainCalled")"

if [[ "$run_policy_before" == "$run_policy_after" ]]; then
  pass "POST /ai/run policy unchanged (${run_policy_before} -> ${run_policy_after})"
else
  fail "POST /ai/run policy changed during inference (${run_policy_before} -> ${run_policy_after})"
fi

if [[ "$run_train_applied" == "false" ]]; then
  pass "POST /ai/run learning.trainCalled=false"
else
  fail "POST /ai/run learning.trainCalled expected false, got ${run_train_applied}"
fi

if echo "$ai_run" | grep -q '"attempt"'; then
  pass "POST /ai/run includes attempt payload"
else
  fail "POST /ai/run missing attempt"
fi

ai_train="$(check_http POST /ai/train 200 '{"missionText":"drive 10 meters","targetPoint":{"x":10,"y":0},"maxRuns":3}')"
if echo "$ai_train" | grep -q '"mode":"learning"'; then
  pass "POST /ai/train mode learning"
else
  fail "POST /ai/train missing mode learning"
fi

if echo "$ai_train" | grep -q '"runs"'; then
  pass "POST /ai/train includes runs array"
else
  fail "POST /ai/train missing runs"
fi

train_experiences="$(json_get "$ai_train" "data.data.localAi.experiencesSubmitted")"
if [[ "$train_experiences" =~ ^[0-9]+$ ]] && [[ "$train_experiences" -ge 1 ]]; then
  pass "POST /ai/train experiencesSubmitted >= 1 (${train_experiences})"
else
  fail "POST /ai/train experiencesSubmitted expected >= 1, got ${train_experiences}"
fi

mission="$(check_http POST /mission/run 200 '{"missionText":"drive 10 meters"}')"
if echo "$mission" | grep -q '"ok":true'; then
  pass "POST /mission/run legacy anchor ok:true"
else
  fail "POST /mission/run legacy anchor missing ok:true"
fi

training="$(check_http POST /training/run 200 '{"missionText":"drive 10 meters","maxRuns":5,"trainingStrategy":"heuristic"}')"
if echo "$training" | grep -q '"ok":true'; then
  pass "POST /training/run heuristic legacy anchor ok:true"
else
  fail "POST /training/run heuristic legacy anchor missing ok:true"
fi

if echo "$training" | grep -q '"runCount":2'; then
  pass "POST /training/run EPIC-07 anchor runCount 2"
else
  fail "POST /training/run EPIC-07 anchor missing runCount 2"
fi

training_100="$(check_http POST /training/run 200 '{"missionText":"drive 100 meters","maxRuns":5,"trainingStrategy":"heuristic"}')"
if echo "$training_100" | grep -q '"ok":true'; then
  pass "POST /training/run drive 100m EPIC-09.2 segmentation anchor ok:true"
else
  fail "POST /training/run drive 100m missing ok:true"
fi

if echo "$training_100" | grep -q '"stopReason":"success"'; then
  pass "POST /training/run drive 100m stopReason success"
else
  fail "POST /training/run drive 100m expected stopReason success"
fi

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "${FAILURES} controller smoke check(s) failed." >&2
  exit 1
fi

echo "All Docker controller smoke checks passed."
