import type { RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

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

/** Returns normalized motor outputs active at `timeMs` (0 after command duration ends). */
export function getActiveMotorSpeeds(
  robot: RobotDefinition,
  script: ModuleScript,
  timeMs: number,
): ActiveMotorSpeeds {
  const leftMotor = getMotorModule(robot, "left_motor");
  const rightMotor = getMotorModule(robot, "right_motor");

  const leftCommand = script.commands.find((command) => command.moduleId === "left_motor");
  const rightCommand = script.commands.find((command) => command.moduleId === "right_motor");

  if (!leftCommand || !rightCommand) {
    throw new Error("Script must include left_motor and right_motor ROTATE commands");
  }

  const leftActive = timeMs < leftCommand.durationMs;
  const rightActive = timeMs < rightCommand.durationMs;

  return {
    leftMotorSpeed: leftActive ? clampMotorSpeed(leftCommand.speed, leftMotor.maxSpeed) : 0,
    rightMotorSpeed: rightActive ? clampMotorSpeed(rightCommand.speed, rightMotor.maxSpeed) : 0,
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
