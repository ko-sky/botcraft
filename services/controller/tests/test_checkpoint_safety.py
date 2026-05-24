"""EPIC-09 Stream H — checkpoint corruption and degraded metadata safety."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from modubot_controller.app import app
from modubot_controller.policy.checkpoint import build_checkpoint_id
from modubot_controller.policy.constants import PATCH_MAX_DURATION_SCALE, PATCH_MIN_DURATION_SCALE
from modubot_controller.policy.store import PolicyStore, suggest_with_policy


@pytest.fixture
def client(isolated_policy_dir: Path) -> TestClient:
    _ = isolated_policy_dir
    return TestClient(app)


def test_corrupt_checkpoint_falls_back_to_baseline(isolated_policy_dir: Path, sample_suggest_body: dict) -> None:
    policy_dir = isolated_policy_dir
    checkpoint_path = policy_dir / "module_policy.pt"
    checkpoint_path.write_bytes(b"not-a-valid-checkpoint")

    store = PolicyStore(policy_dir)
    meta = store.get_metadata()

    assert meta.checkpoint_loaded is False
    assert meta.policy_version == 0
    assert meta.checkpoint_id == build_checkpoint_id(0)

    context = sample_suggest_body["context"]
    from modubot_controller.models import LocalAiControllerContext

    proposal = suggest_with_policy(LocalAiControllerContext.model_validate(context), store)
    assert proposal.outcome == "proposal"
    for change in proposal.changes:
        assert change.scaleFactor is not None
        assert PATCH_MIN_DURATION_SCALE <= change.scaleFactor <= PATCH_MAX_DURATION_SCALE


def test_corrupt_checkpoint_metadata_reports_degraded_state(
    isolated_policy_dir: Path,
    client: TestClient,
) -> None:
    from modubot_controller.policy.store import reset_policy_store

    policy_dir = isolated_policy_dir
    (policy_dir / "module_policy.pt").write_bytes(b"corrupt")
    reset_policy_store(policy_dir)

    metadata = client.get("/metadata").json()
    assert metadata["checkpointLoaded"] is False
    assert metadata["policyVersion"] == 0

    learning = client.get("/learning/status").json()
    assert learning["experienceLogEntryCount"] == 0
    assert learning["checkpointId"] == build_checkpoint_id(0)


def test_invalid_train_payload_does_not_increment_policy_version(client: TestClient) -> None:
    before = client.get("/metadata").json()
    assert before["policyVersion"] == 0

    response = client.post("/train", json={"experiences": []})
    assert response.status_code == 422

    after = client.get("/metadata").json()
    assert after["policyVersion"] == before["policyVersion"]
    assert after["updateCount"] == before["updateCount"]
