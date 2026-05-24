"""Bounded patch proposal builder — uses policy scale, never emits executable scripts."""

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
from modubot_controller.policy.constants import PATCH_MIN_DURATION_MS


def _motor_rotate_commands(script_commands: list[dict]) -> list[tuple[int, dict]]:
    return [
        (index, command)
        for index, command in enumerate(script_commands)
        if command.get("op") == "ROTATE" and isinstance(command.get("moduleId"), str)
    ]


def build_duration_patch_proposal(
    context: LocalAiControllerContext,
    scale: float,
    *,
    confidence: float,
    rationale: str,
    request_id: str | None = None,
    policy_head_id: str = DEFAULT_POLICY_HEAD_ID,
) -> LocalAiControllerProposal:
    commands = context.currentCandidate.script.commands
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
            policyHeadId=policy_head_id,  # type: ignore[arg-type]
            patchSource=PATCH_SOURCE,
            strategyId=STRATEGY_ID,
            confidence=max(0.1, confidence * 0.5),
            rationale="Policy produced no motor duration changes for the current candidate.",
            changes=[],
            controllerVersion=CONTROLLER_VERSION,
            requestId=request_id,
        )

    return LocalAiControllerProposal(
        outcome="proposal",
        policyHeadId=policy_head_id,  # type: ignore[arg-type]
        patchSource=PATCH_SOURCE,
        strategyId=STRATEGY_ID,
        confidence=confidence,
        rationale=rationale,
        changes=changes,
        controllerVersion=CONTROLLER_VERSION,
        requestId=request_id,
    )


def build_no_proposal(
    context: LocalAiControllerContext,
    rationale: str,
    confidence: float,
    request_id: str | None = None,
) -> LocalAiControllerProposal:
    return LocalAiControllerProposal(
        outcome="no_proposal",
        policyHeadId=context.activePolicyHead,
        patchSource=PATCH_SOURCE,
        strategyId=STRATEGY_ID,
        confidence=confidence,
        rationale=rationale,
        changes=[],
        controllerVersion=CONTROLLER_VERSION,
        requestId=request_id,
    )


def build_error_proposal(
    context: LocalAiControllerContext,
    rationale: str,
    request_id: str | None = None,
) -> LocalAiControllerProposal:
    return LocalAiControllerProposal(
        outcome="error",
        policyHeadId=context.activePolicyHead,
        patchSource=PATCH_SOURCE,
        strategyId=STRATEGY_ID,
        confidence=0.0,
        rationale=rationale,
        changes=[],
        controllerVersion=CONTROLLER_VERSION,
        requestId=request_id,
    )
