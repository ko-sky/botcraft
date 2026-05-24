#!/usr/bin/env bash
# Optional local smoke for services/controller — not part of CI.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

HOST="${MODUBOT_CONTROLLER_HOST:-127.0.0.1}"
PORT="${MODUBOT_CONTROLLER_PORT:-8081}"
BASE="http://${HOST}:${PORT}"
export MODUBOT_POLICY_STATE_DIR="${MODUBOT_POLICY_STATE_DIR:-$ROOT/.local/smoke-policy}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required for controller smoke" >&2
  exit 1
fi

rm -rf "$MODUBOT_POLICY_STATE_DIR"
mkdir -p "$MODUBOT_POLICY_STATE_DIR"

if [[ ! -d .venv ]]; then
  python3 -m venv .venv
fi

# shellcheck disable=SC1091
source .venv/bin/activate
pip install -q -e ".[dev]"

python -m pytest -q

MODUBOT_CONTROLLER_HOST="$HOST" MODUBOT_CONTROLLER_PORT="$PORT" \
  MODUBOT_POLICY_STATE_DIR="$MODUBOT_POLICY_STATE_DIR" \
  python -m modubot_controller.main &
PID=$!
trap 'kill "$PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 30); do
  if curl -sf "$BASE/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.2
done

echo "== GET /metadata (before train) =="
META_BEFORE=$(curl -sf "$BASE/metadata")
echo "$META_BEFORE" | python -m json.tool
STEPS_BEFORE=$(echo "$META_BEFORE" | python -c "import sys,json; print(json.load(sys.stdin)['trainingSteps'])")

echo "== POST /suggest (before train) =="
SUGGEST_BEFORE=$(curl -sf -X POST "$BASE/suggest" \
  -H "Content-Type: application/json" \
  -d @"examples/sample_context.json")
echo "$SUGGEST_BEFORE" | python -m json.tool
SCALE_BEFORE=$(echo "$SUGGEST_BEFORE" | python -c "import sys,json; print(json.load(sys.stdin)['proposal']['changes'][0]['scaleFactor'])")

echo "== POST /train =="
curl -sf -X POST "$BASE/train" \
  -H "Content-Type: application/json" \
  -d '{
    "experiences": [
      {
        "sessionId": "sess-smoke",
        "runId": "run-0",
        "reward": -7.168,
        "policyHeadId": "motor_duration_v1",
        "heuristicScaleHint": 3.53
      }
    ]
  }' | python -m json.tool

echo "== GET /metadata (after train) =="
META_AFTER=$(curl -sf "$BASE/metadata")
echo "$META_AFTER" | python -m json.tool
STEPS_AFTER=$(echo "$META_AFTER" | python -c "import sys,json; print(json.load(sys.stdin)['trainingSteps'])")

if [[ "$STEPS_AFTER" -le "$STEPS_BEFORE" ]]; then
  echo "Expected trainingSteps to increase after /train" >&2
  exit 1
fi

echo "== POST /suggest (after train) =="
SUGGEST_AFTER=$(curl -sf -X POST "$BASE/suggest" \
  -H "Content-Type: application/json" \
  -d @"examples/sample_context.json")
echo "$SUGGEST_AFTER" | python -m json.tool
SCALE_AFTER=$(echo "$SUGGEST_AFTER" | python -c "import sys,json; print(json.load(sys.stdin)['proposal']['changes'][0]['scaleFactor'])")

if [[ "$SCALE_BEFORE" == "$SCALE_AFTER" ]]; then
  echo "Expected suggest scaleFactor to change after training" >&2
  exit 1
fi

echo "Controller smoke OK"
