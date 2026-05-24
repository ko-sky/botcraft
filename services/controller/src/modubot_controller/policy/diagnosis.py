"""EPIC-09.1 Stream A — inspect suggest inputs for patch scaling diagnosis."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

from modubot_controller.models import LocalAiControllerContext
from modubot_controller.policy.features import extract_policy_features, heuristic_duration_scale
from modubot_controller.policy.store import PolicyStore


@dataclass(frozen=True)
class SuggestContextSnapshot:
    """Inspectable fields for each /suggest call — used by regression tests."""

    current_candidate_duration_ms: float
    latest_run_actual_distance_meters: float
    latest_run_error_meters: float
    target_distance_meters: float
    previous_patch_scale: float | None
    policy_version_used: int
    heuristic_scale: float | None
    policy_scale: float
    feature_actual_ratio: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _mean_motor_duration_ms(context: LocalAiControllerContext) -> float:
    durations: list[float] = []
    for command in context.currentCandidate.script.commands:
        if command.get("op") != "ROTATE":
            continue
        duration = command.get("durationMs")
        if isinstance(duration, (int, float)):
            durations.append(float(duration))
    if not durations:
        return 0.0
    return sum(durations) / len(durations)


def _previous_patch_scale(context: LocalAiControllerContext) -> float | None:
    if not context.appliedPatches:
        return None
    last_patch = context.appliedPatches[-1]
    for change in last_patch.changes:
        if change.scaleFactor is not None:
            return float(change.scaleFactor)
    return None


def capture_suggest_context_snapshot(
    context: LocalAiControllerContext,
    store: PolicyStore,
) -> SuggestContextSnapshot:
    """Capture trusted context + policy inputs at suggest time."""
    metrics = context.latestRun.metrics
    features = extract_policy_features(context)
    policy_scale, _, _ = store.suggest_scale(context, context.activePolicyHead)

    return SuggestContextSnapshot(
        current_candidate_duration_ms=_mean_motor_duration_ms(context),
        latest_run_actual_distance_meters=metrics.actualDistanceMeters,
        latest_run_error_meters=metrics.errorMeters,
        target_distance_meters=metrics.targetDistanceMeters,
        previous_patch_scale=_previous_patch_scale(context),
        policy_version_used=store.metadata.policy_version,
        heuristic_scale=heuristic_duration_scale(context),
        policy_scale=policy_scale,
        feature_actual_ratio=features[1],
    )
