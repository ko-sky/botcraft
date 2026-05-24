import os
from pathlib import Path

CONTROLLER_VERSION = "0.1.0"
STRATEGY_ID = "local_ai_controller_v1"
DEFAULT_POLICY_HEAD_ID = "motor_duration_v1"
PATCH_SOURCE = "ai_controller"

HOST = os.environ.get("MODUBOT_CONTROLLER_HOST", "127.0.0.1")
PORT = int(os.environ.get("MODUBOT_CONTROLLER_PORT", "8081"))

TRAINING_MODE = "trainable_baseline"

EXPERIENCE_LOG_ENABLED = os.environ.get("MODUBOT_EXPERIENCE_LOG_ENABLED", "1").lower() not in (
    "0",
    "false",
    "no",
)

DEV_RESET_ENABLED = os.environ.get("MODUBOT_ENABLE_DEV_RESET", "").lower() in (
    "1",
    "true",
    "yes",
)

_PACKAGE_ROOT = Path(__file__).resolve().parents[2]
POLICY_STATE_DIR = Path(
    os.environ.get(
        "MODUBOT_POLICY_STATE_DIR",
        str(_PACKAGE_ROOT / ".local" / "policy"),
    )
)
