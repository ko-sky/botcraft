import {
  DEFAULT_MISSION_TOLERANCE_METERS,
  DEFAULT_WORLD2D_HEIGHT_METERS,
  DEFAULT_WORLD2D_WIDTH_METERS,
  defaultStartPose,
  type TargetPoint,
} from "@modubot/domain";

export const MISSION_MAP_WIDTH_M = DEFAULT_WORLD2D_WIDTH_METERS;
export const MISSION_MAP_HEIGHT_M = DEFAULT_WORLD2D_HEIGHT_METERS;
export const MISSION_MAP_SUCCESS_RADIUS_M = DEFAULT_MISSION_TOLERANCE_METERS;
export const MISSION_MAP_START = defaultStartPose();

export type MapTargetPoint = Pick<TargetPoint, "x" | "y">;

export function deriveMissionTextFromTarget(target: MapTargetPoint): string {
  const distanceMeters = Math.round(Math.hypot(target.x, target.y) * 100) / 100;

  if (distanceMeters < 0.01) {
    return "drive 0 meters";
  }

  return `drive ${distanceMeters} meters`;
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

export function distanceToTargetMeters(target: MapTargetPoint): number {
  const start = MISSION_MAP_START;
  return Math.hypot(target.x - start.x, target.y - start.y);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
