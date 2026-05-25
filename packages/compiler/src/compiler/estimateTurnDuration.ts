import type { RobotDefinition } from "@modubot/domain";

/** Wheel revolutions per second at normalized motor speed 1.0 — aligned with @modubot/sim kinematics. */
const FULL_MOTOR_REVOLUTIONS_PER_SECOND = 1.0;

function computeMaxCenterLinearSpeedMps(robot: RobotDefinition): number {
  const wheelLinearAtFull =
    FULL_MOTOR_REVOLUTIONS_PER_SECOND * 2 * Math.PI * robot.physics.wheelRadiusMeters;
  const frictionScale = 1 - robot.physics.frictionCoefficient;
  return wheelLinearAtFull * frictionScale;
}

function computeAngularVelocityRadPerSec(
  robot: RobotDefinition,
  leftMotorSpeed: number,
  rightMotorSpeed: number,
): number {
  const maxCenter = computeMaxCenterLinearSpeedMps(robot);
  const leftLinear = leftMotorSpeed * maxCenter;
  const rightLinear = rightMotorSpeed * maxCenter;

  return (rightLinear - leftLinear) / robot.physics.widthMeters;
}

/** Estimates turn phase duration from robot kinematics and requested turn angle. */
export function estimateTurnDurationMs(params: {
  turnAngleRad: number;
  robot: RobotDefinition;
  motorSpeed: number;
}): number {
  const speed = params.motorSpeed;
  const angularVelocity = Math.abs(computeAngularVelocityRadPerSec(params.robot, -speed, speed));

  if (angularVelocity < 1e-9) {
    return 1;
  }

  return Math.max(1, Math.round((Math.abs(params.turnAngleRad) / angularVelocity) * 1000));
}
