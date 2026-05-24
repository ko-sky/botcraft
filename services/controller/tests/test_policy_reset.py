"""EPIC-09.1 Stream F — policy reset and learning inspection."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from modubot_controller.app import app
from modubot_controller.policy.store import get_policy_store
from modubot_controller.tools.reset_policy import run_reset


@pytest.fixture
def client(isolated_policy_dir: Path) -> TestClient:
    _ = isolated_policy_dir
    return TestClient(app)


def _train_once(client: TestClient, sample_suggest_body: dict, *, proposed_scale: float = 2.75) -> None:
    session_id = sample_suggest_body["context"]["sessionId"]
    client.post("/suggest", json=sample_suggest_body)
    response = client.post(
        "/train",
        json={
            "experiences": [
                {
                    "sessionId": session_id,
                    "runId": "run-0",
                    "reward": 42.0,
                    "policyHeadId": "motor_duration_v1",
                    "heuristicScaleHint": 2.5,
                    "proposedScale": proposed_scale,
                }
            ]
        },
    )
    assert response.status_code == 200
    assert response.json()["updateApplied"] is True


def test_learning_status_includes_inspection_fields(
    client: TestClient, sample_suggest_body: dict
) -> None:
    _train_once(client, sample_suggest_body, proposed_scale=3.531)

    payload = client.get("/learning/status").json()
    assert payload["policyVersion"] == 1
    assert payload["checkpointId"] == "policy-v1"
    assert payload["updateCount"] == 1
    assert payload["trainingSteps"] == 1
    assert payload["totalExperienceCount"] == 1
    assert payload["lastRewardMean"] == 42.0
    assert payload["lastLossValue"] is not None
    assert payload["lastAcceptedScale"] == 3.531
    assert payload["experienceLogEntryCount"] == 1
    assert payload["lastTrainUpdate"] is not None


def test_learning_reset_disabled_by_default(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MODUBOT_ENABLE_DEV_RESET", raising=False)

    import modubot_controller.app as app_module
    import modubot_controller.config as config_module

    monkeypatch.setattr(config_module, "DEV_RESET_ENABLED", False)
    monkeypatch.setattr(app_module, "DEV_RESET_ENABLED", False)

    response = client.post("/learning/reset")
    assert response.status_code == 404


def test_learning_reset_returns_baseline_metadata(
    client: TestClient,
    sample_suggest_body: dict,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MODUBOT_ENABLE_DEV_RESET", "true")

    import modubot_controller.app as app_module
    import modubot_controller.config as config_module

    monkeypatch.setattr(config_module, "DEV_RESET_ENABLED", True)
    monkeypatch.setattr(app_module, "DEV_RESET_ENABLED", True)

    _train_once(client, sample_suggest_body)
    before_status = client.get("/learning/status").json()
    assert before_status["policyVersion"] == 1
    assert before_status["experienceLogEntryCount"] == 1

    response = client.post("/learning/reset")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "reset"
    assert payload["policyVersion"] == 0
    assert payload["checkpointId"] == "policy-v0"
    assert payload["updateCount"] == 0
    assert payload["trainingSteps"] == 0
    assert payload["totalExperienceCount"] == 0
    assert payload["experienceLogPreserved"] is True
    assert payload["experienceLogEntryCount"] == 1

    after_status = client.get("/learning/status").json()
    assert after_status["policyVersion"] == 0
    assert after_status["lastRewardMean"] is None
    assert after_status["lastAcceptedScale"] == 2.75
    assert after_status["experienceLogEntryCount"] == 1


def test_suggest_after_reset_uses_baseline_policy(
    client: TestClient,
    sample_suggest_body: dict,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("MODUBOT_ENABLE_DEV_RESET", "true")

    import modubot_controller.app as app_module
    import modubot_controller.config as config_module

    monkeypatch.setattr(config_module, "DEV_RESET_ENABLED", True)
    monkeypatch.setattr(app_module, "DEV_RESET_ENABLED", True)

    baseline = client.post("/suggest", json=sample_suggest_body).json()
    _train_once(client, sample_suggest_body)
    trained = client.post("/suggest", json=sample_suggest_body).json()
    assert trained["policyVersionUsed"] == 1
    assert (
        trained["proposal"]["changes"][0]["scaleFactor"]
        != baseline["proposal"]["changes"][0]["scaleFactor"]
    )

    client.post("/learning/reset")
    reset_suggest = client.post("/suggest", json=sample_suggest_body).json()
    assert reset_suggest["policyVersionUsed"] == 0
    assert reset_suggest["checkpointIdUsed"] == "policy-v0"
    assert (
        reset_suggest["proposal"]["changes"][0]["scaleFactor"]
        == baseline["proposal"]["changes"][0]["scaleFactor"]
    )


def test_cli_reset_archives_checkpoint_and_preserves_experience_log(
    isolated_policy_dir: Path,
    sample_suggest_body: dict,
) -> None:
    client = TestClient(app)
    _train_once(client, sample_suggest_body)

    store = get_policy_store()
    assert store.checkpoint_path.exists()

    summary = run_reset(state_dir=isolated_policy_dir, archive=True)
    assert summary["policyVersion"] == 0
    assert summary["checkpointArchived"] is True
    assert summary["experienceLogEntryCount"] == 1
    assert not store.checkpoint_path.exists()

    archives = list((isolated_policy_dir / "archives").glob("module_policy_v1_*.pt"))
    assert len(archives) == 1

    reloaded = __import__(
        "modubot_controller.policy.store",
        fromlist=["PolicyStore"],
    ).PolicyStore(isolated_policy_dir)
    assert reloaded.get_metadata().policy_version == 0
    assert reloaded.get_metadata().checkpoint_loaded is False
    assert reloaded.experience_log.entry_count() == 1
