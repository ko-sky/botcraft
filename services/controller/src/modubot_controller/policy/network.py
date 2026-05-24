"""Module-aware instruction policy — shared trunk + pluggable heads."""

import torch
from torch import nn

from modubot_controller.policy.constants import (
    DEFAULT_POLICY_HEAD_ID,
    FEATURE_DIM,
    HEAD_HIDDEN_DIM,
    HIDDEN_DIM,
    PATCH_MAX_DURATION_SCALE,
    PATCH_MIN_DURATION_SCALE,
    TRUNK_DIM,
)


class MotorDurationHead(nn.Module):
    """First implemented head — bounded motor duration scale for differential drive."""

    def __init__(self, input_dim: int = TRUNK_DIM) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, HEAD_HIDDEN_DIM),
            nn.ReLU(),
            nn.Linear(HEAD_HIDDEN_DIM, 1),
        )

    def forward(self, shared: torch.Tensor) -> torch.Tensor:
        raw = self.net(shared)
        return PATCH_MIN_DURATION_SCALE + (PATCH_MAX_DURATION_SCALE - PATCH_MIN_DURATION_SCALE) * torch.sigmoid(
            raw.squeeze(-1)
        )


class ModuleInstructionPolicy(nn.Module):
    """
    Module Instruction Policy — shared trunk with specialized heads per module domain.
    Stream D: motor_duration_v1 only; architecture allows future heads.
    """

    def __init__(self) -> None:
        super().__init__()
        self.trunk = nn.Sequential(
            nn.Linear(FEATURE_DIM, HIDDEN_DIM),
            nn.ReLU(),
            nn.Linear(HIDDEN_DIM, TRUNK_DIM),
            nn.ReLU(),
        )
        self.heads = nn.ModuleDict(
            {
                DEFAULT_POLICY_HEAD_ID: MotorDurationHead(TRUNK_DIM),
            }
        )

    def forward(self, features: torch.Tensor, head_id: str = DEFAULT_POLICY_HEAD_ID) -> torch.Tensor:
        if head_id not in self.heads:
            msg = f'Unsupported policy head "{head_id}"'
            raise KeyError(msg)

        shared = self.trunk(features)
        return self.heads[head_id](shared)
