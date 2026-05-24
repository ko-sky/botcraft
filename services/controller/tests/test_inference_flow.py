"""EPIC-10 Stream C — inference-only /suggest vs mutating /train contract tests."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient


def test_suggest_does_not_change_policy_version(
    client: TestClient, sample_suggest_body: dict
) -> None:
    before = client.get("/metadata").json()
    assert before["policyVersion"] == 0

    response = client.post("/suggest", json=sample_suggest_body)
    assert response.status_code == 200

    after = client.get("/metadata").json()
    assert after["policyVersion"] == before["policyVersion"]


def test_suggest_does_not_change_training_steps(
    client: TestClient, sample_suggest_body: dict
) -> None:
    before = client.get("/metadata").json()
    assert before["trainingSteps"] == 0

    for _ in range(3):
        response = client.post("/suggest", json=sample_suggest_body)
        assert response.status_code == 200

    after = client.get("/metadata").json()
    assert after["trainingSteps"] == before["trainingSteps"]


def test_suggest_does_not_increment_update_count(
    client: TestClient, sample_suggest_body: dict
) -> None:
    before = client.get("/metadata").json()

    client.post("/suggest", json=sample_suggest_body)

    after = client.get("/metadata").json()
    assert after["updateCount"] == before["updateCount"]
    assert after["totalExperienceCount"] == before["totalExperienceCount"]


def test_suggest_does_not_write_checkpoint_file(
    client: TestClient, isolated_policy_dir: Path, sample_suggest_body: dict
) -> None:
    checkpoint = isolated_policy_dir / "module_policy.pt"
    assert not checkpoint.exists()

    client.post("/suggest", json=sample_suggest_body)

    assert not checkpoint.exists()


def test_suggest_response_declares_inference_only(
    client: TestClient, sample_suggest_body: dict
) -> None:
    response = client.post("/suggest", json=sample_suggest_body)
    assert response.status_code == 200

    payload = response.json()
    assert payload["inferenceOnly"] is True
    assert payload["trainingPerformed"] is False

    metadata = payload["policyMetadata"]
    assert metadata["policyVersion"] == payload["policyVersionUsed"]
    assert metadata["checkpointId"] == payload["checkpointIdUsed"]
    assert metadata["trainingSteps"] == 0
    assert metadata["updateCount"] == 0
    assert metadata["isBaseline"] is True
    assert metadata["checkpointLoaded"] is False


def test_suggest_accepts_inference_only_flag(
    client: TestClient, sample_suggest_body: dict
) -> None:
    sample_suggest_body["inferenceOnly"] = True
    response = client.post("/suggest", json=sample_suggest_body)
    assert response.status_code == 200
    assert response.json()["inferenceOnly"] is True


def test_train_is_only_mutating_path(
    client: TestClient, sample_suggest_body: dict
) -> None:
    baseline = client.get("/metadata").json()
    assert baseline["isBaseline"] is True

    client.post("/suggest", json=sample_suggest_body)
    after_suggest = client.get("/metadata").json()
    assert after_suggest["policyVersion"] == baseline["policyVersion"]
    assert after_suggest["isBaseline"] is True

    train_response = client.post(
        "/train",
        json={
            "experiences": [
                {
                    "sessionId": "sess-smoke",
                    "runId": "run-0",
                    "reward": 50.0,
                    "policyHeadId": "motor_duration_v1",
                    "heuristicScaleHint": 2.5,
                }
            ]
        },
    )
    assert train_response.status_code == 200
    assert train_response.json()["updateApplied"] is True

    after_train = client.get("/metadata").json()
    assert after_train["policyVersion"] == baseline["policyVersion"] + 1
    assert after_train["trainingSteps"] == baseline["trainingSteps"] + 1
    assert after_train["updateCount"] == baseline["updateCount"] + 1
    assert after_train["isBaseline"] is False
    assert after_train["checkpointLoaded"] is True


def test_learning_status_reflects_baseline_then_trained(
    client: TestClient, sample_suggest_body: dict
) -> None:
    baseline_status = client.get("/learning/status").json()
    assert baseline_status["isBaseline"] is True
    assert baseline_status["checkpointLoaded"] is False
    assert baseline_status["policyVersion"] == 0

    client.post("/suggest", json=sample_suggest_body)
    client.post(
        "/train",
        json={
            "experiences": [
                {
                    "sessionId": "sess-smoke",
                    "runId": "run-0",
                    "reward": 50.0,
                    "policyHeadId": "motor_duration_v1",
                    "heuristicScaleHint": 2.5,
                }
            ]
        },
    )

    trained_status = client.get("/learning/status").json()
    assert trained_status["isBaseline"] is False
    assert trained_status["checkpointLoaded"] is True
    assert trained_status["policyVersion"] == 1
    assert trained_status["updateCount"] == 1
    assert trained_status["trainingSteps"] == 1
    assert trained_status["lastUpdatedAt"] is not None
    assert trained_status["lastRewardMean"] == 50.0


def test_suggest_after_train_uses_latest_checkpoint_without_mutation(
    client: TestClient, sample_suggest_body: dict
) -> None:
    client.post("/suggest", json=sample_suggest_body)
    client.post(
        "/train",
        json={
            "experiences": [
                {
                    "sessionId": "sess-smoke",
                    "runId": "run-0",
                    "reward": 50.0,
                    "policyHeadId": "motor_duration_v1",
                    "heuristicScaleHint": 2.5,
                }
            ]
        },
    )

    before = client.get("/metadata").json()
    suggest_response = client.post("/suggest", json=sample_suggest_body).json()
    after = client.get("/metadata").json()

    assert suggest_response["policyVersionUsed"] == 1
    assert suggest_response["policyMetadata"]["isBaseline"] is False
    assert suggest_response["trainingPerformed"] is False
    assert after["policyVersion"] == before["policyVersion"]
    assert after["trainingSteps"] == before["trainingSteps"]


def test_store_suggest_scale_preserves_metadata(
    isolated_policy_dir: Path, sample_suggest_body: dict
) -> None:
    from modubot_controller.models import LocalAiControllerContext
    from modubot_controller.policy.snapshot import verify_inference_read_only
    from modubot_controller.policy.store import get_policy_store

    context = LocalAiControllerContext.model_validate(sample_suggest_body["context"])
    store = get_policy_store()

    before = store.get_metadata()
    store.suggest_scale(context)
    after = store.get_metadata()

    assert verify_inference_read_only(before, after)
