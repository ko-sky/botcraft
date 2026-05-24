"""Policy learning snapshot helpers for inference and status responses."""

from __future__ import annotations

from modubot_controller.models import PolicyLearningSnapshot
from modubot_controller.policy.store import PolicyStateMetadata


def is_baseline_policy(meta: PolicyStateMetadata) -> bool:
    return meta.policy_version == 0 and not meta.checkpoint_loaded


def build_policy_learning_snapshot(meta: PolicyStateMetadata) -> PolicyLearningSnapshot:
    return PolicyLearningSnapshot(
        policyVersion=meta.policy_version,
        checkpointId=meta.checkpoint_id,
        trainingSteps=meta.training_steps,
        updateCount=meta.update_count,
        checkpointLoaded=meta.checkpoint_loaded,
        isBaseline=is_baseline_policy(meta),
        lastUpdatedAt=meta.last_updated_at,
        lastRewardMean=meta.last_reward_mean,
        lastLossValue=meta.last_loss_value,
    )


def verify_inference_read_only(
    before: PolicyStateMetadata,
    after: PolicyStateMetadata,
) -> bool:
    """True when /suggest did not mutate persisted learning metadata."""
    return (
        before.policy_version == after.policy_version
        and before.training_steps == after.training_steps
        and before.checkpoint_id == after.checkpoint_id
        and before.update_count == after.update_count
        and before.checkpoint_loaded == after.checkpoint_loaded
        and before.total_experience_count == after.total_experience_count
        and before.last_updated_at == after.last_updated_at
        and before.last_reward_mean == after.last_reward_mean
        and before.last_loss_value == after.last_loss_value
    )
