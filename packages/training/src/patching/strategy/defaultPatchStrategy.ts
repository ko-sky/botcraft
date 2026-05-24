import { driveDistanceDurationPatchStrategy } from "./driveDistanceDurationPatchStrategy.js";
import type { InstructionPatchStrategy } from "./types.js";

/** Default patch strategy — EPIC-07 drive-distance motor duration heuristic. */
export const defaultInstructionPatchStrategy: InstructionPatchStrategy =
  driveDistanceDurationPatchStrategy;
