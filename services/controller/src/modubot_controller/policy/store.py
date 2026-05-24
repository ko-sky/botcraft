"""Local policy state, checkpoint persistence, suggest + train runtime."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import torch

from modubot_controller.config import DEFAULT_POLICY_HEAD_ID
from modubot_controller.models import LocalAiControllerContext, TrainUpdateExperience
from modubot_controller.policy.constants import (
    FEATURE_DIM,
    LEARNING_RATE,
    MOMENTUM_LR,
    REWARD_MOMENTUM_DECAY,
)
from modubot_controller.policy.features import extract_policy_features, heuristic_duration_scale
from modubot_controller.policy.network import ModuleInstructionPolicy
from modubot_controller.policy.proposal import (
    build_duration_patch_proposal,
    build_error_proposal,
    build_no_proposal,
)


@dataclass
class PolicyStateMetadata:
    policy_version: int
    training_steps: int
    mode: str
    reward_momentum: float
    checkpoint_loaded: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class PolicyStore:
    """CPU-only module-aware policy with local checkpoint (gitignored)."""

    def __init__(self, state_dir: Path) -> None:
        self.state_dir = state_dir
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.checkpoint_path = self.state_dir / "module_policy.pt"
        self.metadata_path = self.state_dir / "metadata.json"

        self.policy = ModuleInstructionPolicy()
        self.optimizer = torch.optim.Adam(self.policy.parameters(), lr=LEARNING_RATE)
        self.metadata = PolicyStateMetadata(
            policy_version=0,
            training_steps=0,
            mode="trainable_baseline",
            reward_momentum=0.0,
            checkpoint_loaded=False,
        )
        self._last_suggest: dict[str, tuple[list[float], float]] = {}
        self._load()

    def get_metadata(self) -> PolicyStateMetadata:
        return self.metadata

    def suggest_scale(
        self,
        context: LocalAiControllerContext,
        head_id: str = DEFAULT_POLICY_HEAD_ID,
    ) -> tuple[float, float, list[float]]:
        features = extract_policy_features(context)
        tensor = torch.tensor([features], dtype=torch.float32)

        try:
            self.policy.eval()
            with torch.no_grad():
                predicted = float(self.policy(tensor, head_id).item())
        except (RuntimeError, KeyError, ValueError):
            fallback = heuristic_duration_scale(context)
            if fallback is None:
                fallback = 1.0
            return fallback, 0.3, features

        adjusted = predicted + self.metadata.reward_momentum
        clamped = max(0.5, min(4.0, adjusted))
        confidence = min(0.95, 0.45 + abs(clamped - 1.0) * 0.1)

        self._last_suggest[context.sessionId] = (features, clamped)
        return clamped, confidence, features

    def train_on_experiences(self, experiences: list[TrainUpdateExperience]) -> int:
        if not experiences:
            return 0

        head_id = experiences[0].policyHeadId
        self.policy.train()
        self.optimizer.zero_grad()
        updates = 0
        mean_reward = sum(entry.reward for entry in experiences) / len(experiences)

        for experience in experiences:
            cached = self._last_suggest.get(experience.sessionId)
            feature_vector = experience.featureVector if experience.featureVector else None

            if feature_vector is None and cached is not None:
                feature_vector = cached[0]

            if feature_vector is None or len(feature_vector) != FEATURE_DIM:
                continue

            features = torch.tensor([feature_vector], dtype=torch.float32, requires_grad=True)
            predicted = self.policy(features, head_id)

            if experience.proposedScale is not None:
                target = torch.tensor([experience.proposedScale], dtype=torch.float32)
            elif experience.heuristicScaleHint is not None:
                target = torch.tensor([experience.heuristicScaleHint], dtype=torch.float32)
            elif cached is not None:
                target = torch.tensor([cached[1]], dtype=torch.float32)
            else:
                continue

            weight = max(abs(experience.reward), 0.1)
            if experience.reward < 0:
                heuristic = experience.heuristicScaleHint
                if heuristic is not None:
                    target = torch.tensor([heuristic], dtype=torch.float32)

            loss = weight * (predicted - target).pow(2).mean()
            loss.backward()
            updates += 1

        if updates > 0:
            self.optimizer.step()
        else:
            self.metadata.reward_momentum = (
                REWARD_MOMENTUM_DECAY * self.metadata.reward_momentum
                + MOMENTUM_LR * mean_reward * 0.01
            )

        self.metadata.training_steps += len(experiences)
        self.metadata.policy_version += 1
        self.metadata.checkpoint_loaded = True
        self._save()
        return updates if updates > 0 else len(experiences)

    def _save(self) -> None:
        torch.save(
            {
                "policy_state_dict": self.policy.state_dict(),
                "optimizer_state_dict": self.optimizer.state_dict(),
                "metadata": self.metadata.to_dict(),
            },
            self.checkpoint_path,
        )
        self.metadata_path.write_text(
            json.dumps(self.metadata.to_dict(), indent=2),
            encoding="utf-8",
        )

    def _load(self) -> None:
        if not self.checkpoint_path.exists():
            return

        try:
            payload = torch.load(self.checkpoint_path, map_location="cpu", weights_only=False)
            self.policy.load_state_dict(payload["policy_state_dict"])
            self.optimizer.load_state_dict(payload["optimizer_state_dict"])
            meta = payload.get("metadata", {})
            self.metadata = PolicyStateMetadata(
                policy_version=int(meta.get("policy_version", 0)),
                training_steps=int(meta.get("training_steps", 0)),
                mode=str(meta.get("mode", "trainable_baseline")),
                reward_momentum=float(meta.get("reward_momentum", 0.0)),
                checkpoint_loaded=True,
            )
        except (OSError, RuntimeError, KeyError, json.JSONDecodeError, TypeError, ValueError):
            self.metadata.checkpoint_loaded = False


_STORE: PolicyStore | None = None


def get_policy_store(state_dir: Path | None = None) -> PolicyStore:
    global _STORE
    if state_dir is not None:
        return PolicyStore(state_dir)

    if _STORE is None:
        from modubot_controller.config import POLICY_STATE_DIR

        _STORE = PolicyStore(POLICY_STATE_DIR)

    return _STORE


def reset_policy_store(state_dir: Path | None = None) -> None:
    global _STORE
    _STORE = None
    if state_dir is not None:
        _STORE = PolicyStore(state_dir)


def suggest_with_policy(
    context: LocalAiControllerContext,
    store: PolicyStore,
    request_id: str | None = None,
):
    if context.activePolicyHead != DEFAULT_POLICY_HEAD_ID:
        return build_error_proposal(
            context,
            f'Policy head "{context.activePolicyHead}" is not supported by this controller baseline.',
            request_id=request_id,
        )

    metrics = context.latestRun.metrics

    if metrics.distanceDeviation == "on_target":
        return build_no_proposal(
            context,
            "Mission on target — module-aware policy proposes no patch.",
            confidence=0.95,
            request_id=request_id,
        )

    if metrics.distanceDeviation == "overshoot":
        return build_no_proposal(
            context,
            "Overshoot detected — motor duration head defers (reduce-duration not in baseline).",
            confidence=0.55,
            request_id=request_id,
        )

    if metrics.actualDistanceMeters <= 0:
        return build_no_proposal(
            context,
            "Zero actual distance — policy cannot propose a safe motor duration patch.",
            confidence=0.2,
            request_id=request_id,
        )

    scale, confidence, _features = store.suggest_scale(context, context.activePolicyHead)

    fallback = heuristic_duration_scale(context)
    if fallback is not None and not store.metadata.checkpoint_loaded and store.metadata.training_steps == 0:
        scale = fallback
        confidence = 0.65

    return build_duration_patch_proposal(
        context,
        scale,
        confidence=confidence,
        rationale=(
            f"Module-aware motor duration head scale {scale:.3f}x "
            f"(policy v{store.metadata.policy_version}, steps {store.metadata.training_steps})."
        ),
        request_id=request_id,
        policy_head_id=context.activePolicyHead,
    )
