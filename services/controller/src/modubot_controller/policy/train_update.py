"""Reward-weighted supervised policy update — EPIC-09 Stream C real train semantics."""

from __future__ import annotations

from dataclasses import dataclass

import torch
from torch import nn

from modubot_controller.models import TrainUpdateExperience
from modubot_controller.policy.constants import (
    FEATURE_DIM,
    PATCH_MAX_DURATION_SCALE,
    PATCH_MIN_DURATION_SCALE,
)


def clamp_duration_scale(scale: float) -> float:
    return max(PATCH_MIN_DURATION_SCALE, min(PATCH_MAX_DURATION_SCALE, scale))


def reward_loss_weight(reward: float) -> float:
    """Higher-magnitude rewards produce stronger gradient steps (min floor for stability)."""
    return max(abs(reward), 0.1)


@dataclass(frozen=True)
class ExperienceTrainingSample:
    features: list[float]
    target_scale: float
    reward_weight: float


@dataclass
class SupervisedUpdateOutcome:
    updates: int
    loss_value: float | None
    parameter_delta_norm: float


def resolve_motor_duration_target(
    experience: TrainUpdateExperience,
    *,
    cached_scale: float | None,
) -> float | None:
    """
    Supervised target for motor_duration_v1.
    Reward weights the loss; negative reward prefers heuristic hint when present.
    """
    if experience.proposedScale is not None:
        target = experience.proposedScale
    elif experience.heuristicScaleHint is not None:
        target = experience.heuristicScaleHint
    elif cached_scale is not None:
        target = cached_scale
    else:
        return None

    if experience.reward < 0 and experience.heuristicScaleHint is not None:
        target = experience.heuristicScaleHint

    return clamp_duration_scale(target)


def resolve_training_samples(
    experiences: list[TrainUpdateExperience],
    last_suggest_cache: dict[str, tuple[list[float], float]],
) -> list[ExperienceTrainingSample]:
    samples: list[ExperienceTrainingSample] = []

    for experience in experiences:
        cached = last_suggest_cache.get(experience.sessionId)
        feature_vector = experience.featureVector

        if feature_vector is None and cached is not None:
            feature_vector = cached[0]

        if feature_vector is None or len(feature_vector) != FEATURE_DIM:
            continue

        cached_scale = cached[1] if cached is not None else None
        target = resolve_motor_duration_target(experience, cached_scale=cached_scale)

        if target is None:
            continue

        samples.append(
            ExperienceTrainingSample(
                features=feature_vector,
                target_scale=target,
                reward_weight=reward_loss_weight(experience.reward),
            ),
        )

    return samples


def _parameter_snapshot(policy: nn.Module) -> list[torch.Tensor]:
    return [param.detach().clone() for param in policy.parameters()]


def _parameter_delta_norm(before: list[torch.Tensor], after: list[torch.Tensor]) -> float:
    total = 0.0
    for prev, current in zip(before, after, strict=True):
        total += float((current - prev).pow(2).sum().item())
    return total**0.5


def apply_reward_weighted_supervised_update(
    policy: nn.Module,
    optimizer: torch.optim.Optimizer,
    samples: list[ExperienceTrainingSample],
    *,
    head_id: str,
) -> SupervisedUpdateOutcome:
    """
    Minimal real update: reward-weighted MSE toward bounded duration scale targets.
    One optimizer step over all valid experiences in the batch.
    """
    if not samples:
        return SupervisedUpdateOutcome(updates=0, loss_value=None, parameter_delta_norm=0.0)

    params_before = _parameter_snapshot(policy)
    policy.train()
    optimizer.zero_grad()

    loss_values: list[float] = []

    for sample in samples:
        features = torch.tensor([sample.features], dtype=torch.float32)
        predicted = policy(features, head_id)
        target = torch.tensor([sample.target_scale], dtype=torch.float32)
        loss = sample.reward_weight * (predicted - target).pow(2).mean()
        loss.backward()
        loss_values.append(float(loss.item()))

    optimizer.step()

    params_after = _parameter_snapshot(policy)
    delta = _parameter_delta_norm(params_before, params_after)

    return SupervisedUpdateOutcome(
        updates=len(samples),
        loss_value=sum(loss_values) / len(loss_values),
        parameter_delta_norm=delta,
    )
