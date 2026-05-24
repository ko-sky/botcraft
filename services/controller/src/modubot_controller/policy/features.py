"""Module-aware context feature extraction for the shared policy trunk."""

from modubot_controller.models import LocalAiControllerContext
from modubot_controller.policy.constants import (
    FEATURE_DIM,
    PATCH_MAX_DURATION_SCALE,
    PATCH_MIN_DURATION_SCALE,
)


def _motor_module_count(context: LocalAiControllerContext) -> int:
    return sum(
        1
        for capability in context.moduleCapabilities
        if capability.moduleType == "motor"
    )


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


def extract_policy_features(context: LocalAiControllerContext) -> list[float]:
    """
    Fixed-size feature vector for the module instruction policy trunk.
    Module-aware: includes motor module ratio and capability count.
    """
    metrics = context.latestRun.metrics
    target = max(metrics.targetDistanceMeters, 1e-6)
    actual_ratio = metrics.actualDistanceMeters / target
    abs_error_ratio = metrics.absoluteDistanceErrorMeters / target

    motor_count = _motor_module_count(context)
    module_count = max(len(context.moduleCapabilities), 1)
    motor_ratio = motor_count / module_count

    deviation = metrics.distanceDeviation
    undershoot = 1.0 if deviation == "undershoot" else 0.0
    overshoot = 1.0 if deviation == "overshoot" else 0.0
    on_target = 1.0 if deviation == "on_target" else 0.0

    patch_sequence_norm = min(context.patchSequence / 10.0, 1.0)
    applied_patch_norm = min(len(context.appliedPatches) / 10.0, 1.0)
    mean_duration_norm = min(_mean_motor_duration_ms(context) / 60_000.0, 1.0)

    features = [
        target / 10.0,
        actual_ratio,
        abs_error_ratio,
        undershoot,
        overshoot,
        on_target,
        motor_ratio,
        patch_sequence_norm,
        applied_patch_norm,
        mean_duration_norm,
    ]

    if len(features) != FEATURE_DIM:
        msg = f"Expected {FEATURE_DIM} policy features, got {len(features)}"
        raise ValueError(msg)

    return features


def heuristic_duration_scale(context: LocalAiControllerContext) -> float | None:
    """Fallback proportional scale when policy state is missing or invalid."""
    metrics = context.latestRun.metrics
    if metrics.distanceDeviation != "undershoot":
        return None

    actual = metrics.actualDistanceMeters
    if actual <= 0:
        return None

    raw = metrics.targetDistanceMeters / actual
    return max(PATCH_MIN_DURATION_SCALE, min(PATCH_MAX_DURATION_SCALE, raw))
