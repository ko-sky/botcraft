import {
  DEFAULT_MISSION_TOLERANCE_METERS,
  DEFAULT_WORLD2D_HEIGHT_METERS,
  DEFAULT_WORLD2D_ID,
  DEFAULT_WORLD2D_ORIGIN,
  DEFAULT_WORLD2D_WIDTH_METERS,
} from "../constants.js";
import type { DriveDistanceMissionIntent, ReachPointMissionIntent } from "../schemas/mission.js";
import type { PathResult2D } from "../schemas/pathResult2d.js";
import type { ReachPointAttemptMetrics } from "../schemas/reachPointAttemptMetrics.js";
import type { ReachPointOutcome } from "../schemas/reachPointOutcome.js";
import type { SimulationResult } from "../schemas/simulation.js";
import type { Pose2D, TargetPoint, World2D } from "../schemas/world2d.js";

/** Center of the default 50×50 m lab world — robot starts here in the 2D Mission Lab. */
export function centeredStartPose(world: World2D = defaultWorld2D()): Pose2D {
  return {
    x: world.origin.x + world.widthMeters / 2,
    y: world.origin.y + world.heightMeters / 2,
    headingRad: 0,
  };
}

/** Default start pose for 2D target-point missions (center of lab world). */
export function defaultStartPose(): Pose2D {
  return centeredStartPose();
}

export function normalizeAngleRad(angleRad: number): number {
  let normalized = angleRad;

  while (normalized > Math.PI) {
    normalized -= 2 * Math.PI;
  }

  while (normalized < -Math.PI) {
    normalized += 2 * Math.PI;
  }

  return normalized;
}

export type ReachPointPlan = {
  startPose: Pose2D;
  target: TargetPoint;
  desiredHeadingRad: number;
  turnAngleRad: number;
  driveDistanceMeters: number;
  requiresTurn: boolean;
  toleranceMeters: number;
};

/** Geometry for a reach-point mission — backend-owned, not learned by AI. */
export function computeReachPointPlan(intent: ReachPointMissionIntent): ReachPointPlan {
  const startPose = resolveMissionStartPose(intent);
  const desiredHeadingRad = headingRadToTarget(startPose, intent.target);
  const turnAngleRad = normalizeAngleRad(desiredHeadingRad - startPose.headingRad);
  const driveDistanceMeters = distanceToTarget(startPose, intent.target);

  return {
    startPose,
    target: intent.target,
    desiredHeadingRad,
    turnAngleRad,
    driveDistanceMeters,
    requiresTurn: Math.abs(turnAngleRad) > 1e-6,
    toleranceMeters: intent.toleranceMeters,
  };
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
  const plan = computeReachPointPlan(intent);

  const segments: PathResult2D["segments"] = [];

  if (plan.requiresTurn) {
    segments.push({
      kind: "rotate_in_place",
      headingRad: plan.desiredHeadingRad,
      turnAngleRad: plan.turnAngleRad,
    });
  }

  segments.push({
    kind: "straight_drive",
    distanceMeters: plan.driveDistanceMeters,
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

/** Signed progress along the planned drive axis from start toward target. */
export function computeAlongTrackProgressMeters(params: {
  startPose: Pose2D;
  finalPose: Pose2D;
  desiredHeadingRad: number;
}): number {
  const dx = params.finalPose.x - params.startPose.x;
  const dy = params.finalPose.y - params.startPose.y;

  return dx * Math.cos(params.desiredHeadingRad) + dy * Math.sin(params.desiredHeadingRad);
}

/** Lateral offset from the planned drive axis (positive = left of axis). */
export function computeCrossTrackErrorMeters(params: {
  startPose: Pose2D;
  finalPose: Pose2D;
  desiredHeadingRad: number;
}): number {
  const dx = params.finalPose.x - params.startPose.x;
  const dy = params.finalPose.y - params.startPose.y;

  return -dx * Math.sin(params.desiredHeadingRad) + dy * Math.cos(params.desiredHeadingRad);
}

export function computeHeadingErrorRad(
  desiredHeadingRad: number,
  actualHeadingRad: number,
): number {
  return normalizeAngleRad(desiredHeadingRad - actualHeadingRad);
}

/** Full 2D attempt metrics from simulation outcome — backend-owned geometry. */
export function computeReachPointAttemptMetrics(
  intent: ReachPointMissionIntent,
  result: Pick<SimulationResult, "actualDistanceMeters" | "finalPose" | "distanceToTargetMeters">,
): ReachPointAttemptMetrics {
  const plan = computeReachPointPlan(intent);
  const finalPose = result.finalPose ?? {
    ...plan.startPose,
    headingRad: plan.startPose.headingRad,
  };
  const finalDistanceToTargetMeters =
    result.distanceToTargetMeters ?? distanceToTarget(finalPose, intent.target);

  return {
    startPose: plan.startPose,
    targetPoint: intent.target,
    desiredHeadingRad: plan.desiredHeadingRad,
    plannedTurnAngleRad: plan.turnAngleRad,
    actualFinalHeadingRad: finalPose.headingRad,
    headingErrorRad: computeHeadingErrorRad(plan.desiredHeadingRad, finalPose.headingRad),
    plannedDriveDistanceMeters: plan.driveDistanceMeters,
    travelledDistanceMeters: result.actualDistanceMeters,
    alongTrackProgressMeters: computeAlongTrackProgressMeters({
      startPose: plan.startPose,
      finalPose,
      desiredHeadingRad: plan.desiredHeadingRad,
    }),
    crossTrackErrorMeters: computeCrossTrackErrorMeters({
      startPose: plan.startPose,
      finalPose,
      desiredHeadingRad: plan.desiredHeadingRad,
    }),
    finalPosition: { x: finalPose.x, y: finalPose.y },
    finalDistanceToTargetMeters,
    successRadiusMeters: intent.toleranceMeters,
    targetReached: isWithinSuccessRadius(finalDistanceToTargetMeters, intent.toleranceMeters),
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
