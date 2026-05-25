import type { ModuleCommand } from "../schemas/commands.js";
import {
  MAX_MOTOR_COMMAND_DURATION_MS,
  splitDurationIntoSegments,
} from "./straightDriveSegments.js";

export type TurnInPlacePhase = {
  kind: "turn_in_place";
  phaseIndex: number;
  durationMs: number;
  leftSpeed: number;
  rightSpeed: number;
};

export type StraightDrivePhase = {
  kind: "straight_drive";
  phaseIndex: number;
  durationMs: number;
  speed: number;
};

export type DifferentialDrivePhase = TurnInPlacePhase | StraightDrivePhase;

function isTurnPair(leftSpeed: number, rightSpeed: number): boolean {
  if (leftSpeed === rightSpeed) {
    return false;
  }

  return Math.sign(leftSpeed) !== Math.sign(rightSpeed) || leftSpeed === 0 || rightSpeed === 0;
}

/**
 * Parse interleaved left/right motor pairs into sequential differential-drive phases.
 * Returns null when the command list is not a valid turn/drive phase script.
 */
export function parseDifferentialDrivePhases(
  commands: readonly ModuleCommand[],
): DifferentialDrivePhase[] | null {
  if (commands.length === 0 || commands.length % 2 !== 0) {
    return null;
  }

  const phases: DifferentialDrivePhase[] = [];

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
        kind: "turn_in_place",
        phaseIndex: phases.length,
        durationMs: left.durationMs,
        leftSpeed: left.speed,
        rightSpeed: right.speed,
      });
      continue;
    }

    if (left.speed !== right.speed) {
      return null;
    }

    phases.push({
      kind: "straight_drive",
      phaseIndex: phases.length,
      durationMs: left.durationMs,
      speed: left.speed,
    });
  }

  return phases;
}

/** Build interleaved left/right pairs for a turn-in-place phase (opposite motor speeds). */
export function buildTurnInPlaceSegmentCommands(params: {
  leftSpeed: number;
  rightSpeed: number;
  segmentDurationsMs: readonly number[];
}): ModuleCommand[] {
  const commands: ModuleCommand[] = [];

  for (const durationMs of params.segmentDurationsMs) {
    commands.push(
      {
        moduleId: "left_motor",
        op: "ROTATE",
        speed: params.leftSpeed,
        durationMs,
      },
      {
        moduleId: "right_motor",
        op: "ROTATE",
        speed: params.rightSpeed,
        durationMs,
      },
    );
  }

  return commands;
}

/** Build interleaved left/right pairs for sequential straight-drive phases. */
export function buildReachPointScriptCommands(params: {
  turnPhases?: readonly {
    leftSpeed: number;
    rightSpeed: number;
    totalDurationMs: number;
  }[];
  drivePhases: readonly {
    speed: number;
    totalDurationMs: number;
  }[];
}): ModuleCommand[] {
  const commands: ModuleCommand[] = [];

  for (const turnPhase of params.turnPhases ?? []) {
    commands.push(
      ...buildTurnInPlaceSegmentCommands({
        leftSpeed: turnPhase.leftSpeed,
        rightSpeed: turnPhase.rightSpeed,
        segmentDurationsMs: splitDurationIntoSegments(turnPhase.totalDurationMs),
      }),
    );
  }

  for (const drivePhase of params.drivePhases) {
    commands.push(
      ...buildStraightDriveSegmentCommandsFromPhases({
        speed: drivePhase.speed,
        segmentDurationsMs: splitDurationIntoSegments(drivePhase.totalDurationMs),
      }),
    );
  }

  return commands;
}

function buildStraightDriveSegmentCommandsFromPhases(params: {
  speed: number;
  segmentDurationsMs: readonly number[];
}): ModuleCommand[] {
  const commands: ModuleCommand[] = [];

  for (const durationMs of params.segmentDurationsMs) {
    commands.push(
      {
        moduleId: "left_motor",
        op: "ROTATE",
        speed: params.speed,
        durationMs,
      },
      {
        moduleId: "right_motor",
        op: "ROTATE",
        speed: params.speed,
        durationMs,
      },
    );
  }

  return commands;
}

/** Total script duration — sum of sequential phase durations. */
export function getDifferentialDriveTotalDurationMs(commands: readonly ModuleCommand[]): number {
  const phases = parseDifferentialDrivePhases(commands);
  if (phases === null) {
    return 0;
  }

  return phases.reduce((sum, phase) => sum + phase.durationMs, 0);
}

export function summarizeDifferentialDrivePhases(commands: readonly ModuleCommand[]): {
  phaseCount: number;
  turnPhaseCount: number;
  drivePhaseCount: number;
  totalDurationMs: number;
  maxSegmentDurationMs: number;
} {
  const phases = parseDifferentialDrivePhases(commands) ?? [];

  return {
    phaseCount: phases.length,
    turnPhaseCount: phases.filter((phase) => phase.kind === "turn_in_place").length,
    drivePhaseCount: phases.filter((phase) => phase.kind === "straight_drive").length,
    totalDurationMs: phases.reduce((sum, phase) => sum + phase.durationMs, 0),
    maxSegmentDurationMs: MAX_MOTOR_COMMAND_DURATION_MS,
  };
}
