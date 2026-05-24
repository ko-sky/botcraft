"""Deterministic stub policy — bounded patch proposals without learned weights."""

from modubot_controller.config import (
    CONTROLLER_VERSION,
    DEFAULT_POLICY_HEAD_ID,
    PATCH_SOURCE,
    STRATEGY_ID,
)
from modubot_controller.models import (
    InstructionPatchChange,
    LocalAiControllerContext,
    LocalAiControllerProposal,
)

PATCH_MIN_DURATION_MS = 1
PATCH_MAX_DURATION_SCALE = 4.0
PATCH_MIN_DURATION_SCALE = 0.5


def _clamp_scale(raw_scale: float) -> float:
    return max(PATCH_MIN_DURATION_SCALE, min(PATCH_MAX_DURATION_SCALE, raw_scale))


def _motor_rotate_commands(script_commands: list[dict]) -> list[tuple[int, dict]]:
    return [
        (index, command)
        for index, command in enumerate(script_commands)
        if command.get("op") == "ROTATE" and isinstance(command.get("moduleId"), str)
    ]


def suggest_instruction_patch(
    context: LocalAiControllerContext,
    request_id: str | None = None,
) -> LocalAiControllerProposal:
    """
    Deterministic stub aligned with EPIC-07 heuristic scaling (undershoot only).
    Returns bounded module-scoped durationMs deltas — never executable scripts.
    """
    if context.activePolicyHead != DEFAULT_POLICY_HEAD_ID:
        return LocalAiControllerProposal(
            outcome="error",
            policyHeadId=context.activePolicyHead,
            patchSource=PATCH_SOURCE,
            strategyId=STRATEGY_ID,
            confidence=0.0,
            rationale=(
                f'Policy head "{context.activePolicyHead}" is not supported by the stub controller.'
            ),
            changes=[],
            controllerVersion=CONTROLLER_VERSION,
            requestId=request_id,
        )

    metrics = context.latestRun.metrics
    commands = context.currentCandidate.script.commands

    if metrics.distanceDeviation == "on_target":
        return LocalAiControllerProposal(
            outcome="no_proposal",
            policyHeadId=DEFAULT_POLICY_HEAD_ID,
            patchSource=PATCH_SOURCE,
            strategyId=STRATEGY_ID,
            confidence=0.95,
            rationale="Mission already on target — stub controller proposes no patch.",
            changes=[],
            controllerVersion=CONTROLLER_VERSION,
            requestId=request_id,
        )

    if metrics.distanceDeviation == "overshoot":
        return LocalAiControllerProposal(
            outcome="no_proposal",
            policyHeadId=DEFAULT_POLICY_HEAD_ID,
            patchSource=PATCH_SOURCE,
            strategyId=STRATEGY_ID,
            confidence=0.6,
            rationale=(
                "Overshoot detected — stub controller defers patch (reduce-duration head not implemented)."
            ),
            changes=[],
            controllerVersion=CONTROLLER_VERSION,
            requestId=request_id,
        )

    actual = metrics.actualDistanceMeters
    target = metrics.targetDistanceMeters

    if actual <= 0:
        return LocalAiControllerProposal(
            outcome="no_proposal",
            policyHeadId=DEFAULT_POLICY_HEAD_ID,
            patchSource=PATCH_SOURCE,
            strategyId=STRATEGY_ID,
            confidence=0.2,
            rationale="Zero actual distance — stub controller cannot scale duration safely.",
            changes=[],
            controllerVersion=CONTROLLER_VERSION,
            requestId=request_id,
        )

    scale = _clamp_scale(target / actual)
    changes: list[InstructionPatchChange] = []

    for command_index, command in _motor_rotate_commands(commands):
        previous = command.get("durationMs")
        if not isinstance(previous, (int, float)):
            continue

        previous_int = int(previous)
        next_value = max(PATCH_MIN_DURATION_MS, round(previous_int * scale))

        if next_value == previous_int:
            continue

        changes.append(
            InstructionPatchChange(
                moduleId=str(command["moduleId"]),
                commandIndex=command_index,
                field="durationMs",
                previousValue=float(previous_int),
                nextValue=float(next_value),
                scaleFactor=scale,
            )
        )

    if not changes:
        return LocalAiControllerProposal(
            outcome="no_proposal",
            policyHeadId=DEFAULT_POLICY_HEAD_ID,
            patchSource=PATCH_SOURCE,
            strategyId=STRATEGY_ID,
            confidence=0.3,
            rationale="No motor duration changes produced by stub scaling.",
            changes=[],
            controllerVersion=CONTROLLER_VERSION,
            requestId=request_id,
        )

    return LocalAiControllerProposal(
        outcome="proposal",
        policyHeadId=DEFAULT_POLICY_HEAD_ID,
        patchSource=PATCH_SOURCE,
        strategyId=STRATEGY_ID,
        confidence=0.75,
        rationale=(
            f"Stub motor duration scale {scale:.3f}x after undershoot "
            f"({actual:.3f} m → target {target:.3f} m)."
        ),
        changes=changes,
        controllerVersion=CONTROLLER_VERSION,
        requestId=request_id,
    )
