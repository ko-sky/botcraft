import { simpleCarV1RobotDefinition, type RobotDefinition } from "@modubot/domain";

import { PRODUCT_DEFAULT_ROBOT_ID } from "../contracts/productApi.js";

/** Resolves the MVP robot definition for product routes. */
export function resolveMvpRobot(
  robotId: typeof PRODUCT_DEFAULT_ROBOT_ID | undefined,
): RobotDefinition {
  const resolvedId = robotId ?? PRODUCT_DEFAULT_ROBOT_ID;

  if (resolvedId !== PRODUCT_DEFAULT_ROBOT_ID) {
    throw new Error(`Unsupported robotId: ${resolvedId}`);
  }

  return simpleCarV1RobotDefinition;
}
