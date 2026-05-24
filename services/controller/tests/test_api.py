import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from modubot_controller.config import CONTROLLER_VERSION
from modubot_controller.models import LocalAiControllerContext
from modubot_controller.policy.constants import FEATURE_DIM
from modubot_controller.policy.features import extract_policy_features
from modubot_controller.policy.store import get_policy_store, suggest_with_policy

FIXTURES = Path(__file__).resolve().parent.parent / "examples"


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "modubot-controller"
    assert payload["version"] == CONTROLLER_VERSION
    assert payload["trainingMode"] == "trainable_baseline"


def test_metadata_reports_trainable_policy(client: TestClient) -> None:
    response = client.get("/metadata")
    assert response.status_code == 200
    payload = response.json()
    assert payload["trainingMode"] == "trainable_baseline"
    assert payload["policyVersion"] == 0
    assert payload["trainingSteps"] == 0
    assert payload["checkpointLoaded"] is False
    assert payload["checkpointId"] == "policy-v0"
    assert payload["updateCount"] == 0
    assert payload["isBaseline"] is True
    assert payload["totalExperienceCount"] == 0
    assert payload["activePolicyHeadId"] == "motor_duration_v1"
    assert payload["policyHeads"][0]["status"] == "trainable"


def test_suggest_returns_policy_version_used(client: TestClient, sample_suggest_body: dict) -> None:
    response = client.post("/suggest", json=sample_suggest_body)
    assert response.status_code == 200

    payload = response.json()
    assert payload["policyVersionUsed"] == 0
    assert payload["checkpointIdUsed"] == "policy-v0"
    assert payload["inferenceOnly"] is True
    assert payload["trainingPerformed"] is False
    assert payload["policyMetadata"]["isBaseline"] is True
    assert payload["activePolicyHeadId"] == "motor_duration_v1"
    assert payload["controllerVersion"] == CONTROLLER_VERSION

    proposal = payload["proposal"]
    assert proposal["outcome"] == "proposal"
    assert proposal["patchSource"] == "ai_controller"
    assert len(proposal["changes"]) == 2

    for change in proposal["changes"]:
        assert change["field"] == "durationMs"
        assert change["moduleId"] in {"left_motor", "right_motor"}
        assert change["nextValue"] > change["previousValue"]

    assert "script" not in proposal
    assert "commands" not in proposal


def test_suggest_rejects_executable_artifact_keys(client: TestClient, sample_suggest_body: dict) -> None:
    sample_suggest_body["script"] = {"scriptId": "evil"}
    response = client.post("/suggest", json=sample_suggest_body)
    assert response.status_code == 422


def test_train_updates_policy_metadata(client: TestClient, sample_suggest_body: dict) -> None:
    before = client.get("/metadata").json()
    assert before["trainingSteps"] == 0
    assert before["checkpointId"] == "policy-v0"

    client.post("/suggest", json=sample_suggest_body)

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
    train_payload = train_response.json()
    assert train_payload["status"] == "accepted"
    assert train_payload["updateApplied"] is True
    assert train_payload["weightsUpdated"] is True
    assert train_payload["policyVersionBefore"] == 0
    assert train_payload["policyVersionAfter"] == 1
    assert train_payload["checkpointIdBefore"] == "policy-v0"
    assert train_payload["checkpointIdAfter"] == "policy-v1"
    assert train_payload["experienceCount"] == 1
    assert train_payload["rewardMean"] == 50.0
    assert train_payload["trainingSteps"] == 1
    assert train_payload["policyVersion"] == 1

    after = client.get("/metadata").json()
    assert after["trainingSteps"] == 1
    assert after["policyVersion"] == 1
    assert after["checkpointLoaded"] is True
    assert after["checkpointId"] == "policy-v1"
    assert after["updateCount"] == 1
    assert after["totalExperienceCount"] == 1
    assert after["lastRewardMean"] == 50.0
    assert after["lastUpdatedAt"] is not None


def test_learning_status_reflects_latest_train_update(
    client: TestClient, sample_suggest_body: dict
) -> None:
    before = client.get("/learning/status")
    assert before.status_code == 200
    before_payload = before.json()
    assert before_payload["experienceLogEntryCount"] == 0
    assert before_payload["lastTrainUpdate"] is None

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

    after = client.get("/learning/status").json()
    assert after["updateCount"] == 1
    assert after["totalExperienceCount"] == 1
    assert after["lastRewardMean"] == 50.0
    assert after["experienceLogEntryCount"] == 1
    assert after["lastTrainUpdate"] is not None
    assert after["lastTrainUpdate"]["sourceSessionId"] == "sess-smoke"
    assert after["lastTrainUpdate"]["policyVersionAfter"] == 1
    assert after["lastTrainUpdate"]["experiences"][0]["policyVersionAtPatch"] == 0

    metadata = client.get("/metadata").json()
    assert metadata["lastLossValue"] is not None
    assert metadata["endpoints"]["learningStatus"] == "GET /learning/status"


def test_suggest_uses_updated_policy_after_train(client: TestClient, sample_suggest_body: dict) -> None:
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

    suggest_after = client.post("/suggest", json=sample_suggest_body).json()
    assert suggest_after["policyVersionUsed"] == 1
    assert suggest_after["checkpointIdUsed"] == "policy-v1"


def test_suggest_changes_after_training(client: TestClient, sample_suggest_body: dict) -> None:
    first = client.post("/suggest", json=sample_suggest_body).json()
    first_scale = first["proposal"]["changes"][0]["scaleFactor"]

    client.post(
        "/train",
        json={
            "experiences": [
                {
                    "sessionId": "sess-smoke",
                    "runId": "run-0",
                    "reward": -80.0,
                    "policyHeadId": "motor_duration_v1",
                    "heuristicScaleHint": 2.5,
                }
            ]
        },
    )

    second = client.post("/suggest", json=sample_suggest_body).json()
    second_scale = second["proposal"]["changes"][0]["scaleFactor"]

    assert first_scale != second_scale


def test_policy_no_proposal_on_target(isolated_policy_dir: Path, sample_suggest_body: dict) -> None:
    _ = isolated_policy_dir
    body = sample_suggest_body["context"]
    body["latestRun"]["metrics"]["distanceDeviation"] = "on_target"
    body["latestRun"]["metrics"]["actualDistanceMeters"] = 10

    context = LocalAiControllerContext.model_validate(body)
    store = get_policy_store()
    proposal = suggest_with_policy(context, store)
    assert proposal.outcome == "no_proposal"
    assert proposal.changes == []


def test_feature_vector_dimension(sample_suggest_body: dict) -> None:
    context = LocalAiControllerContext.model_validate(sample_suggest_body["context"])
    features = extract_policy_features(context)
    assert len(features) == FEATURE_DIM
