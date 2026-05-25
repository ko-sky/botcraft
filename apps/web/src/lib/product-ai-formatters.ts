import type { LocalAiCompatibility } from "./training-api";

export type ProductControllerStatus = {
  label: string;
  tone: "success" | "warning" | "neutral";
};

/** User-facing instruction update source — never exposes heuristic as a selectable mode. */
export function formatProductInstructionSource(source: string): string {
  switch (source) {
    case "ai_controller":
      return "AI controller";
    case "heuristic_optimizer":
      return "Safety recovery";
    case "physical_bracket_recovery":
      return "Safety recovery (bracket)";
    case "phase_recovery":
      return "Phase recovery";
    case "initial_compiler":
      return "Initial compile";
    case "manual_correction":
      return "Manual correction";
    default:
      return source.replaceAll("_", " ");
  }
}

export function formatProductRecoveryBadge(applied: boolean, label?: string): string | null {
  if (!applied) {
    return null;
  }

  return label ?? "Safety recovery applied";
}

export function describeProductControllerEvidence(localAi: LocalAiCompatibility): string {
  if (!localAi.enabled) {
    return "AI controller not configured for this session.";
  }

  if (localAi.available) {
    const version =
      localAi.controllerVersion !== undefined ? ` (${localAi.controllerVersion})` : "";
    return `AI controller available${version}.`;
  }

  if ("usedFallback" in localAi && localAi.usedFallback) {
    return "AI controller unavailable — internal safety recovery was used.";
  }

  return "AI controller unavailable.";
}

export function resolveProductControllerStatus(params: {
  hasSuccessfulRun?: boolean;
  hasSuccessfulTrain?: boolean;
  localAi?: LocalAiCompatibility;
  controllerUnavailableError?: boolean;
}): ProductControllerStatus {
  if (params.controllerUnavailableError) {
    return { label: "AI controller unavailable", tone: "warning" };
  }

  if (params.localAi !== undefined) {
    if (params.localAi.enabled && params.localAi.available) {
      return { label: "AI controller available", tone: "success" };
    }

    if (params.localAi.enabled && !params.localAi.available) {
      return { label: "AI controller unavailable", tone: "warning" };
    }
  }

  if (params.hasSuccessfulRun || params.hasSuccessfulTrain) {
    return { label: "AI controller available", tone: "success" };
  }

  return { label: "Run or Train to verify controller", tone: "neutral" };
}

export function formatProductSafetyGuardAction(
  action: "fallback_to_heuristic" | "rejected" | "clamped",
): string {
  switch (action) {
    case "fallback_to_heuristic":
      return "Safety recovery — instruction adjusted internally";
    case "rejected":
      return "Safety guard rejected unsafe proposal";
    case "clamped":
      return "Safety guard clamped proposal bounds";
  }
}
