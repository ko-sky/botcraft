"use client";

import { summarizeInstructionPhases } from "../lib/instruction-phases";

import { formatDurationMs } from "../lib/formatters";
import type { ModuleScriptSummary } from "../lib/product-api";

type InstructionPhasesPanelProps = {
  script: ModuleScriptSummary;
  title?: string;
};

export function InstructionPhasesPanel({
  script,
  title = "Instruction phases",
}: InstructionPhasesPanelProps) {
  const summary = summarizeInstructionPhases(script.commands);

  if (summary === null) {
    return (
      <section className="panel panel--nested">
        <h3 className="panel__subtitle">{title}</h3>
        <p className="panel__body panel__body--muted">
          No differential turn/drive phases detected.
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel--nested">
      <h3 className="panel__subtitle">{title}</h3>
      <dl className="baseline-summary baseline-summary--compact">
        <div className="baseline-summary__row">
          <dt>Phases</dt>
          <dd>{summary.phaseCount}</dd>
        </div>
        {summary.turnDurationMs > 0 ? (
          <div className="baseline-summary__row">
            <dt>Differential turn</dt>
            <dd>{formatDurationMs(summary.turnDurationMs)}</dd>
          </div>
        ) : null}
        {summary.driveDurationMs > 0 ? (
          <div className="baseline-summary__row">
            <dt>Drive forward</dt>
            <dd>{formatDurationMs(summary.driveDurationMs)}</dd>
          </div>
        ) : null}
        <div className="baseline-summary__row">
          <dt>Total duration</dt>
          <dd>{formatDurationMs(summary.totalDurationMs)}</dd>
        </div>
      </dl>
      <ol className="phase-list">
        {summary.phases.map((phase) => (
          <li key={phase.index}>
            {phase.index + 1}. {phase.label} — {formatDurationMs(phase.durationMs)}
          </li>
        ))}
      </ol>
    </section>
  );
}
