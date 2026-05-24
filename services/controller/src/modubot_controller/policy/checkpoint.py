"""Checkpoint id helpers — aligned with @modubot/training EPIC-09 Stream A."""

from __future__ import annotations


def build_checkpoint_id(policy_version: int) -> str:
    return f"policy-v{policy_version}"
