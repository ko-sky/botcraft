import type { AiTargetPoint } from "../contracts/aiApi.js";

/** Derive a drive-distance mission string from a 2D target (MVP — straight-line distance). */
export function resolveProductMissionText(params: {
  missionText: string;
  targetPoint?: AiTargetPoint;
}): string {
  if (params.targetPoint === undefined) {
    return params.missionText.trim();
  }

  const distanceMeters =
    Math.round(Math.hypot(params.targetPoint.x, params.targetPoint.y) * 100) / 100;

  if (distanceMeters < 0.01) {
    return params.missionText.trim() || "drive 0 meters";
  }

  return `drive ${distanceMeters} meters`;
}
