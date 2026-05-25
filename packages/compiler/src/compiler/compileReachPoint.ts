import type { ReachPointMissionIntent, RobotDefinition } from "@modubot/domain";
import { computeReachPointPlan, normalizeAngleRad } from "@modubot/domain";
import {
  DEFAULT_MODULE_SCRIPT_VERSION,
  buildReachPointScriptCommands,
  type ModuleScript,
} from "@modubot/dsl";

import {
  REFERENCE_DRIVE_DISTANCE_METERS,
  REFERENCE_DURATION_MS,
  REFERENCE_MOTOR_SPEED,
  REFERENCE_TURN_MOTOR_SPEED,
} from "../constants.js";
import type { CompileStrategy, CompilerNote } from "../types/compilerTypes.js";
import { estimateTurnDurationMs } from "./estimateTurnDuration.js";

export const REACH_POINT_COMPILE_STRATEGY_ID = "reach_point_turn_drive_v1" as const;

export const REACH_POINT_COMPILE_STRATEGY: CompileStrategy = {
  id: REACH_POINT_COMPILE_STRATEGY_ID,
  description:
    "Rotate in place to face the target using differential turn pairs, then drive straight with equal motor speeds.",
};

export type ReachPointCompileOutput = {
  script: ModuleScript;
  notes: CompilerNote[];
  strategy: CompileStrategy;
};

function resolveTurnMotorSpeeds(turnAngleRad: number): { leftSpeed: number; rightSpeed: number } {
  const speed = REFERENCE_TURN_MOTOR_SPEED;

  if (turnAngleRad >= 0) {
    return { leftSpeed: -speed, rightSpeed: speed };
  }

  return { leftSpeed: speed, rightSpeed: -speed };
}

function buildScriptId(intent: ReachPointMissionIntent): string {
  const targetX = intent.target.x.toString().replace(".", "_");
  const targetY = intent.target.y.toString().replace(".", "_");

  return `compiled_reach_${targetX}x${targetY}`;
}

/** Compiles a reach-point mission into turn (optional) + drive module script phases. */
export function compileReachPointMission(
  intent: ReachPointMissionIntent,
  robot: RobotDefinition,
): ReachPointCompileOutput {
  const plan = computeReachPointPlan(intent);

  const turnPhases: {
    leftSpeed: number;
    rightSpeed: number;
    totalDurationMs: number;
  }[] = [];

  if (plan.requiresTurn) {
    const turnSpeeds = resolveTurnMotorSpeeds(plan.turnAngleRad);
    turnPhases.push({
      ...turnSpeeds,
      totalDurationMs: estimateTurnDurationMs({
        turnAngleRad: plan.turnAngleRad,
        robot,
        motorSpeed: REFERENCE_TURN_MOTOR_SPEED,
      }),
    });
  }

  const driveDistanceMeters = plan.driveDistanceMeters;
  const driveTotalDurationMs = Math.max(
    1,
    Math.round((driveDistanceMeters / REFERENCE_DRIVE_DISTANCE_METERS) * REFERENCE_DURATION_MS),
  );

  const script: ModuleScript = {
    scriptId: buildScriptId(intent),
    robotId: robot.robotId,
    version: DEFAULT_MODULE_SCRIPT_VERSION,
    commands: buildReachPointScriptCommands({
      ...(turnPhases.length > 0 ? { turnPhases } : {}),
      drivePhases: [{ speed: REFERENCE_MOTOR_SPEED, totalDurationMs: driveTotalDurationMs }],
    }),
  };

  const notes: CompilerNote[] = [
    {
      code: "REACH_POINT_PLAN",
      message: `Direct path to (${intent.target.x}, ${intent.target.y}) — drive ${driveDistanceMeters.toFixed(2)} m after facing target.`,
    },
  ];

  if (plan.requiresTurn) {
    const turnDegrees = (normalizeAngleRad(plan.turnAngleRad) * 180) / Math.PI;
    notes.push({
      code: "TURN_IN_PLACE",
      message: `Turn ${turnDegrees.toFixed(1)}° in place using differential motor speeds before driving forward.`,
    });
  } else {
    notes.push({
      code: "STRAIGHT_DRIVE",
      message: "Target lies on current heading — drive-only plan.",
    });
  }

  notes.push({
    code: "DURATION_ESTIMATE",
    message: `Drive duration estimated from ${driveDistanceMeters.toFixed(2)} m using EPIC-00 baseline (${REFERENCE_DRIVE_DISTANCE_METERS} m in ${REFERENCE_DURATION_MS} ms).`,
  });

  return {
    script,
    notes,
    strategy: REACH_POINT_COMPILE_STRATEGY,
  };
}
