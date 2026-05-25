import type { ModuleRotateCommand } from "./product-api";

export type InstructionPhaseKind = "differential_turn" | "drive_forward";

export type InstructionPhaseView = {
  index: number;
  kind: InstructionPhaseKind;
  label: string;
  durationMs: number;
};

function isTurnPair(leftSpeed: number, rightSpeed: number): boolean {
  if (leftSpeed === rightSpeed) {
    return false;
  }

  return Math.sign(leftSpeed) !== Math.sign(rightSpeed) || leftSpeed === 0 || rightSpeed === 0;
}

function parsePhases(commands: readonly ModuleRotateCommand[]): InstructionPhaseView[] | null {
  if (commands.length === 0 || commands.length % 2 !== 0) {
    return null;
  }

  const phases: InstructionPhaseView[] = [];

  for (let index = 0; index < commands.length; index += 2) {
    const left = commands[index];
    const right = commands[index + 1];

    if (
      left === undefined ||
      right === undefined ||
      left.moduleId !== "left_motor" ||
      right.moduleId !== "right_motor" ||
      left.op !== "ROTATE" ||
      right.op !== "ROTATE" ||
      left.durationMs !== right.durationMs
    ) {
      return null;
    }

    if (isTurnPair(left.speed, right.speed)) {
      phases.push({
        index: phases.length,
        kind: "differential_turn",
        label: "Differential turn",
        durationMs: left.durationMs,
      });
      continue;
    }

    if (left.speed !== right.speed) {
      return null;
    }

    phases.push({
      index: phases.length,
      kind: "drive_forward",
      label: "Drive forward",
      durationMs: left.durationMs,
    });
  }

  return phases;
}

export function summarizeInstructionPhases(commands: readonly ModuleRotateCommand[]): {
  phases: InstructionPhaseView[];
  phaseCount: number;
  turnDurationMs: number;
  driveDurationMs: number;
  totalDurationMs: number;
} | null {
  const phases = parsePhases(commands);

  if (phases === null || phases.length === 0) {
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
