import type { DriveDistanceMissionIntent, RobotDefinition } from "@modubot/domain";
import {
  DEFAULT_MODULE_SCRIPT_VERSION,
  buildStraightDriveSegmentCommands,
  splitDurationIntoSegments,
  summarizeStraightDriveSegmentation,
  type ModuleScript,
} from "@modubot/dsl";

import {
  REFERENCE_DRIVE_DISTANCE_METERS,
  REFERENCE_DURATION_MS,
  REFERENCE_MOTOR_SPEED,
} from "../constants.js";
import type { CompileStrategy, CompilerNote } from "../types/compilerTypes.js";
import { DRIVE_DISTANCE_COMPILE_STRATEGY_ID } from "./compileStrategy.js";

function buildScriptId(intent: DriveDistanceMissionIntent): string {
  const directionSuffix = intent.direction === "forward" ? "fwd" : "bwd";
  const distanceLabel = intent.distanceMeters.toString().replace(".", "_");

  return `compiled_drive_${distanceLabel}m_${directionSuffix}`;
}

export const DRIVE_DISTANCE_COMPILE_STRATEGY: CompileStrategy = {
  id: DRIVE_DISTANCE_COMPILE_STRATEGY_ID,
  description:
    "Emit equal left/right ROTATE segment pairs scaled linearly from the EPIC-00 drive-10m baseline; long missions are split into valid sequential segments.",
};

export type DriveDistanceCompileOutput = {
  script: ModuleScript;
  notes: CompilerNote[];
  strategy: CompileStrategy;
};

/**
 * Deterministic naive compiler for drive-distance missions.
 *
 * Scales the EPIC-00 reference duration linearly by requested distance.
 * When total duration exceeds the per-command cap, emits sequential segment pairs.
 */
export function compileDriveDistanceMission(
  intent: DriveDistanceMissionIntent,
  robot: RobotDefinition,
): DriveDistanceCompileOutput {
  const speed = intent.direction === "forward" ? REFERENCE_MOTOR_SPEED : -REFERENCE_MOTOR_SPEED;

  const totalDurationMs = Math.max(
    1,
    Math.round((intent.distanceMeters / REFERENCE_DRIVE_DISTANCE_METERS) * REFERENCE_DURATION_MS),
  );
  const segmentDurationsMs = splitDurationIntoSegments(totalDurationMs);

  const script: ModuleScript = {
    scriptId: buildScriptId(intent),
    robotId: robot.robotId,
    version: DEFAULT_MODULE_SCRIPT_VERSION,
    commands: buildStraightDriveSegmentCommands({
      speed,
      segmentDurationsMs,
    }),
  };

  const segmentation = summarizeStraightDriveSegmentation(script.commands);

  const notes: CompilerNote[] = [
    {
      code: "STRAIGHT_DRIVE",
      message:
        "Both left_motor and right_motor use equal speed so the two-wheel car drives straight.",
    },
    {
      code: "DURATION_ESTIMATE",
      message: `Duration estimated from ${intent.distanceMeters} m target distance using baseline speed ${REFERENCE_MOTOR_SPEED} and the EPIC-00 reference profile (${REFERENCE_DRIVE_DISTANCE_METERS} m in ${REFERENCE_DURATION_MS} ms).`,
    },
    {
      code: "MOTOR_SPEED",
      message:
        intent.direction === "forward"
          ? `Forward drive uses positive motor speed ${speed}.`
          : `Backward drive uses negative motor speed ${speed} (forward convention: +speed).`,
    },
  ];

  if (segmentation.segmented) {
    notes.push({
      code: "DURATION_SEGMENTED",
      message: `Long distance split into ${segmentation.segmentCount} movement segments (max ${segmentation.maxSegmentDurationMs} ms per command, total ${segmentation.totalDurationMs} ms).`,
    });
  }

  return {
    script,
    notes,
    strategy: DRIVE_DISTANCE_COMPILE_STRATEGY,
  };
}
