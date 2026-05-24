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

export function inferRunPatchNote(
  run: TrainingRunRecord,
  previousRun: TrainingRunRecord | undefined,
): string {
  if (run.runIndex === 0) {
    return "Baseline compile — first simulation, no patch yet.";
  }

  if (previousRun === undefined) {
    return run.reason ?? "—";
  }

  const previousDuration = previousRun.script.commands[0]?.durationMs ?? 0;
  const currentDuration = run.script.commands[0]?.durationMs ?? 0;

  if (currentDuration === previousDuration) {
    return run.reason ?? "Same motor duration as previous run.";
  }

  const percent = Math.round(Math.abs(currentDuration / previousDuration - 1) * 100);

  if (currentDuration > previousDuration) {
    return `Undershoot patch: motor duration increased by ${percent}%.`;
  }

  return `Overshoot patch: motor duration decreased by ${percent}%.`;
}

export function formatStopReason(reason: TrainingRunSuccessData["stopReason"]): string {
  switch (reason) {
    case "success":
      return "Mission success inside tolerance band";
    case "max_runs_reached":
      return "Maximum training runs reached";
    case "patch_rejected":
      return "Patch rejected by DSL validation";
    case "no_improvement":
      return "No further improvement possible";
    case "simulation_error":
      return "Training stopped due to simulation error";
  }
}
