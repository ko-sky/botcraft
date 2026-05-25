import { isReachPointMissionIntent, type MissionIntent } from "@modubot/domain";

import { defaultInstructionPatchStrategy } from "./defaultPatchStrategy.js";
import { reachPointPhasePatchStrategy } from "./reachPointPhasePatchStrategy.js";
import type { InstructionPatchStrategy } from "./types.js";

/** Selects the default patch strategy for a mission intent type. */
export function resolvePatchStrategyForIntent(intent: MissionIntent): InstructionPatchStrategy {
  if (isReachPointMissionIntent(intent)) {
    return reachPointPhasePatchStrategy;
  }

  return defaultInstructionPatchStrategy;
}
