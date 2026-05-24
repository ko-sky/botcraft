import type { ModuleScriptSummary } from "./product-api";
import type { TrainingRunRecord, TrainingRunSuccessData } from "./training-api";

export function prettyPrintModuleScript(script: ModuleScriptSummary): string {
  return script.commands
    .map(
      (command) =>
        `${command.moduleId}.rotate(speed=${command.speed}, durationMs=${command.durationMs})`,
    )
    .join("\n");
}

export function formatPatchSource(
  source: TrainingRunSuccessData["trainingStrategy"]["patchSource"],
): string {
  switch (source) {
    case "heuristic_optimizer":
      return "Heuristic optimizer";
    case "ai_controller":
      return "AI controller";
    case "initial_compiler":
      return "Initial compiler";
    case "manual_correction":
      return "Manual correction";
  }
}

export function buildScriptCommandDiff(
  initial: ModuleScriptSummary,
  best: ModuleScriptSummary,
): string {
  const lines: string[] = [];

  for (let index = 0; index < Math.max(initial.commands.length, best.commands.length); index += 1) {
    const before = initial.commands[index];
    const after = best.commands[index];

    if (before === undefined || after === undefined) {
      lines.push(`commands[${index}]: structure changed`);
      continue;
    }

    const durationChanged = before.durationMs !== after.durationMs;
    const speedChanged = before.speed !== after.speed;

    if (!durationChanged && !speedChanged) {
      lines.push(`${after.moduleId}: unchanged`);
      continue;
    }

    const parts: string[] = [];

    if (durationChanged) {
      parts.push(`durationMs ${before.durationMs} → ${after.durationMs}`);
    }

    if (speedChanged) {
      parts.push(`speed ${before.speed} → ${after.speed}`);
    }

    lines.push(`${after.moduleId}: ${parts.join(", ")}`);
  }

  return lines.join("\n");
}

/** Fallback when API patch rationale is unavailable for a run row. */
export function inferRunPatchNote(
  run: TrainingRunRecord,
  previousRun: TrainingRunRecord | undefined,
): string {
  if (run.runIndex === 0) {
    return "Initial instruction from compiler — first simulation, no patch yet.";
  }

  if (previousRun === undefined) {
    return run.reason ?? "—";
  }

  const previousDuration = previousRun.script.commands[0]?.durationMs ?? 0;
  const currentDuration = run.script.commands[0]?.durationMs ?? 0;

  if (currentDuration === previousDuration) {
    return run.reason ?? "Same instruction as previous run — no module-level change.";
  }

  const percent = Math.round(Math.abs(currentDuration / previousDuration - 1) * 100);

  if (currentDuration > previousDuration) {
    return `Undershoot update: motor duration increased by ${percent}%.`;
  }

  return `Overshoot update: motor duration decreased by ${percent}%.`;
}

/** Prefer API instruction patch rationale; fall back to inferred script diff note. */
export function resolveRunInstructionUpdateReason(
  run: TrainingRunRecord,
  previousRun: TrainingRunRecord | undefined,
  appliedPatch?: TrainingRunSuccessData["appliedInstructionPatches"][number],
): string {
  if (run.runIndex === 0) {
    return "Initial instruction from compiler — first simulation, no patch yet.";
  }

  if (appliedPatch !== undefined) {
    return appliedPatch.rationale;
  }

  return inferRunPatchNote(run, previousRun);
}

export function formatStopReason(reason: TrainingRunSuccessData["stopReason"]): string {
  switch (reason) {
    case "success":
      return "Mission success inside tolerance band";
    case "max_runs_reached":
      return "Maximum training runs reached";
    case "patch_rejected":
      return "Instruction patch rejected by DSL validation";
    case "no_improvement":
      return "No further improvement possible";
    case "simulation_error":
      return "Training stopped due to simulation error";
  }
}
