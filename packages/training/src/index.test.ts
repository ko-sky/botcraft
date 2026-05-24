import { describe, expect, it } from "vitest";

import { TRAINING_PACKAGE_READY } from "./index.js";
import {
  buildInstructionSessionView,
  computeTrainingScore,
  defaultInstructionPatchStrategy,
  deriveTrainingMetrics,
  patchModuleScriptFromMetrics,
  runTrainingLoop,
  selectBestRun,
  toInstructionCandidate,
} from "./index.js";

describe("@modubot/training package exports", () => {
  it("exports readiness marker", () => {
    expect(TRAINING_PACKAGE_READY).toBe(true);
  });

  it("exports scoring and best-run helpers from the package root", () => {
    expect(typeof computeTrainingScore).toBe("function");
    expect(typeof deriveTrainingMetrics).toBe("function");
    expect(typeof selectBestRun).toBe("function");
    expect(typeof patchModuleScriptFromMetrics).toBe("function");
    expect(typeof runTrainingLoop).toBe("function");
    expect(typeof toInstructionCandidate).toBe("function");
    expect(typeof buildInstructionSessionView).toBe("function");
    expect(typeof defaultInstructionPatchStrategy.proposePatch).toBe("function");
  });
});
