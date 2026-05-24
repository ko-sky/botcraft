import type { RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";
import { parseStraightDriveSegments } from "@modubot/dsl";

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
  return Math.min(Math.max(speed, 0), maxSpeed);
}

export type ActiveMotorSpeeds = {
  leftMotorSpeed: number;
  rightMotorSpeed: number;
};

type SegmentTimelineEntry = {
  startMs: number;
  endMs: number;
  speed: number;
};

function buildSegmentTimeline(script: ModuleScript): SegmentTimelineEntry[] {
  const segments = parseStraightDriveSegments(script.commands);

  if (segments === null) {
    throw new Error("Script must include valid sequential left/right straight-drive segments");
  }

  let cursorMs = 0;
  return segments.map((segment) => {
    const entry = {
      startMs: cursorMs,
      endMs: cursorMs + segment.durationMs,
      speed: segment.speed,
    };
    cursorMs = entry.endMs;
    return entry;
  });
}

function findActiveSegment(
  timeline: readonly SegmentTimelineEntry[],
  timeMs: number,
): SegmentTimelineEntry | null {
  for (const segment of timeline) {
    if (timeMs >= segment.startMs && timeMs < segment.endMs) {
      return segment;
    }
  }

  return null;
}

/** Returns normalized motor outputs active at `timeMs` for sequential straight-drive segments. */
export function getActiveMotorSpeeds(
  robot: RobotDefinition,
  script: ModuleScript,
  timeMs: number,
): ActiveMotorSpeeds {
  const leftMotor = getMotorModule(robot, "left_motor");
  const rightMotor = getMotorModule(robot, "right_motor");
  const timeline = buildSegmentTimeline(script);
  const activeSegment = findActiveSegment(timeline, timeMs);

  if (activeSegment === null) {
    return { leftMotorSpeed: 0, rightMotorSpeed: 0 };
  }

  return {
    leftMotorSpeed: clampMotorSpeed(activeSegment.speed, leftMotor.maxSpeed),
    rightMotorSpeed: clampMotorSpeed(activeSegment.speed, rightMotor.maxSpeed),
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
