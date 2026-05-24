import { describe, expect, it } from "vitest";

import {
  describeProductControllerEvidence,
  formatProductInstructionSource,
  formatProductRecoveryBadge,
  formatProductSafetyGuardAction,
  resolveProductControllerStatus,
} from "./product-ai-formatters";
import type { LocalAiCompatibility } from "./training-api";

describe("product-ai-formatters", () => {
  it("maps internal heuristic patch source to safety recovery label", () => {
    expect(formatProductInstructionSource("heuristic_optimizer")).toBe("Safety recovery");
    expect(formatProductInstructionSource("ai_controller")).toBe("AI controller");
  });

  it("formats recovery badge copy", () => {
    expect(formatProductRecoveryBadge(false)).toBeNull();
    expect(formatProductRecoveryBadge(true)).toBe("Safety recovery applied");
    expect(formatProductRecoveryBadge(true, "Custom recovery")).toBe("Custom recovery");
  });

  it("describes controller evidence without heuristic mode labels", () => {
    const fallback: LocalAiCompatibility = {
      enabled: true,
      available: false,
      reason: "unavailable",
      usedFallback: true,
    };

    expect(describeProductControllerEvidence(fallback)).toContain("safety recovery");
    expect(describeProductControllerEvidence(fallback)).not.toContain("Heuristic");
  });

  it("resolves controller status from session context", () => {
    expect(resolveProductControllerStatus({ controllerUnavailableError: true }).label).toBe(
      "AI controller unavailable",
    );
    expect(resolveProductControllerStatus({ hasSuccessfulRun: true }).tone).toBe("success");
  });

  it("formats safety guard actions for product UI", () => {
    expect(formatProductSafetyGuardAction("fallback_to_heuristic")).toContain("Safety recovery");
  });
});
