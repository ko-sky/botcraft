"""Deterministic policy initialization — tests/dev only (MODUBOT_POLICY_DETERMINISTIC=1)."""

from __future__ import annotations

import os

import torch
from torch import nn

from modubot_controller.policy.network import ModuleInstructionPolicy

DETERMINISTIC_SEED = 42


def is_deterministic_mode() -> bool:
    return os.environ.get("MODUBOT_POLICY_DETERMINISTIC", "").lower() in ("1", "true", "yes")


def initialize_deterministic_policy(policy: ModuleInstructionPolicy) -> None:
    """Fixed seed + small uniform weights for reproducible train/suggest tests."""
    torch.manual_seed(DETERMINISTIC_SEED)
    for param in policy.parameters():
        if param.dim() >= 2:
            nn.init.xavier_uniform_(param, gain=0.25)
        else:
            nn.init.uniform_(param, a=-0.05, b=0.05)
