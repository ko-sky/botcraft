"""EPIC-09 Stream C — real reward-weighted supervised train semantics."""

from pathlib import Path

import pytest
import torch

from modubot_controller.models import LocalAiControllerContext, TrainUpdateExperience
from modubot_controller.policy.checkpoint import build_checkpoint_id
from modubot_controller.policy.constants import PATCH_MAX_DURATION_SCALE, PATCH_MIN_DURATION_SCALE
from modubot_controller.policy.features import extract_policy_features
from modubot_controller.policy.store import PolicyStore, suggest_with_policy
from modubot_controller.policy.train_update import (
    apply_reward_weighted_supervised_update,
    clamp_duration_scale,
    resolve_motor_duration_target,
    resolve_training_samples,
)

FIXTURE_PATH = Path(__file__).resolve().parent.parent / "examples" / "sample_context.json"


@pytest.fixture
def deterministic_policy_store(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> PolicyStore:
    monkeypatch.setenv("MODUBOT_POLICY_DETERMINISTIC", "1")
    return PolicyStore(tmp_path / "policy", deterministic=True)


@pytest.fixture
def sample_context() -> LocalAiControllerContext:
    import json

    body = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    return LocalAiControllerContext.model_validate(body["context"])


def test_resolve_target_prefers_heuristic_on_negative_reward() -> None:
    experience = TrainUpdateExperience(
        sessionId="s",
        runId="r",
        reward=-10.0,
        policyHeadId="motor_duration_v1",
        proposedScale=1.2,
        heuristicScaleHint=2.8,
    )

    target = resolve_motor_duration_target(experience, cached_scale=1.5)
    assert target == 2.8


def test_positive_reward_supervised_update_changes_parameters(
    deterministic_policy_store: PolicyStore,
    sample_context: LocalAiControllerContext,
) -> None:
    features = extract_policy_features(sample_context)
    scale_before, _, _ = deterministic_policy_store.suggest_scale(sample_context)
    target = clamp_duration_scale(min(PATCH_MAX_DURATION_SCALE, scale_before + 0.75))

    params_before = [p.clone() for p in deterministic_policy_store.policy.parameters()]

    result = deterministic_policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=25.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=target,
            )
        ]
    )

    params_after = list(deterministic_policy_store.policy.parameters())

    assert result.update_applied is True
    assert result.loss_value is not None
    assert result.parameter_delta_norm is not None
    assert result.parameter_delta_norm > 0.0
    assert result.policy_version_before == 0
    assert result.policy_version_after == 1
    assert any(not torch.equal(before, after) for before, after in zip(params_before, params_after, strict=True))


def test_suggestion_measurably_changes_after_train(
    deterministic_policy_store: PolicyStore,
    sample_context: LocalAiControllerContext,
) -> None:
    features = extract_policy_features(sample_context)
    scale_before, _, _ = deterministic_policy_store.suggest_scale(sample_context)
    target = clamp_duration_scale(min(PATCH_MAX_DURATION_SCALE, scale_before + 1.0))

    deterministic_policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=40.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=target,
            )
        ]
    )

    scale_after, _, _ = deterministic_policy_store.suggest_scale(sample_context)
    assert abs(scale_after - scale_before) > 1e-4
    assert PATCH_MIN_DURATION_SCALE <= scale_after <= PATCH_MAX_DURATION_SCALE


def test_policy_version_changes_only_when_update_applied(
    deterministic_policy_store: PolicyStore,
    sample_context: LocalAiControllerContext,
) -> None:
    skipped = deterministic_policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=5.0,
                policyHeadId="motor_duration_v1",
            )
        ]
    )
    assert skipped.update_applied is False
    assert skipped.policy_version_before == skipped.policy_version_after == 0

    features = extract_policy_features(sample_context)
    scale_before, _, _ = deterministic_policy_store.suggest_scale(sample_context)

    applied = deterministic_policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-1",
                reward=15.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=clamp_duration_scale(scale_before + 0.6),
            )
        ]
    )
    assert applied.update_applied is True
    assert applied.policy_version_after == applied.policy_version_before + 1
    assert applied.checkpoint_id_after == build_checkpoint_id(1)


def test_suggest_proposal_remains_bounded_after_train(
    deterministic_policy_store: PolicyStore,
    sample_context: LocalAiControllerContext,
) -> None:
    features = extract_policy_features(sample_context)
    scale_before, _, _ = deterministic_policy_store.suggest_scale(sample_context)

    deterministic_policy_store.train_on_experiences(
        [
            TrainUpdateExperience(
                sessionId=sample_context.sessionId,
                runId="run-0",
                reward=30.0,
                policyHeadId="motor_duration_v1",
                featureVector=features,
                proposedScale=clamp_duration_scale(scale_before + 0.9),
            )
        ]
    )

    proposal = suggest_with_policy(sample_context, deterministic_policy_store)
    assert proposal.outcome == "proposal"
    for change in proposal.changes:
        assert change.field == "durationMs"
        assert change.scaleFactor is not None
        assert PATCH_MIN_DURATION_SCALE <= change.scaleFactor <= PATCH_MAX_DURATION_SCALE
        assert change.nextValue >= change.previousValue


def test_resolve_training_samples_uses_cached_features() -> None:
    experience = TrainUpdateExperience(
        sessionId="sess-1",
        runId="run-0",
        reward=1.0,
        policyHeadId="motor_duration_v1",
        heuristicScaleHint=2.0,
    )
    cache = {"sess-1": ([0.1] * 10, 1.5)}

    samples = resolve_training_samples([experience], cache)
    assert len(samples) == 1
    assert samples[0].target_scale == 2.0
    assert samples[0].reward_weight >= 0.1
