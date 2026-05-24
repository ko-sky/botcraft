"""Compact JSONL experience summaries adjacent to policy checkpoints (EPIC-09 Stream F)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from modubot_controller.models import TrainUpdateExperience


def _utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _resolve_source_session_id(experiences: list[TrainUpdateExperience]) -> str | None:
    if not experiences:
        return None

    session_ids = {entry.sessionId for entry in experiences}
    if len(session_ids) == 1:
        return next(iter(session_ids))

    return experiences[0].sessionId


def _compact_experience_row(
    experience: TrainUpdateExperience,
    *,
    policy_version_at_patch: int,
) -> dict[str, Any]:
    row: dict[str, Any] = {
        "sessionId": experience.sessionId,
        "runId": experience.runId,
        "reward": experience.reward,
        "policyVersionAtPatch": policy_version_at_patch,
    }

    if experience.heuristicScaleHint is not None:
        row["heuristicScaleHint"] = experience.heuristicScaleHint

    if experience.proposedScale is not None:
        row["proposedScale"] = experience.proposedScale

    return row


@dataclass(frozen=True)
class ExperienceLogEntry:
    timestamp: str
    policy_version_before: int
    policy_version_after: int
    checkpoint_id_after: str
    experience_count: int
    reward_mean: float
    loss_value: float | None
    active_policy_head_id: str
    source_session_id: str | None
    update_applied: bool
    experiences: list[dict[str, Any]]

    def to_dict(self) -> dict[str, Any]:
        return {
            "timestamp": self.timestamp,
            "policyVersionBefore": self.policy_version_before,
            "policyVersionAfter": self.policy_version_after,
            "checkpointIdAfter": self.checkpoint_id_after,
            "experienceCount": self.experience_count,
            "rewardMean": self.reward_mean,
            "lossValue": self.loss_value,
            "activePolicyHeadId": self.active_policy_head_id,
            "sourceSessionId": self.source_session_id,
            "updateApplied": self.update_applied,
            "experiences": self.experiences,
        }


class ExperienceLog:
    """Append-only JSONL log under `<policy_state_dir>/experiences/`."""

    def __init__(self, log_dir: Path, *, enabled: bool = True) -> None:
        self.log_dir = log_dir
        self.log_path = log_dir / "train_updates.jsonl"
        self.enabled = enabled

    def append_train_update(
        self,
        *,
        experiences: list[TrainUpdateExperience],
        policy_version_before: int,
        policy_version_after: int,
        checkpoint_id_after: str,
        reward_mean: float,
        loss_value: float | None,
        active_policy_head_id: str,
        update_applied: bool,
    ) -> ExperienceLogEntry | None:
        if not self.enabled or not update_applied:
            return None

        entry = ExperienceLogEntry(
            timestamp=_utc_now_iso(),
            policy_version_before=policy_version_before,
            policy_version_after=policy_version_after,
            checkpoint_id_after=checkpoint_id_after,
            experience_count=len(experiences),
            reward_mean=reward_mean,
            loss_value=loss_value,
            active_policy_head_id=active_policy_head_id,
            source_session_id=_resolve_source_session_id(experiences),
            update_applied=update_applied,
            experiences=[
                _compact_experience_row(
                    experience,
                    policy_version_at_patch=policy_version_before,
                )
                for experience in experiences
            ],
        )

        self.log_dir.mkdir(parents=True, exist_ok=True)
        with self.log_path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry.to_dict(), separators=(",", ":")))
            handle.write("\n")

        return entry

    def entry_count(self) -> int:
        if not self.log_path.exists():
            return 0

        count = 0
        with self.log_path.open(encoding="utf-8") as handle:
            for line in handle:
                if line.strip():
                    count += 1

        return count

    def read_last_entry(self) -> dict[str, Any] | None:
        if not self.log_path.exists():
            return None

        last_line: str | None = None
        with self.log_path.open(encoding="utf-8") as handle:
            for line in handle:
                stripped = line.strip()
                if stripped:
                    last_line = stripped

        if last_line is None:
            return None

        try:
            parsed = json.loads(last_line)
        except json.JSONDecodeError:
            return None

        return parsed if isinstance(parsed, dict) else None
