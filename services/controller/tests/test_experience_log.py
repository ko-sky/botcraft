"""EPIC-09 Stream F — experience log and learning status."""

import json
from pathlib import Path

import pytest

from modubot_controller.models import TrainUpdateExperience
from modubot_controller.policy.experience_log import ExperienceLog
from modubot_controller.policy.features import extract_policy_features
from modubot_controller.policy.store import PolicyStore


@pytest.fixture
def experience_log(tmp_path: Path) -> ExperienceLog:
    return ExperienceLog(tmp_path / "experiences")


def test_append_train_update_writes_jsonl_under_policy_state_dir(
    experience_log: ExperienceLog,
    tmp_path: Path,
) -> None:
    experiences = [
        TrainUpdateExperience(
            sessionId="sess-a",
            runId="run-0",
            reward=42.0,
            policyHeadId="motor_duration_v1",
            heuristicScaleHint=2.5,
        )
    ]

    entry = experience_log.append_train_update(
        experiences=experiences,
        policy_version_before=0,
        policy_version_after=1,
        checkpoint_id_after="policy-v1",
        reward_mean=42.0,
        loss_value=0.012,
        active_policy_head_id="motor_duration_v1",
        update_applied=True,
    )

    assert entry is not None
    assert experience_log.log_path.parent == tmp_path / "experiences"
    assert experience_log.log_path.name == "train_updates.jsonl"
    assert experience_log.log_path.exists()

    lines = experience_log.log_path.read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 1

    payload = json.loads(lines[0])
    assert payload["policyVersionBefore"] == 0
    assert payload["policyVersionAfter"] == 1
    assert payload["checkpointIdAfter"] == "policy-v1"
    assert payload["experienceCount"] == 1
    assert payload["rewardMean"] == 42.0
    assert payload["lossValue"] == 0.012
    assert payload["activePolicyHeadId"] == "motor_duration_v1"
    assert payload["sourceSessionId"] == "sess-a"
    assert payload["updateApplied"] is True
    assert payload["experiences"][0]["policyVersionAtPatch"] == 0
    assert payload["experiences"][0]["runId"] == "run-0"


def test_skipped_update_does_not_append_successful_log_entry(experience_log: ExperienceLog) -> None:
    entry = experience_log.append_train_update(
        experiences=[
            TrainUpdateExperience(
                sessionId="sess-a",
                runId="run-0",
                reward=1.0,
                policyHeadId="motor_duration_v1",
            )
        ],
        policy_version_before=0,
        policy_version_after=0,
        checkpoint_id_after="policy-v0",
        reward_mean=1.0,
        loss_value=None,
        active_policy_head_id="motor_duration_v1",
        update_applied=False,
    )

    assert entry is None
    assert experience_log.entry_count() == 0


def test_disabled_log_does_not_write_files(tmp_path: Path) -> None:
    log = ExperienceLog(tmp_path / "experiences", enabled=False)

    log.append_train_update(
        experiences=[
            TrainUpdateExperience(
                sessionId="sess-a",
                runId="run-0",
                reward=1.0,
                policyHeadId="motor_duration_v1",
            )
        ],
        policy_version_before=0,
        policy_version_after=1,
        checkpoint_id_after="policy-v1",
        reward_mean=1.0,
        loss_value=0.01,
        active_policy_head_id="motor_duration_v1",
        update_applied=True,
    )

    assert not log.log_path.exists()


def test_policy_store_train_writes_experience_log_and_metadata(
    tmp_path: Path,
    sample_context,
) -> None:
    store = PolicyStore(tmp_path / "policy")
    features = extract_policy_features(sample_context)
    scale_before, _, _ = store.suggest_scale(sample_context)

    result = store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=55.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=scale_before + 0.4,
            )
        ]
    )

    assert result.update_applied is True

    meta = store.get_metadata()
    assert meta.update_count == 1
    assert meta.total_experience_count == 1
    assert meta.last_reward_mean == 55.0
    assert meta.last_loss_value is not None
    assert meta.last_updated_at is not None

    assert store.experience_log.entry_count() == 1
    last_entry = store.experience_log.read_last_entry()
    assert last_entry is not None
    assert last_entry["policyVersionAfter"] == meta.policy_version
    assert last_entry["sourceSessionId"] == sample_context.sessionId


def test_policy_store_skipped_train_does_not_append_experience_log(
    tmp_path: Path,
    sample_context,
) -> None:
    store = PolicyStore(tmp_path / "policy")

    result = store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=5.0,
                policyHeadId="motor_duration_v1",
            )
        ]
    )

    assert result.update_applied is False
    assert store.experience_log.entry_count() == 0


@pytest.fixture
def sample_context():
    import json

    from modubot_controller.models import LocalAiControllerContext

    fixture_path = Path(__file__).resolve().parent.parent / "examples" / "sample_context.json"
    body = json.loads(fixture_path.read_text(encoding="utf-8"))
    return LocalAiControllerContext.model_validate(body["context"])
