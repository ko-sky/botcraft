"""Unit tests for module-aware policy store — isolated from HTTP."""

from pathlib import Path

import pytest

from modubot_controller.models import LocalAiControllerContext, TrainUpdateExperience
from modubot_controller.policy.checkpoint import build_checkpoint_id
from modubot_controller.policy.constants import FEATURE_DIM, PATCH_MAX_DURATION_SCALE
from modubot_controller.policy.features import extract_policy_features, heuristic_duration_scale
from modubot_controller.policy.store import PolicyStore, suggest_with_policy
from modubot_controller.policy.train_update import clamp_duration_scale

FIXTURE_PATH = Path(__file__).resolve().parent.parent / "examples" / "sample_context.json"


@pytest.fixture
def policy_store(tmp_path: Path) -> PolicyStore:
    return PolicyStore(tmp_path / "policy")


@pytest.fixture
def sample_context() -> LocalAiControllerContext:
    import json

    body = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    return LocalAiControllerContext.model_validate(body["context"])


def test_fresh_store_baseline_policy_version(policy_store: PolicyStore) -> None:
    meta = policy_store.get_metadata()
    assert meta.policy_version == 0
    assert meta.checkpoint_id == build_checkpoint_id(0)
    assert meta.checkpoint_loaded is False
    assert meta.update_count == 0
    assert meta.total_experience_count == 0
    assert meta.active_policy_head_id == "motor_duration_v1"


def test_heuristic_fallback_scale(sample_context: LocalAiControllerContext) -> None:
    scale = heuristic_duration_scale(sample_context)
    assert scale is not None
    assert 0.5 <= scale <= 4.0


def test_train_with_feature_vector_updates_weights(
    policy_store: PolicyStore,
    sample_context: LocalAiControllerContext,
) -> None:
    features = extract_policy_features(sample_context)
    assert len(features) == FEATURE_DIM

    before_steps = policy_store.metadata.training_steps
    scale_before, _, _ = policy_store.suggest_scale(sample_context)
    target = clamp_duration_scale(min(PATCH_MAX_DURATION_SCALE, scale_before + 0.5))

    result = policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=100.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=target,
            )
        ]
    )

    assert result.update_applied is True
    assert result.policy_version_before == 0
    assert result.policy_version_after == 1
    assert result.checkpoint_id_after == build_checkpoint_id(1)
    assert result.parameter_delta_norm is not None
    assert result.parameter_delta_norm > 0.0
    assert policy_store.metadata.training_steps == before_steps + 1
    assert policy_store.metadata.checkpoint_loaded is True
    assert policy_store.metadata.update_count == 1
    assert policy_store.metadata.total_experience_count == 1
    assert policy_store.metadata.last_reward_mean == 100.0
    assert policy_store.metadata.last_updated_at is not None
    assert policy_store.checkpoint_path.exists()

    scale_after, _, _ = policy_store.suggest_scale(sample_context)
    assert scale_after != scale_before or policy_store.metadata.policy_version > 0


def test_checkpoint_persists(policy_store: PolicyStore, sample_context: LocalAiControllerContext) -> None:
    features = extract_policy_features(sample_context)
    policy_store.suggest_scale(sample_context)

    policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=-5.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                heuristicScaleHint=2.5,
            )
        ]
    )

    reloaded = PolicyStore(policy_store.state_dir)
    assert reloaded.metadata.training_steps == 1
    assert reloaded.metadata.policy_version == 1
    assert reloaded.metadata.checkpoint_loaded is True
    assert reloaded.metadata.checkpoint_id == build_checkpoint_id(1)
    assert reloaded.metadata.update_count == 1


def test_reload_uses_saved_policy_version(policy_store: PolicyStore, sample_context: LocalAiControllerContext) -> None:
    features = extract_policy_features(sample_context)
    policy_store.suggest_scale(sample_context)
    policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=10.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=2.0,
            )
        ]
    )

    reloaded = PolicyStore(policy_store.state_dir)
    assert reloaded.metadata.policy_version == 1
    assert reloaded.metadata.checkpoint_id == build_checkpoint_id(1)

    scale, _, _ = reloaded.suggest_scale(sample_context)
    assert 0.5 <= scale <= 4.0


def test_train_without_features_skips_update(policy_store: PolicyStore, sample_context: LocalAiControllerContext) -> None:
    result = policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=-5.0,
                policyHeadId="motor_duration_v1",
            )
        ]
    )

    assert result.update_applied is False
    assert result.skipped_reason == "no_trainable_features"
    assert result.policy_version_before == result.policy_version_after == 0
    assert policy_store.metadata.checkpoint_loaded is False
    assert not policy_store.checkpoint_path.exists()


def test_suggest_proposal_bounded(policy_store: PolicyStore, sample_context: LocalAiControllerContext) -> None:
    proposal = suggest_with_policy(sample_context, policy_store)
    assert proposal.outcome == "proposal"
    assert proposal.patchSource == "ai_controller"
    assert all(change.field == "durationMs" for change in proposal.changes)
