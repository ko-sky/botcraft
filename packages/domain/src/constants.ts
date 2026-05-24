/** Stable identifier for the MVP two-wheel car robot. */
export const ROBOT_ID_SIMPLE_CAR_V1 = "simple_car_v1" as const;

/** Stable identifier for the MVP drive-10m mission fixture. */
export const MISSION_ID_DRIVE_10M = "drive_10m" as const;

/** Default simulation tick interval (ms) — aligned with simulation-assumptions.md. */
export const DEFAULT_TICK_MS = 16;

/** Default telemetry sampling interval (ms). */
export const DEFAULT_TELEMETRY_INTERVAL_MS = 16;

/** Safety cap for a single simulation run (ms). */
export const DEFAULT_MAX_DURATION_MS = 120_000;

/** Default success tolerance band (meters) for MVP drive-distance missions. */
export const DEFAULT_MISSION_TOLERANCE_METERS = 0.2;

/** Default 2D lab world identifier (EPIC-10 Stream D). */
export const DEFAULT_WORLD2D_ID = "mvp_lab_flat" as const;

/** Default flat lab bounds — no obstacles. */
export const DEFAULT_WORLD2D_WIDTH_METERS = 50;

export const DEFAULT_WORLD2D_HEIGHT_METERS = 50;

export const DEFAULT_WORLD2D_ORIGIN = { x: 0, y: 0 } as const;
