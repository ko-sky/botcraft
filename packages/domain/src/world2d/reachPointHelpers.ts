import {
  DEFAULT_MISSION_TOLERANCE_METERS,
  DEFAULT_WORLD2D_HEIGHT_METERS,
  DEFAULT_WORLD2D_ID,
  DEFAULT_WORLD2D_ORIGIN,
  DEFAULT_WORLD2D_WIDTH_METERS,
} from "../constants.js";
import type { DriveDistanceMissionIntent, ReachPointMissionIntent } from "../schemas/mission.js";
import type { PathResult2D } from "../schemas/pathResult2d.js";
import type { ReachPointOutcome } from "../schemas/reachPointOutcome.js";
import type { Pose2D, TargetPoint, World2D } from "../schemas/world2d.js";

/** Origin-facing start pose for MVP lab sessions. */
export function defaultStartPose(): Pose2D {
  return { x: 0, y: 0, headingRad: 0 };
}

/** Default flat 2D world bounds for target-point missions. */
export function defaultWorld2D(): World2D {
  return {
    worldId: DEFAULT_WORLD2D_ID,
    widthMeters: DEFAULT_WORLD2D_WIDTH_METERS,
    heightMeters: DEFAULT_WORLD2D_HEIGHT_METERS,
    origin: { ...DEFAULT_WORLD2D_ORIGIN },
  };
}

export function resolveMissionStartPose(intent: ReachPointMissionIntent): Pose2D {
  return intent.startPose ?? defaultStartPose();
}

export function euclideanDistance2d(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

export function distanceToTarget(from: Pose2D, target: TargetPoint): number {
  return euclideanDistance2d(from, target);
}

export function isWithinSuccessRadius(
  distanceToTargetMeters: number,
  toleranceMeters: number,
): boolean {
  return distanceToTargetMeters <= toleranceMeters;
}

export function headingRadToTarget(from: Pose2D, target: TargetPoint): number {
  return Math.atan2(target.y - from.y, target.x - from.x);
}

export function isTargetWithinWorldBounds(target: TargetPoint, world: World2D): boolean {
  const minX = world.origin.x;
  const minY = world.origin.y;
  const maxX = world.origin.x + world.widthMeters;
  const maxY = world.origin.y + world.heightMeters;

  return target.x >= minX && target.x <= maxX && target.y >= minY && target.y <= maxY;
}

export function buildReachPointMissionIntent(params: {
  target: TargetPoint;
  startPose?: Pose2D;
  toleranceMeters?: number;
}): ReachPointMissionIntent {
  return {
    type: "reach_point_2d",
    target: params.target,
    ...(params.startPose !== undefined ? { startPose: params.startPose } : {}),
    toleranceMeters: params.toleranceMeters ?? DEFAULT_MISSION_TOLERANCE_METERS,
  };
}

/**
 * Maps a forward/backward drive-distance mission to an equivalent target point
 * along the start heading — e.g. drive 10 m forward → target (10, 0) from origin.
 */
export function driveDistanceIntentToReachPointIntent(
  intent: DriveDistanceMissionIntent,
  startPose: Pose2D = defaultStartPose(),
): ReachPointMissionIntent {
  const signedDistance =
    intent.direction === "forward" ? intent.distanceMeters : -intent.distanceMeters;

  return buildReachPointMissionIntent({
    target: {
      x: startPose.x + Math.cos(startPose.headingRad) * signedDistance,
      y: startPose.y + Math.sin(startPose.headingRad) * signedDistance,
    },
    startPose,
    toleranceMeters: intent.toleranceMeters,
  });
}

/** Naive direct path: rotate in place to face target, then straight drive. */
export function buildDirectPathResult(intent: ReachPointMissionIntent): PathResult2D {
  const startPose = resolveMissionStartPose(intent);
  const distanceToTargetMeters = distanceToTarget(startPose, intent.target);
  const targetHeadingRad = headingRadToTarget(startPose, intent.target);
  const headingDeltaRad = normalizeAngleRad(targetHeadingRad - startPose.headingRad);

  const segments: PathResult2D["segments"] = [];

  if (Math.abs(headingDeltaRad) > 1e-6) {
    segments.push({
      kind: "rotate_in_place",
      headingRad: targetHeadingRad,
    });
  }

  segments.push({
    kind: "straight_drive",
    distanceMeters: distanceToTargetMeters,
  });

  return {
    kind: "direct_path",
    startPose,
    target: intent.target,
    segments,
    totalDistanceMeters: distanceToTargetMeters,
    distanceToTargetMeters,
  };
}

export function evaluateReachPointOutcome(
  finalPose: Pose2D,
  intent: ReachPointMissionIntent,
): ReachPointOutcome {
  const distanceToTargetMeters = distanceToTarget(finalPose, intent.target);
  const withinSuccessRadius = isWithinSuccessRadius(distanceToTargetMeters, intent.toleranceMeters);
  const signedDistanceErrorMeters = distanceToTargetMeters - intent.toleranceMeters;

  return {
    distanceToTargetMeters,
    withinSuccessRadius,
    absoluteDistanceErrorMeters: Math.max(0, signedDistanceErrorMeters),
    signedDistanceErrorMeters,
  };
}

function normalizeAngleRad(angleRad: number): number {
  let normalized = angleRad;

  while (normalized > Math.PI) {
    normalized -= 2 * Math.PI;
  }

  while (normalized < -Math.PI) {
    normalized += 2 * Math.PI;
  }

  return normalized;
}
