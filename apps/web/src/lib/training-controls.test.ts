import { describe, expect, it } from "vitest";

import {
  coerceTrainingBatchSize,
  coerceTrainingBudget,
  sanitizeTrainingNumberInput,
} from "./training-controls";

describe("training-controls", () => {
  it("sanitizes leading zeros before clamping", () => {
    expect(sanitizeTrainingNumberInput("010", { min: 1, max: 300, fallback: 100 })).toBe(10);
  });

  it("falls back for empty numeric input", () => {
    expect(sanitizeTrainingNumberInput("", { min: 1, max: 300, fallback: 100 })).toBe(100);
  });

  it("clamps numeric input", () => {
    expect(sanitizeTrainingNumberInput("999", { min: 1, max: 300, fallback: 100 })).toBe(300);
  });

  it("coerces budget and batch controls to supported values", () => {
    expect(coerceTrainingBudget(75)).toBe(100);
    expect(coerceTrainingBatchSize(18)).toBe(20);
  });
});
