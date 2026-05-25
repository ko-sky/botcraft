import {
  DEFAULT_MISSION_TOLERANCE_METERS,
  DEFAULT_WORLD2D_HEIGHT_METERS,
  DEFAULT_WORLD2D_WIDTH_METERS,
  computeReachPointPlan,
  defaultStartPose,
  buildReachPointMissionIntent,
  normalizeAngleRad,
  type TargetPoint,
} from "@modubot/domain";

export const MISSION_MAP_WIDTH_M = DEFAULT_WORLD2D_WIDTH_METERS;
export const MISSION_MAP_HEIGHT_M = DEFAULT_WORLD2D_HEIGHT_METERS;
export const MISSION_MAP_SUCCESS_RADIUS_M = DEFAULT_MISSION_TOLERANCE_METERS;
export const MISSION_MAP_START = defaultStartPose();

export type MapTargetPoint = Pick<TargetPoint, "x" | "y">;

export function derivePlannedMissionCopy(target: MapTargetPoint): string {
  const plan = computeReachPointPlan(
    buildReachPointMissionIntent({
      target,
      startPose: MISSION_MAP_START,
    }),
  );

  const driveLabel = plan.driveDistanceMeters.toFixed(2);

  if (!plan.requiresTurn) {
    return `Planned mission: drive ${driveLabel} m`;
  }

  const turnDegrees = Math.abs((normalizeAngleRad(plan.turnAngleRad) * 180) / Math.PI).toFixed(1);
  return `Planned mission: turn ${turnDegrees}° → drive ${driveLabel} m`;
}

/** @deprecated Use {@link derivePlannedMissionCopy}. */
export function deriveMissionTextFromTarget(target: MapTargetPoint): string {
  return derivePlannedMissionCopy(target);
}

/** World coordinates (y up) → SVG coordinates (y down). */
export function worldToSvg(x: number, y: number): { x: number; y: number } {
  return {
    x,
    y: MISSION_MAP_HEIGHT_M - y,
  };
}

export function svgToWorld(svgX: number, svgY: number): MapTargetPoint {
  return {
    x: clamp(svgX, 0, MISSION_MAP_WIDTH_M),
    y: clamp(MISSION_MAP_HEIGHT_M - svgY, 0, MISSION_MAP_HEIGHT_M),
  };
}

export function formatTargetCoordinates(target: MapTargetPoint): string {
  return `(${target.x.toFixed(2)}, ${target.y.toFixed(2)}) m`;
}

export function formatStartPoseLabel(): string {
  const headingDegrees = ((MISSION_MAP_START.headingRad * 180) / Math.PI).toFixed(0);
  return `(${MISSION_MAP_START.x.toFixed(0)}, ${MISSION_MAP_START.y.toFixed(0)}) m · heading ${headingDegrees}°`;
}

export function distanceToTargetMeters(target: MapTargetPoint): number {
  const start = MISSION_MAP_START;
  return Math.hypot(target.x - start.x, target.y - start.y);
}

export function computeReachPointPlanForTarget(target: MapTargetPoint) {
  return computeReachPointPlan(
    buildReachPointMissionIntent({
      target,
      startPose: MISSION_MAP_START,
    }),
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
