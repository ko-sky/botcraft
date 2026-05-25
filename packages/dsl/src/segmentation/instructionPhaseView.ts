import type { ModuleCommand } from "../schemas/commands.js";
import {
  parseDifferentialDrivePhases,
  type DifferentialDrivePhase,
} from "./differentialDrivePhases.js";

export type InstructionPhaseKind = "differential_turn" | "drive_forward";

export type InstructionPhaseView = {
  index: number;
  kind: InstructionPhaseKind;
  label: string;
  durationMs: number;
  leftSpeed?: number;
  rightSpeed?: number;
  speed?: number;
};

function toInstructionPhaseView(phase: DifferentialDrivePhase): InstructionPhaseView {
  if (phase.kind === "turn_in_place") {
    return {
      index: phase.phaseIndex,
      kind: "differential_turn",
      label: "Differential turn",
      durationMs: phase.durationMs,
      leftSpeed: phase.leftSpeed,
      rightSpeed: phase.rightSpeed,
    };
  }

  return {
    index: phase.phaseIndex,
    kind: "drive_forward",
    label: "Drive forward",
    durationMs: phase.durationMs,
    speed: phase.speed,
  };
}

/** API/UI-friendly phase metadata derived from module commands. */
export function buildInstructionPhaseViews(
  commands: readonly ModuleCommand[],
): InstructionPhaseView[] | null {
  const phases = parseDifferentialDrivePhases(commands);

  if (phases === null || phases.length === 0) {
    return null;
  }

  return phases.map(toInstructionPhaseView);
}

export function summarizeInstructionPhases(commands: readonly ModuleCommand[]): {
  phases: InstructionPhaseView[];
  phaseCount: number;
  turnDurationMs: number;
  driveDurationMs: number;
  totalDurationMs: number;
} | null {
  const phases = buildInstructionPhaseViews(commands);

  if (phases === null) {
    return null;
  }

  const turnDurationMs = phases
    .filter((phase) => phase.kind === "differential_turn")
    .reduce((sum, phase) => sum + phase.durationMs, 0);
  const driveDurationMs = phases
    .filter((phase) => phase.kind === "drive_forward")
    .reduce((sum, phase) => sum + phase.durationMs, 0);

  return {
    phases,
    phaseCount: phases.length,
    turnDurationMs,
    driveDurationMs,
    totalDurationMs: turnDurationMs + driveDurationMs,
  };
}
