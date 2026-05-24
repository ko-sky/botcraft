import { MISSION_ID_DRIVE_10M, ROBOT_ID_SIMPLE_CAR_V1 } from "../constants.js";
import type { MissionDefinition } from "../schemas/mission.js";
import type { RobotDefinition } from "../schemas/robot.js";
import { defaultSimulationConfig } from "../schemas/simulation.js";
import type { WorldDefinition } from "../schemas/world.js";

export const simpleCarV1RobotDefinition = {
  robotId: ROBOT_ID_SIMPLE_CAR_V1,
  name: "Simple Two-Wheel Car",
  modules: [
    {
      moduleId: "left_motor",
      type: "motor",
      maxSpeed: 1.0,
      maxPower: 1.0,
    },
    {
      moduleId: "right_motor",
      type: "motor",
      maxSpeed: 1.0,
      maxPower: 1.0,
    },
    {
      moduleId: "battery",
      type: "battery",
      capacityWh: 100,
    },
  ],
  physics: {
    massKg: 1.2,
    widthMeters: 0.3,
    lengthMeters: 0.45,
    wheelRadiusMeters: 0.05,
    frictionCoefficient: 0.08,
  },
} satisfies RobotDefinition;

export const drive10mMissionIntent = {
  type: "drive_distance",
  direction: "forward",
  distanceMeters: 10,
  toleranceMeters: 0.2,
} as const;

export const drive10mMissionDefinition = {
  missionId: MISSION_ID_DRIVE_10M,
  sourceText: "Drive 10 meters",
  intent: drive10mMissionIntent,
} satisfies MissionDefinition;

export const drive10mWorldDefinition = {
  type: "flat_2d",
  startPosition: { x: 0, y: 0 },
  initialHeadingRad: 0,
  targets: [
    {
      type: "target_distance_line",
      axis: "x",
      distanceMeters: drive10mMissionIntent.distanceMeters,
      toleranceMeters: drive10mMissionIntent.toleranceMeters,
    },
  ],
} satisfies WorldDefinition;

export const drive10mSimulationConfig = defaultSimulationConfig;
