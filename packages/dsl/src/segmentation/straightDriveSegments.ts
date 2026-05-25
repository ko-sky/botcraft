import type { ModuleCommand } from "../schemas/commands.js";
import { getDifferentialDriveTotalDurationMs } from "./differentialDrivePhases.js";

/** Maximum duration for a single motor ROTATE command — aligned with simulation safety cap. */
export const MAX_MOTOR_COMMAND_DURATION_MS = 120_000;

/** Hard upper bound for total straight-drive script duration (10 minutes). */
export const MAX_STRAIGHT_DRIVE_TOTAL_DURATION_MS = 600_000;

export type StraightDriveSegment = {
  segmentIndex: number;
  durationMs: number;
  speed: number;
};

/**
 * Split a total movement duration into sequential segment durations, each within
 * {@link MAX_MOTOR_COMMAND_DURATION_MS}. Remainder goes to the final segment.
 */
export function splitDurationIntoSegments(
  totalDurationMs: number,
  maxSegmentDurationMs: number = MAX_MOTOR_COMMAND_DURATION_MS,
): number[] {
  if (totalDurationMs <= 0) {
    return [];
  }

  if (totalDurationMs <= maxSegmentDurationMs) {
    return [totalDurationMs];
  }

  const fullSegments = Math.floor(totalDurationMs / maxSegmentDurationMs);
  const remainder = totalDurationMs % maxSegmentDurationMs;
  const durations = Array.from({ length: fullSegments }, () => maxSegmentDurationMs);

  if (remainder > 0) {
    durations.push(remainder);
  }

  return durations;
}

/** Build interleaved left/right ROTATE pairs for sequential straight-drive segments. */
export function buildStraightDriveSegmentCommands(params: {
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

/**
 * Parse interleaved left/right motor pairs into sequential straight-drive segments.
 * Returns null when the command list is not a valid segmented straight-drive script.
 */
export function parseStraightDriveSegments(
  commands: readonly ModuleCommand[],
): StraightDriveSegment[] | null {
  if (commands.length === 0 || commands.length % 2 !== 0) {
    return null;
  }

  const segments: StraightDriveSegment[] = [];

  for (let index = 0; index < commands.length; index += 2) {
    const left = commands[index];
    const right = commands[index + 1];

    if (
      left === undefined ||
      right === undefined ||
      left.moduleId !== "left_motor" ||
      right.moduleId !== "right_motor" ||
      left.op !== "ROTATE" ||
      right.op !== "ROTATE"
    ) {
      return null;
    }

    if (left.durationMs !== right.durationMs || left.speed !== right.speed) {
      return null;
    }

    segments.push({
      segmentIndex: segments.length,
      durationMs: left.durationMs,
      speed: left.speed,
    });
  }

  return segments;
}

export function getStraightDriveTotalDurationMs(commands: readonly ModuleCommand[]): number {
  const segments = parseStraightDriveSegments(commands);
  if (segments !== null) {
    return segments.reduce((sum, segment) => sum + segment.durationMs, 0);
  }

  const differentialTotal = getDifferentialDriveTotalDurationMs(commands);
  if (differentialTotal > 0) {
    return differentialTotal;
  }

  return Math.max(0, ...commands.map((command) => command.durationMs));
}

export function isSegmentedStraightDriveScript(commands: readonly ModuleCommand[]): boolean {
  const segments = parseStraightDriveSegments(commands);
  return segments !== null && segments.length > 1;
}

export function getStraightDriveSegmentCount(commands: readonly ModuleCommand[]): number {
  const segments = parseStraightDriveSegments(commands);
  return segments?.length ?? (commands.length > 0 ? 1 : 0);
}

export type StraightDriveSegmentationSummary = {
  segmentCount: number;
  totalDurationMs: number;
  maxSegmentDurationMs: number;
  segmented: boolean;
};

export function summarizeStraightDriveSegmentation(
  commands: readonly ModuleCommand[],
): StraightDriveSegmentationSummary {
  const segments = parseStraightDriveSegments(commands);
  const segmentCount = segments?.length ?? 0;
  const totalDurationMs = getStraightDriveTotalDurationMs(commands);

  return {
    segmentCount,
    totalDurationMs,
    maxSegmentDurationMs: MAX_MOTOR_COMMAND_DURATION_MS,
    segmented: segmentCount > 1,
  };
}

export function resolveEffectiveSimulationMaxDurationMs(params: {
  configMaxDurationMs: number;
  scriptTotalDurationMs: number;
}): number {
  return Math.min(
    MAX_STRAIGHT_DRIVE_TOTAL_DURATION_MS,
    Math.max(params.configMaxDurationMs, params.scriptTotalDurationMs),
  );
}
