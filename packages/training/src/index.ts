/** Training package readiness marker — optimizer contracts in EPIC-07 Stream A+. */
export const TRAINING_PACKAGE_READY = true;

export * from "./constants.js";
export * from "./fixtures/drive10mBaseline.js";
export * from "./fixtures/simpleCarRobot.js";
export * from "./schemas/bestRunSelection.js";
export * from "./schemas/config.js";
export * from "./schemas/issues.js";
export * from "./schemas/loop.js";
export * from "./schemas/metrics.js";
export * from "./schemas/patch.js";
export * from "./schemas/run.js";
export * from "./schemas/score.js";
export * from "./schemas/session.js";
export * from "./schemas/telemetrySummary.js";
export * from "./patching/applyDurationPatch.js";
export * from "./patching/computeDurationScale.js";
export * from "./patching/constants.js";
export * from "./patching/patchModuleScript.js";
export * from "./loop/runTrainingLoop.js";
export * from "./loop/types.js";
export * from "./scoring/buildTrainingRun.js";
export * from "./scoring/compareScores.js";
export * from "./scoring/computeScore.js";
export * from "./scoring/deriveMetrics.js";
export * from "./scoring/selectBestRun.js";
export * from "./scoring/telemetrySummary.js";
