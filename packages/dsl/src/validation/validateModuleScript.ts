import type { RobotDefinition, ValidationIssue, ValidationResult } from "@modubot/domain";

import { MVP_MODULE_COMMAND_OPS } from "../constants.js";
import type { ModuleScript } from "../schemas/script.js";
import {
  MAX_MOTOR_COMMAND_DURATION_MS,
  parseStraightDriveSegments,
} from "../segmentation/straightDriveSegments.js";
import { parseDifferentialDrivePhases } from "../segmentation/differentialDrivePhases.js";
import { MODULE_SCRIPT_VALIDATION_CODES as CODES } from "./issueCodes.js";

function findRobotModule(robot: RobotDefinition, moduleId: string) {
  return robot.modules.find((module) => module.moduleId === moduleId);
}

function isSupportedMvpOp(op: string): boolean {
  return (MVP_MODULE_COMMAND_OPS as readonly string[]).includes(op);
}

function validatePerCommandSemantics(
  robot: RobotDefinition,
  script: ModuleScript,
  issues: ValidationIssue[],
): void {
  for (const [index, command] of script.commands.entries()) {
    const pathPrefix = `commands[${index}]`;
    const module = findRobotModule(robot, command.moduleId);

    if (!module) {
      issues.push({
        code: CODES.UNKNOWN_MODULE,
        message: `Command references module '${command.moduleId}', but robot '${robot.robotId}' does not contain that module.`,
        path: `${pathPrefix}.moduleId`,
      });
      continue;
    }

    if (module.type !== "motor") {
      issues.push({
        code: CODES.UNSUPPORTED_MODULE_TYPE,
        message: `Module '${command.moduleId}' on robot '${robot.robotId}' is type '${module.type}', not a motor.`,
        path: `${pathPrefix}.moduleId`,
      });
      continue;
    }

    if (!isSupportedMvpOp(command.op)) {
      issues.push({
        code: CODES.UNSUPPORTED_OPERATION,
        message: `Operation '${command.op}' is not supported on module '${command.moduleId}'.`,
        path: `${pathPrefix}.op`,
      });
    }

    if (command.durationMs <= 0) {
      issues.push({
        code: CODES.INVALID_DURATION,
        message: "durationMs must be greater than 0.",
        path: `${pathPrefix}.durationMs`,
      });
    } else if (command.durationMs > MAX_MOTOR_COMMAND_DURATION_MS) {
      issues.push({
        code: CODES.SEGMENT_DURATION_EXCEEDS_MAX,
        message: `durationMs ${command.durationMs} exceeds max per-command limit ${MAX_MOTOR_COMMAND_DURATION_MS} ms.`,
        path: `${pathPrefix}.durationMs`,
      });
    }

    if (command.speed < -1 || command.speed > 1) {
      issues.push({
        code: CODES.INVALID_SPEED,
        message: `speed ${command.speed} is outside the allowed range [-1, 1].`,
        path: `${pathPrefix}.speed`,
      });
    } else if (command.speed > module.maxSpeed) {
      issues.push({
        code: CODES.INVALID_SPEED,
        message: `speed ${command.speed} exceeds maxSpeed ${module.maxSpeed} for module '${command.moduleId}'.`,
        path: `${pathPrefix}.speed`,
      });
    }
  }
}

function validateMotorSegmentPairs(script: ModuleScript, issues: ValidationIssue[]): void {
  const leftCount = script.commands.filter((command) => command.moduleId === "left_motor").length;
  const rightCount = script.commands.filter((command) => command.moduleId === "right_motor").length;

  if (leftCount === 0) {
    issues.push({
      code: CODES.MISSING_LEFT_MOTOR_COMMAND,
      message: "Module script must include at least one left_motor command.",
      path: "commands",
    });
  }

  if (rightCount === 0) {
    issues.push({
      code: CODES.MISSING_RIGHT_MOTOR_COMMAND,
      message: "Module script must include at least one right_motor command.",
      path: "commands",
    });
  }

  if (leftCount !== rightCount) {
    issues.push({
      code: CODES.INCOMPATIBLE_MOTOR_SEGMENT_COUNT,
      message: `left_motor command count (${leftCount}) must match right_motor command count (${rightCount}).`,
      path: "commands",
    });
    return;
  }

  const straightSegments = parseStraightDriveSegments(script.commands);
  if (straightSegments !== null) {
    const referenceSpeed = straightSegments[0]?.speed;
    if (
      referenceSpeed !== undefined &&
      straightSegments.some((segment) => segment.speed !== referenceSpeed)
    ) {
      issues.push({
        code: CODES.INCOMPATIBLE_MOTOR_SEGMENT_SPEED,
        message: "All straight-drive segments must use the same motor speed.",
        path: "commands",
      });
    }
    return;
  }

  const differentialPhases = parseDifferentialDrivePhases(script.commands);
  if (differentialPhases === null) {
    if (leftCount > 0 && rightCount > 0) {
      issues.push({
        code: CODES.INCOMPATIBLE_DIFFERENTIAL_PHASES,
        message:
          "Motor scripts must use sequential left/right pairs — equal speeds for straight drive or opposite speeds for turn-in-place.",
        path: "commands",
      });
    }
    return;
  }

  for (const phase of differentialPhases) {
    if (phase.kind === "turn_in_place") {
      if (phase.leftSpeed === phase.rightSpeed) {
        issues.push({
          code: CODES.INCOMPATIBLE_DIFFERENTIAL_PHASES,
          message: "Turn-in-place phases must use opposite left/right motor speeds.",
          path: "commands",
        });
      }
    }
  }

  const drivePhases = differentialPhases.filter((phase) => phase.kind === "straight_drive");
  if (drivePhases.length > 0) {
    const referenceSpeed = drivePhases[0]?.speed;
    if (
      referenceSpeed !== undefined &&
      drivePhases.some((phase) => phase.speed !== referenceSpeed)
    ) {
      issues.push({
        code: CODES.INCOMPATIBLE_MOTOR_SEGMENT_SPEED,
        message: "All straight-drive phases must use the same motor speed.",
        path: "commands",
      });
    }
  }
}

/**
 * Static validation of a parsed {@link ModuleScript} against a {@link RobotDefinition}.
 *
 * Pure and deterministic — does not run simulation, mutate the script, or call external services.
 */
export function validateModuleScript(
  script: ModuleScript,
  robot: RobotDefinition,
): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (script.robotId !== robot.robotId) {
    issues.push({
      code: CODES.SCRIPT_ROBOT_MISMATCH,
      message: `Script robotId "${script.robotId}" does not match robot "${robot.robotId}".`,
      path: "robotId",
    });
  }

  validateMotorSegmentPairs(script, issues);
  validatePerCommandSemantics(robot, script, issues);

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return { ok: true };
}

export function assertValidModuleScript(script: ModuleScript, robot: RobotDefinition): void {
  const result = validateModuleScript(script, robot);

  if (!result.ok) {
    throw new ModuleScriptValidationError(result.issues);
  }
}

export class ModuleScriptValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "ModuleScriptValidationError";
    this.issues = issues;
  }
}
