import type { MissionIntent, RobotDefinition, ValidationIssue } from "@modubot/domain";
import { isReachPointMissionIntent } from "@modubot/domain";
import { validateModuleScript } from "@modubot/dsl";

import type { CompilerIssue, CompilerNote, MissionCompileResult } from "../types/compilerTypes.js";
import { compileDriveDistanceMission } from "./compileDriveDistance.js";
import { compileReachPointMission } from "./compileReachPoint.js";

export const MISSION_COMPILE_CODES = {
  UNSUPPORTED_MISSION_TYPE: "UNSUPPORTED_MISSION_TYPE",
  VALIDATION_FAILED: "VALIDATION_FAILED",
} as const;

function validationIssuesToCompilerIssues(issues: ValidationIssue[]): CompilerIssue[] {
  return issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  }));
}

function appendValidationNote(notes: CompilerNote[], robotId: string): CompilerNote[] {
  return [
    ...notes,
    {
      code: "ROBOT_VALIDATION",
      message: `Script validated against robot definition "${robotId}" via validateModuleScript().`,
    },
  ];
}

/** Compiles a validated {@link MissionIntent} into a DSL {@link ModuleScript}. */
export function compileMissionIntent(
  intent: MissionIntent,
  robot: RobotDefinition,
): MissionCompileResult {
  const compiled =
    intent.type === "drive_distance"
      ? compileDriveDistanceMission(intent, robot)
      : isReachPointMissionIntent(intent)
        ? compileReachPointMission(intent, robot)
        : null;

  if (compiled === null) {
    return {
      ok: false,
      issues: [
        {
          code: MISSION_COMPILE_CODES.UNSUPPORTED_MISSION_TYPE,
          message: `Unsupported mission type: ${String(intent.type)}.`,
          path: "intent.type",
        },
      ],
      notes: [],
    };
  }

  const { script, notes, strategy } = compiled;
  const validation = validateModuleScript(script, robot);

  if (!validation.ok) {
    return {
      ok: false,
      issues: validationIssuesToCompilerIssues(validation.issues).map((issue) => ({
        ...issue,
        code: `${MISSION_COMPILE_CODES.VALIDATION_FAILED}:${issue.code}`,
      })),
      notes,
      script,
      validationResult: validation,
      strategy,
    };
  }

  return {
    ok: true,
    script,
    validationResult: validation,
    notes: appendValidationNote(notes, robot.robotId),
    strategy,
  };
}
