import { EPIC08_SAFETY_INVARIANTS } from "./epic08SafetyAnchor.js";

/**
 * EPIC-09 Stream H — frozen safety invariants after self-learning integration.
 * Update only when safety contracts intentionally change.
 */
export const EPIC09_SAFETY_INVARIANTS = {
  ...EPIC08_SAFETY_INVARIANTS,
  /** Controller proposals must remain InstructionPatch-shaped — never executable scripts. */
  forbiddenProposalKeys: ["script", "commands", "executable", "moduleScript"] as const,
  /** Patch scale bounds enforced by controller + DSL (must match training constants). */
  patchScaleMin: 0.5,
  patchScaleMax: 4.0,
  /** Learning train failure must not change HTTP success for completed training runs. */
  trainFailureHttpStatus: 200,
  /** Default docker smoke must not require controller (baseline web+api). */
  defaultSmokeScript: "infra/docker-smoke.sh",
  learningSmokeScript: "infra/docker-smoke-learning.sh",
  aiLabSmokeScript: "infra/docker-smoke-ai-lab.sh",
} as const;
