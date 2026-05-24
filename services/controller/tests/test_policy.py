"""Unit tests for module-aware policy store — isolated from HTTP."""

from pathlib import Path

import pytest

from modubot_controller.models import LocalAiControllerContext, TrainUpdateExperience
from modubot_controller.policy.constants import FEATURE_DIM
from modubot_controller.policy.features import extract_policy_features, heuristic_duration_scale
from modubot_controller.policy.store import PolicyStore, suggest_with_policy

FIXTURE_PATH = Path(__file__).resolve().parent.parent / "examples" / "sample_context.json"


@pytest.fixture
def policy_store(tmp_path: Path) -> PolicyStore:
    return PolicyStore(tmp_path / "policy")


@pytest.fixture
def sample_context() -> LocalAiControllerContext:
    import json

    body = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    return LocalAiControllerContext.model_validate(body["context"])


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

    updated = policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=100.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=scale_before,
            )
        ]
    )

    assert updated >= 1
    assert policy_store.metadata.training_steps == before_steps + 1
    assert policy_store.metadata.checkpoint_loaded is True

    scale_after, _, _ = policy_store.suggest_scale(sample_context)
    assert scale_after != scale_before or policy_store.metadata.policy_version > 0


def test_checkpoint_persists(policy_store: PolicyStore, sample_context: LocalAiControllerContext) -> None:
    policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=-5.0,
                policyHeadId="motor_duration_v1",
            )
        ]
    )

    reloaded = PolicyStore(policy_store.state_dir)
    assert reloaded.metadata.training_steps == 1
    assert reloaded.metadata.checkpoint_loaded is True


def test_suggest_proposal_bounded(policy_store: PolicyStore, sample_context: LocalAiControllerContext) -> None:
    proposal = suggest_with_policy(sample_context, policy_store)
    assert proposal.outcome == "proposal"
    assert proposal.patchSource == "ai_controller"
    assert all(change.field == "durationMs" for change in proposal.changes)
