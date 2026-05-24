import type { ModuleRotateCommand } from "./product-api";

export const MAX_MOTOR_COMMAND_DURATION_MS = 120_000;

export type StraightDriveSegmentationSummary = {
  segmentCount: number;
  totalDurationMs: number;
  maxSegmentDurationMs: number;
  segmented: boolean;
};

function parseStraightDriveSegments(
  commands: readonly ModuleRotateCommand[],
): Array<{ durationMs: number; speed: number }> | null {
  if (commands.length === 0 || commands.length % 2 !== 0) {
    return null;
  }

  const segments: Array<{ durationMs: number; speed: number }> = [];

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
      left.durationMs !== right.durationMs ||
      left.speed !== right.speed
    ) {
      return null;
    }

    segments.push({ durationMs: left.durationMs, speed: left.speed });
  }

  return segments;
}

export function summarizeStraightDriveSegmentation(
  commands: readonly ModuleRotateCommand[],
): StraightDriveSegmentationSummary {
  const segments = parseStraightDriveSegments(commands);
  const segmentCount = segments?.length ?? 0;
  const totalDurationMs =
    segments?.reduce((sum, segment) => sum + segment.durationMs, 0) ??
    Math.max(0, ...commands.map((command) => command.durationMs));

  return {
    segmentCount,
    totalDurationMs,
    maxSegmentDurationMs: MAX_MOTOR_COMMAND_DURATION_MS,
    segmented: segmentCount > 1,
  };
}

export function formatStraightDriveSegmentationSummary(
  summary: StraightDriveSegmentationSummary,
): string {
  if (!summary.segmented) {
    return "Single movement segment";
  }

  return `${summary.segmentCount} movement segments`;
}

export function formatPerModuleSegmentCommands(commands: readonly ModuleRotateCommand[]): string {
  const segments = parseStraightDriveSegments(commands);
  if (segments === null) {
    return JSON.stringify(commands, null, 2);
  }

  const lines: string[] = [];

  for (let index = 0; index < segments.length; index += 1) {
    const left = commands[index * 2];
    const right = commands[index * 2 + 1];
    if (left === undefined || right === undefined) {
      continue;
    }

    lines.push(`segment ${index + 1}:`);
    lines.push(`  left_motor.rotate(speed=${left.speed}, durationMs=${left.durationMs})`);
    lines.push(`  right_motor.rotate(speed=${right.speed}, durationMs=${right.durationMs})`);
  }

  return lines.join("\n");
}
