/**
 * Legacy debug panel for POST /ai/run regression detail.
 * Not mounted in the EPIC-10 product UI — use AttemptExplorer.
 */
"use client";

import { formatDurationMs, formatMeters, formatSignedMeters } from "../lib/formatters";
import type { AiRunSuccessData } from "../lib/ai-api";
import { StraightDriveSegmentationPanel } from "./StraightDriveSegmentationPanel";

type AiRunResultsPanelProps = {
  data: AiRunSuccessData;
};

export function AiRunResultsPanel({ data }: AiRunResultsPanelProps) {
  const attempt = data.attempt;

  return (
    <>
      <section className="panel panel--runtime-pipeline">
        <h2 className="panel__title">Run — AI Inference</h2>
        <div className="runtime-banner-row">
          <span className="runtime-badge runtime-badge--neutral">Mode: inference</span>
          <span
            className={`runtime-badge ${
              attempt.missionStatus === "success"
                ? "runtime-badge--success"
                : "runtime-badge--warning"
            }`}
          >
            Attempt: {attempt.missionStatus}
          </span>
          {data.safetyRecovery.applied ? (
            <span className="runtime-badge runtime-badge--warning">
              {data.safetyRecovery.label ?? "Safety recovery"}
            </span>
          ) : null}
          <span className="runtime-badge runtime-badge--success">No policy update</span>
        </div>
        <dl className="baseline-summary">
          <div className="baseline-summary__row">
            <dt>Policy before → after</dt>
            <dd>
              v{data.policy.before.policyVersion}
              {data.policy.before.checkpointId ? ` (${data.policy.before.checkpointId})` : ""} → v
              {data.policy.after.policyVersion}
            </dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Source mission</dt>
            <dd>{data.sourceText}</dd>
          </div>
        </dl>
      </section>

      <section className="panel panel--runtime-result">
        <h2 className="panel__title">Run — Attempt Result</h2>
        <dl className="baseline-summary">
          <div className="baseline-summary__row">
            <dt>Target distance</dt>
            <dd>{formatMeters(attempt.metrics.targetDistanceMeters, 1)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Actual</dt>
            <dd>{formatMeters(attempt.metrics.actualDistanceMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Error</dt>
            <dd>{formatSignedMeters(attempt.metrics.errorMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Duration</dt>
            <dd>{formatDurationMs(attempt.metrics.durationMs)}</dd>
          </div>
        </dl>
      </section>

      <section className="panel panel--runtime-script">
        <h2 className="panel__title">Run — Execution Script</h2>
        <StraightDriveSegmentationPanel script={data.executionScript} />
        <pre className="code-block">{data.compile.prettyScript}</pre>
      </section>
    </>
  );
}
