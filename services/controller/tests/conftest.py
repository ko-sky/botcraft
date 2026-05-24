import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from modubot_controller.app import app

FIXTURES = Path(__file__).resolve().parent.parent / "examples"


@pytest.fixture
def client(isolated_policy_dir: Path) -> TestClient:
    _ = isolated_policy_dir
    return TestClient(app)


@pytest.fixture
def isolated_policy_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    policy_dir = tmp_path / "policy"
    policy_dir.mkdir()
    monkeypatch.setenv("MODUBOT_POLICY_STATE_DIR", str(policy_dir))

    from modubot_controller.policy.store import reset_policy_store

    reset_policy_store(policy_dir)
    yield policy_dir

    reset_policy_store(None)
    if policy_dir.exists():
        shutil.rmtree(policy_dir, ignore_errors=True)


@pytest.fixture
def sample_suggest_body() -> dict:
    return json.loads((FIXTURES / "sample_context.json").read_text(encoding="utf-8"))
