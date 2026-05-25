import type { RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";
import { parseDifferentialDrivePhases, parseStraightDriveSegments } from "@modubot/dsl";

type MotorModule = Extract<RobotDefinition["modules"][number], { type: "motor" }>;

function getMotorModule(
  robot: RobotDefinition,
  moduleId: "left_motor" | "right_motor",
): MotorModule {
  const motor = robot.modules.find(
    (module): module is MotorModule => module.type === "motor" && module.moduleId === moduleId,
  );

  if (!motor) {
    throw new Error(`Robot "${robot.robotId}" is missing motor module "${moduleId}"`);
  }

  return motor;
}

function clampMotorSpeed(speed: number, maxSpeed: number): number {
  return Math.min(Math.max(speed, -maxSpeed), maxSpeed);
}

export type ActiveMotorSpeeds = {
  leftMotorSpeed: number;
  rightMotorSpeed: number;
};

type PhaseTimelineEntry = {
  startMs: number;
  endMs: number;
  leftSpeed: number;
  rightSpeed: number;
};

function buildPhaseTimeline(script: ModuleScript): PhaseTimelineEntry[] {
  const differentialPhases = parseDifferentialDrivePhases(script.commands);
  if (differentialPhases !== null) {
    let cursorMs = 0;
    return differentialPhases.map((phase) => {
      if (phase.kind === "turn_in_place") {
        const entry = {
          startMs: cursorMs,
          endMs: cursorMs + phase.durationMs,
          leftSpeed: phase.leftSpeed,
          rightSpeed: phase.rightSpeed,
        };
        cursorMs = entry.endMs;
        return entry;
      }

      const entry = {
        startMs: cursorMs,
        endMs: cursorMs + phase.durationMs,
        leftSpeed: phase.speed,
        rightSpeed: phase.speed,
      };
      cursorMs = entry.endMs;
      return entry;
    });
  }

  const straightSegments = parseStraightDriveSegments(script.commands);
  if (straightSegments === null) {
    throw new Error("Script must include valid sequential left/right motor phase pairs");
  }

  let cursorMs = 0;
  return straightSegments.map((segment) => {
    const entry = {
      startMs: cursorMs,
      endMs: cursorMs + segment.durationMs,
      leftSpeed: segment.speed,
      rightSpeed: segment.speed,
    };
    cursorMs = entry.endMs;
    return entry;
  });
}

function findActivePhase(
  timeline: readonly PhaseTimelineEntry[],
  timeMs: number,
): PhaseTimelineEntry | null {
  for (const phase of timeline) {
    if (timeMs >= phase.startMs && timeMs < phase.endMs) {
      return phase;
    }
  }

  return null;
}

/** Returns motor speeds active at `timeMs` for sequential straight-drive or turn+drive scripts. */
export function getActiveMotorSpeeds(
  robot: RobotDefinition,
  script: ModuleScript,
  timeMs: number,
): ActiveMotorSpeeds {
  const leftMotor = getMotorModule(robot, "left_motor");
  const rightMotor = getMotorModule(robot, "right_motor");
  const timeline = buildPhaseTimeline(script);
  const activePhase = findActivePhase(timeline, timeMs);

  if (activePhase === null) {
    return { leftMotorSpeed: 0, rightMotorSpeed: 0 };
  }

  return {
    leftMotorSpeed: clampMotorSpeed(activePhase.leftSpeed, leftMotor.maxSpeed),
    rightMotorSpeed: clampMotorSpeed(activePhase.rightSpeed, rightMotor.maxSpeed),
  };
}

export function getMotorMaxPower(robot: RobotDefinition): { left: number; right: number } {
  return {
    left: getMotorModule(robot, "left_motor").maxPower,
    right: getMotorModule(robot, "right_motor").maxPower,
  };
}

export function getNormalizedMotorOutputs(
  robot: RobotDefinition,
  speeds: ActiveMotorSpeeds,
): { left: number; right: number } {
  const leftMotor = getMotorModule(robot, "left_motor");
  const rightMotor = getMotorModule(robot, "right_motor");

  return {
    left: speeds.leftMotorSpeed / leftMotor.maxSpeed,
    right: speeds.rightMotorSpeed / rightMotor.maxSpeed,
  };
}
