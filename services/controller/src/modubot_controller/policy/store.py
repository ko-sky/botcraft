"""Local policy state, checkpoint persistence, suggest + train runtime."""

from __future__ import annotations

import json
import pickle
import shutil
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import torch

from modubot_controller.config import DEFAULT_POLICY_HEAD_ID, EXPERIENCE_LOG_ENABLED
from modubot_controller.models import LocalAiControllerContext, TrainUpdateExperience
from modubot_controller.policy.checkpoint import build_checkpoint_id
from modubot_controller.policy.constants import (
    LEARNING_RATE,
    MOMENTUM_LR,
    PATCH_MAX_DURATION_SCALE,
    PATCH_MIN_DURATION_SCALE,
    REWARD_MOMENTUM_DECAY,
)
from modubot_controller.policy.deterministic import (
    initialize_deterministic_policy,
    is_deterministic_mode,
)
from modubot_controller.policy.features import extract_policy_features, heuristic_duration_scale
from modubot_controller.policy.network import ModuleInstructionPolicy
from modubot_controller.policy.proposal import (
    build_duration_patch_proposal,
    build_error_proposal,
    build_no_proposal,
)
from modubot_controller.policy.train_update import (
    apply_reward_weighted_supervised_update,
    resolve_training_samples,
)
from modubot_controller.policy.experience_log import ExperienceLog


def _utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


@dataclass
class PolicyStateMetadata:
    policy_version: int
    checkpoint_id: str
    checkpoint_path: str
    training_steps: int
    mode: str
    reward_momentum: float
    checkpoint_loaded: bool
    update_count: int
    total_experience_count: int
    last_updated_at: str | None
    last_reward_mean: float | None
    last_loss_value: float | None
    active_policy_head_id: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class TrainResult:
    update_applied: bool
    policy_version_before: int
    policy_version_after: int
    checkpoint_id_before: str
    checkpoint_id_after: str
    experience_count: int
    reward_mean: float
    loss_value: float | None
    skipped_reason: str | None
    weight_updates: int
    parameter_delta_norm: float | None = None


class PolicyStore:
    """CPU-only module-aware policy with local checkpoint (gitignored)."""

    def __init__(self, state_dir: Path, *, deterministic: bool | None = None) -> None:
        self.state_dir = state_dir
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.checkpoint_path = self.state_dir / "module_policy.pt"
        self.metadata_path = self.state_dir / "metadata.json"
        self.experience_log = ExperienceLog(
            self.state_dir / "experiences",
            enabled=EXPERIENCE_LOG_ENABLED,
        )
        self._deterministic = deterministic if deterministic is not None else is_deterministic_mode()

        self.policy = ModuleInstructionPolicy()
        if self._deterministic:
            initialize_deterministic_policy(self.policy)

        self.optimizer = torch.optim.Adam(self.policy.parameters(), lr=LEARNING_RATE)
        self.metadata = self._baseline_metadata()
        self._last_suggest: dict[str, tuple[list[float], float]] = {}
        self._load()

    def _baseline_metadata(self) -> PolicyStateMetadata:
        mode = "deterministic_baseline" if self._deterministic else "trainable_baseline"
        return PolicyStateMetadata(
            policy_version=0,
            checkpoint_id=build_checkpoint_id(0),
            checkpoint_path=str(self.checkpoint_path),
            training_steps=0,
            mode=mode,
            reward_momentum=0.0,
            checkpoint_loaded=False,
            update_count=0,
            total_experience_count=0,
            last_updated_at=None,
            last_reward_mean=None,
            last_loss_value=None,
            active_policy_head_id=DEFAULT_POLICY_HEAD_ID,
        )

    @staticmethod
    def _metadata_from_dict(meta: dict[str, Any], checkpoint_path: Path) -> PolicyStateMetadata:
        policy_version = int(meta.get("policy_version", 0))
        checkpoint_loaded = bool(meta.get("checkpoint_loaded", policy_version > 0))

        return PolicyStateMetadata(
            policy_version=policy_version,
            checkpoint_id=str(meta.get("checkpoint_id", build_checkpoint_id(policy_version))),
            checkpoint_path=str(meta.get("checkpoint_path", str(checkpoint_path))),
            training_steps=int(meta.get("training_steps", 0)),
            mode=str(meta.get("mode", "trainable_baseline")),
            reward_momentum=float(meta.get("reward_momentum", 0.0)),
            checkpoint_loaded=checkpoint_loaded,
            update_count=int(meta.get("update_count", policy_version if checkpoint_loaded else 0)),
            total_experience_count=int(
                meta.get("total_experience_count", meta.get("training_steps", 0)),
            ),
            last_updated_at=meta.get("last_updated_at"),
            last_reward_mean=(
                float(meta["last_reward_mean"])
                if meta.get("last_reward_mean") is not None
                else None
            ),
            last_loss_value=(
                float(meta["last_loss_value"]) if meta.get("last_loss_value") is not None else None
            ),
            active_policy_head_id=str(meta.get("active_policy_head_id", DEFAULT_POLICY_HEAD_ID)),
        )

    def get_metadata(self) -> PolicyStateMetadata:
        return self.metadata

    def reset_to_baseline(self, *, archive: bool = True) -> tuple[PolicyStateMetadata, str | None]:
        """Archive active checkpoint, wipe on-disk policy state, reinitialize baseline weights.

        The append-only experience log under ``experiences/`` is preserved.
        """
        archive_path: str | None = None

        if archive and (self.checkpoint_path.exists() or self.metadata_path.exists()):
            archive_dir = self.state_dir / "archives"
            archive_dir.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
            archive_base = archive_dir / f"module_policy_v{self.metadata.policy_version}_{stamp}"

            if self.checkpoint_path.exists():
                checkpoint_archive = archive_base.with_suffix(".pt")
                shutil.copy2(self.checkpoint_path, checkpoint_archive)
                archive_path = str(checkpoint_archive)

            if self.metadata_path.exists():
                metadata_archive = archive_base.with_name(f"{archive_base.name}_metadata.json")
                shutil.copy2(self.metadata_path, metadata_archive)
                if archive_path is None:
                    archive_path = str(metadata_archive)

        if self.checkpoint_path.exists():
            self.checkpoint_path.unlink()

        if self.metadata_path.exists():
            self.metadata_path.unlink()

        self.policy = ModuleInstructionPolicy()
        if self._deterministic:
            initialize_deterministic_policy(self.policy)

        self.optimizer = torch.optim.Adam(self.policy.parameters(), lr=LEARNING_RATE)
        self.metadata = self._baseline_metadata()
        self._last_suggest.clear()

        return self.metadata, archive_path

    def suggest_scale(
        self,
        context: LocalAiControllerContext,
        head_id: str = DEFAULT_POLICY_HEAD_ID,
    ) -> tuple[float, float, list[float]]:
        """Forward-pass inference — read-only for persisted policy metadata.

        Uses ``policy.eval()`` + ``torch.no_grad()``. May cache features in
        memory for a subsequent ``/train`` call; does not write checkpoints or
        increment ``policy_version`` / ``training_steps``.
        """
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
        clamped = max(PATCH_MIN_DURATION_SCALE, min(PATCH_MAX_DURATION_SCALE, adjusted))
        confidence = min(0.95, 0.45 + abs(clamped - 1.0) * 0.1)

        self._last_suggest[context.sessionId] = (features, clamped)
        return clamped, confidence, features

    def train_on_experiences(self, experiences: list[TrainUpdateExperience]) -> TrainResult:
        if not experiences:
            return TrainResult(
                update_applied=False,
                policy_version_before=self.metadata.policy_version,
                policy_version_after=self.metadata.policy_version,
                checkpoint_id_before=self.metadata.checkpoint_id,
                checkpoint_id_after=self.metadata.checkpoint_id,
                experience_count=0,
                reward_mean=0.0,
                loss_value=None,
                skipped_reason="no_experiences",
                weight_updates=0,
                parameter_delta_norm=None,
            )

        head_id = experiences[0].policyHeadId
        policy_version_before = self.metadata.policy_version
        checkpoint_id_before = self.metadata.checkpoint_id
        mean_reward = sum(entry.reward for entry in experiences) / len(experiences)

        self.metadata.training_steps += len(experiences)
        self.metadata.total_experience_count += len(experiences)
        self.metadata.active_policy_head_id = head_id

        samples = resolve_training_samples(experiences, self._last_suggest)
        update_outcome = apply_reward_weighted_supervised_update(
            self.policy,
            self.optimizer,
            samples,
            head_id=head_id,
        )

        skipped_reason: str | None = None
        update_applied = update_outcome.updates > 0 and update_outcome.parameter_delta_norm > 0.0

        if update_applied:
            self.metadata.policy_version += 1
            self.metadata.update_count += 1
            self.metadata.checkpoint_id = build_checkpoint_id(self.metadata.policy_version)
            self.metadata.checkpoint_loaded = True
            self.metadata.last_updated_at = _utc_now_iso()
            self.metadata.last_reward_mean = mean_reward
            self.metadata.last_loss_value = update_outcome.loss_value
            self._save()
            self.experience_log.append_train_update(
                experiences=experiences,
                policy_version_before=policy_version_before,
                policy_version_after=self.metadata.policy_version,
                checkpoint_id_after=self.metadata.checkpoint_id,
                reward_mean=mean_reward,
                loss_value=update_outcome.loss_value,
                active_policy_head_id=head_id,
                update_applied=True,
            )
        else:
            self.metadata.last_loss_value = update_outcome.loss_value
            self.metadata.reward_momentum = (
                REWARD_MOMENTUM_DECAY * self.metadata.reward_momentum
                + MOMENTUM_LR * mean_reward * 0.01
            )
            skipped_reason = (
                "no_trainable_features" if update_outcome.updates == 0 else "zero_parameter_delta"
            )

        return TrainResult(
            update_applied=update_applied,
            policy_version_before=policy_version_before,
            policy_version_after=self.metadata.policy_version,
            checkpoint_id_before=checkpoint_id_before,
            checkpoint_id_after=self.metadata.checkpoint_id,
            experience_count=len(experiences),
            reward_mean=mean_reward,
            loss_value=update_outcome.loss_value,
            skipped_reason=skipped_reason,
            weight_updates=update_outcome.updates,
            parameter_delta_norm=update_outcome.parameter_delta_norm,
        )

    def _save(self) -> None:
        self.metadata.checkpoint_path = str(self.checkpoint_path)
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
            self.metadata = self._metadata_from_dict(meta, self.checkpoint_path)
            self.metadata.checkpoint_loaded = True
        except (
            OSError,
            RuntimeError,
            KeyError,
            json.JSONDecodeError,
            TypeError,
            ValueError,
            EOFError,
            pickle.UnpicklingError,
        ):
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


def reset_policy_store(
    state_dir: Path | None = None,
    *,
    archive: bool = True,
    wipe_disk: bool = False,
) -> PolicyStateMetadata | None:
    """Rebind the process-global store.

    When ``wipe_disk`` is true, archive + delete active checkpoint files and
    reinitialize weights in ``state_dir`` (or the configured default directory).
    """
    global _STORE

    if wipe_disk:
        from modubot_controller.config import POLICY_STATE_DIR

        target_dir = state_dir if state_dir is not None else POLICY_STATE_DIR
        store = PolicyStore(target_dir)
        metadata, _archive_path = store.reset_to_baseline(archive=archive)
        _STORE = store
        return metadata

    _STORE = None
    if state_dir is not None:
        _STORE = PolicyStore(state_dir)

    return None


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
    if (
        fallback is not None
        and not store.metadata.checkpoint_loaded
        and store.metadata.training_steps == 0
    ):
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
