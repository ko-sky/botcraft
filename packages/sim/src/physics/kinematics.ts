import type { RobotDefinition } from "@modubot/domain";

import { FULL_MOTOR_REVOLUTIONS_PER_SECOND } from "./constants.js";

/** Max center linear speed (m/s) when both motors run at module maxSpeed. */
export function computeMaxCenterLinearSpeedMps(robot: RobotDefinition): number {
  const wheelLinearAtFull =
    FULL_MOTOR_REVOLUTIONS_PER_SECOND * 2 * Math.PI * robot.physics.wheelRadiusMeters;
  const frictionScale = 1 - robot.physics.frictionCoefficient;
  return wheelLinearAtFull * frictionScale;
}

/** Center linear speed (m/s) from active motor speeds. */
export function computeCenterLinearSpeedMps(
  robot: RobotDefinition,
  leftMotorSpeed: number,
  rightMotorSpeed: number,
): number {
  const leftMotor = robot.modules.find(
    (module): module is Extract<(typeof robot.modules)[number], { type: "motor" }> =>
      module.type === "motor" && module.moduleId === "left_motor",
  );
  const rightMotor = robot.modules.find(
    (module): module is Extract<(typeof robot.modules)[number], { type: "motor" }> =>
      module.type === "motor" && module.moduleId === "right_motor",
  );

  if (!leftMotor || !rightMotor) {
    throw new Error("Robot is missing drive motors");
  }

  const leftNormalized = leftMotorSpeed / leftMotor.maxSpeed;
  const rightNormalized = rightMotorSpeed / rightMotor.maxSpeed;
  const averageNormalized = (leftNormalized + rightNormalized) / 2;

  return averageNormalized * computeMaxCenterLinearSpeedMps(robot);
}

/** Angular velocity (rad/s) from differential wheel speeds. */
export function computeAngularVelocityRadPerSec(
  robot: RobotDefinition,
  leftMotorSpeed: number,
  rightMotorSpeed: number,
): number {
  const leftMotor = robot.modules.find(
    (module): module is Extract<(typeof robot.modules)[number], { type: "motor" }> =>
      module.type === "motor" && module.moduleId === "left_motor",
  );
  const rightMotor = robot.modules.find(
    (module): module is Extract<(typeof robot.modules)[number], { type: "motor" }> =>
      module.type === "motor" && module.moduleId === "right_motor",
  );

  if (!leftMotor || !rightMotor) {
    throw new Error("Robot is missing drive motors");
  }

  const maxCenter = computeMaxCenterLinearSpeedMps(robot);
  const leftLinear = (leftMotorSpeed / leftMotor.maxSpeed) * maxCenter;
  const rightLinear = (rightMotorSpeed / rightMotor.maxSpeed) * maxCenter;

  return (rightLinear - leftLinear) / robot.physics.widthMeters;
}
