#!/usr/bin/env bash
# EPIC-09 Stream E — Multi-session local AI learning smoke (ai-lab profile).
# Usage: infra/docker-smoke-learning.sh [API_BASE_URL] [CONTROLLER_BASE_URL]
# Prerequisite:
#   docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d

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

echo "ModuBot Docker learning smoke — API ${API_BASE_URL}, controller ${CONTROLLER_BASE_URL}"
echo

controller_health="$(check_http GET /health 200 "" "$CONTROLLER_BASE_URL")"
if echo "$controller_health" | grep -q '"status":"ok"'; then
  pass "Controller GET /health body contains status ok"
else
  fail "Controller GET /health body missing status ok"
fi

metadata_before="$(check_http GET /metadata 200 "" "$CONTROLLER_BASE_URL")"
policy_before="$(json_get "$metadata_before" "policyVersion")"
pass "Controller metadata policyVersion before=${policy_before}"

training_payload='{"missionText":"drive 10 meters","maxRuns":5,"trainingStrategy":"local_ai"}'

session_one="$(check_http POST /training/run 200 "$training_payload")"
if echo "$session_one" | grep -q '"ok":true'; then
  pass "Session 1 POST /training/run local_ai returned ok:true"
else
  fail "Session 1 missing ok:true"
fi

session_one_update="$(json_get "$session_one" "data.localAi.learning.updateApplied")"
session_one_after="$(json_get "$session_one" "data.localAi.controller.policyVersionAfter")"

if [[ "$session_one_update" == "true" ]]; then
  pass "Session 1 learning.updateApplied=true"
else
  fail "Session 1 learning.updateApplied expected true, got ${session_one_update}"
fi

if [[ "$session_one_after" =~ ^[0-9]+$ ]] && [[ "$session_one_after" -gt "$policy_before" ]]; then
  pass "Session 1 policyVersionAfter (${session_one_after}) > before (${policy_before})"
else
  fail "Session 1 policyVersionAfter (${session_one_after}) did not increase from ${policy_before}"
fi

metadata_mid="$(check_http GET /metadata 200 "" "$CONTROLLER_BASE_URL")"
policy_mid="$(json_get "$metadata_mid" "policyVersion")"
update_count_mid="$(json_get "$metadata_mid" "updateCount")"
experience_count_mid="$(json_get "$metadata_mid" "totalExperienceCount")"

if [[ "$policy_mid" == "$session_one_after" ]]; then
  pass "Controller metadata policyVersion matches session 1 after (${policy_mid})"
else
  fail "Controller metadata policyVersion ${policy_mid} != session 1 after ${session_one_after}"
fi

if [[ "$update_count_mid" =~ ^[0-9]+$ ]] && [[ "$update_count_mid" -ge 1 ]]; then
  pass "Controller metadata updateCount >= 1 (${update_count_mid})"
else
  fail "Controller metadata updateCount invalid: ${update_count_mid}"
fi

session_two="$(check_http POST /training/run 200 "$training_payload")"
session_two_before="$(json_get "$session_two" "data.localAi.controller.policyVersionBefore")"
session_two_checkpoint_before="$(json_get "$session_two" "data.localAi.controller.checkpointIdBefore")"
session_one_checkpoint_after="$(json_get "$session_one" "data.localAi.controller.checkpointIdAfter")"

if [[ "$session_two_before" == "$session_one_after" ]]; then
  pass "Session 2 policyVersionBefore equals session 1 policyVersionAfter (${session_two_before})"
else
  fail "Session 2 policyVersionBefore ${session_two_before} != session 1 after ${session_one_after}"
fi

if [[ "$session_two_checkpoint_before" == "$session_one_checkpoint_after" ]]; then
  pass "Session 2 checkpointIdBefore reuses session 1 checkpoint (${session_two_checkpoint_before})"
else
  fail "Checkpoint mismatch: session2 before=${session_two_checkpoint_before}, session1 after=${session_one_checkpoint_after}"
fi

metadata_after="$(check_http GET /metadata 200 "" "$CONTROLLER_BASE_URL")"
policy_after="$(json_get "$metadata_after" "policyVersion")"
update_count_after="$(json_get "$metadata_after" "updateCount")"
experience_count_after="$(json_get "$metadata_after" "totalExperienceCount")"

if [[ "$policy_after" =~ ^[0-9]+$ ]] && [[ "$policy_after" -gt "$policy_mid" ]]; then
  pass "Controller metadata policyVersion increased after session 2 (${policy_mid} -> ${policy_after})"
else
  fail "Controller metadata policyVersion did not increase after session 2 (${policy_mid} -> ${policy_after})"
fi

if [[ "$update_count_after" =~ ^[0-9]+$ ]] && [[ "$update_count_after" -ge "$update_count_mid" ]]; then
  pass "Controller metadata updateCount monotonic (${update_count_mid} -> ${update_count_after})"
else
  fail "Controller metadata updateCount not monotonic"
fi

if [[ "$experience_count_after" =~ ^[0-9]+$ ]] && [[ "$experience_count_after" -ge "$experience_count_mid" ]]; then
  pass "Controller metadata totalExperienceCount monotonic (${experience_count_mid} -> ${experience_count_after})"
else
  fail "Controller metadata totalExperienceCount not monotonic"
fi

learning_status="$(check_http GET /learning/status 200 "" "$CONTROLLER_BASE_URL")"
learning_entries="$(json_get "$learning_status" "experienceLogEntryCount")"
learning_updates="$(json_get "$learning_status" "updateCount")"

if [[ "$learning_entries" =~ ^[0-9]+$ ]] && [[ "$learning_entries" -ge 2 ]]; then
  pass "GET /learning/status experienceLogEntryCount >= 2 (${learning_entries})"
else
  fail "GET /learning/status experienceLogEntryCount expected >= 2, got ${learning_entries}"
fi

if [[ "$learning_updates" =~ ^[0-9]+$ ]] && [[ "$learning_updates" -ge 2 ]]; then
  pass "GET /learning/status updateCount >= 2 (${learning_updates})"
else
  fail "GET /learning/status updateCount expected >= 2, got ${learning_updates}"
fi

if echo "$learning_status" | grep -q '"lastTrainUpdate"'; then
  pass "GET /learning/status includes lastTrainUpdate summary"
else
  fail "GET /learning/status missing lastTrainUpdate"
fi

echo
if [[ "$FAILURES" -gt 0 ]]; then
  echo "${FAILURES} learning smoke check(s) failed."
  exit 1
fi

echo "All Docker learning smoke checks passed."
