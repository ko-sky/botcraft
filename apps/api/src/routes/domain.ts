import { drive10mMissionIntent, ROBOT_ID_SIMPLE_CAR_V1 } from "@modubot/domain";
import type { FastifyInstance } from "fastify";

export type MvpBaselineResponse = {
  robotId: typeof ROBOT_ID_SIMPLE_CAR_V1;
  missionType: typeof drive10mMissionIntent.type;
  targetDistanceMeters: typeof drive10mMissionIntent.distanceMeters;
  toleranceMeters: typeof drive10mMissionIntent.toleranceMeters;
  simulation: {
    deterministic: true;
  };
};

export function buildMvpBaselineResponse(): MvpBaselineResponse {
  return {
    robotId: ROBOT_ID_SIMPLE_CAR_V1,
    missionType: drive10mMissionIntent.type,
    targetDistanceMeters: drive10mMissionIntent.distanceMeters,
    toleranceMeters: drive10mMissionIntent.toleranceMeters,
    simulation: {
      deterministic: true,
    },
  };
}

export async function registerDomainRoutes(app: FastifyInstance): Promise<void> {
  app.get("/domain/mvp", async () => buildMvpBaselineResponse());
}
