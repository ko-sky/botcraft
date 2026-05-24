"use client";

import { formatDurationMs, formatMeters, formatSignedMeters } from "../lib/formatters";
import {
  buildScriptCommandDiff,
  formatStopReason,
  inferRunPatchNote,
  prettyPrintModuleScript,
} from "../lib/script-diff";
import type { TrainingRunSuccessData } from "../lib/training-api";

type TrainingResultsPanelProps = {
  data: TrainingRunSuccessData;
};

export function TrainingResultsPanel({ data }: TrainingResultsPanelProps) {
  const bestRunRecord =
    data.bestRun !== null ? data.runs.find((run) => run.runId === data.bestRun?.runId) : undefined;

  const bestScript = data.bestScript ?? data.initialScript;
  const scriptDiff =
    data.bestScript !== null
      ? buildScriptCommandDiff(data.initialScript, data.bestScript)
      : "No script change — best run used the initial compile.";

  return (
    <>
      <section className="panel panel--runtime-training-summary">
        <h2 className="panel__title">Training Summary</h2>
        <p className="domain-notice">
          The optimizer did not magically solve the mission. It ran simulations, measured
          undershoot, patched motor duration, re-ran, and kept the best physical result.
        </p>
        <div className="runtime-banner-row">
          <span
            className={`runtime-badge ${
              data.finalStatus === "completed" ? "runtime-badge--success" : "runtime-badge--warning"
            }`}
          >
            Session: {data.finalStatus}
          </span>
          <span className="runtime-badge runtime-badge--neutral">
            Stop: {formatStopReason(data.stopReason)}
          </span>
          {data.improvementSummary.reachedTarget ? (
            <span className="runtime-badge runtime-badge--success">Target reached</span>
          ) : (
            <span className="runtime-badge runtime-badge--warning">Target not reached</span>
          )}
        </div>
        <p className="panel__body panel__body--muted">{data.stopMessage}</p>
        <dl className="baseline-summary">
          <div className="baseline-summary__row">
            <dt>Session</dt>
            <dd className="mono-inline">{data.sessionId}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Runs</dt>
            <dd>{data.improvementSummary.runCount}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Target</dt>
            <dd>{formatMeters(data.targetDistanceMeters, 1)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Initial actual</dt>
            <dd>{formatMeters(data.initialActualDistanceMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Best actual</dt>
            <dd>{formatMeters(data.bestActualDistanceMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Initial |error|</dt>
            <dd>{formatMeters(data.improvementSummary.initialAbsoluteErrorMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Best |error|</dt>
            <dd>{formatMeters(data.improvementSummary.bestAbsoluteErrorMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Error reduction</dt>
            <dd>{formatMeters(data.improvementSummary.errorReductionMeters)}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Best signed error</dt>
            <dd>{formatSignedMeters(data.bestErrorMeters)}</dd>
          </div>
          {data.bestRun ? (
            <div className="baseline-summary__row">
              <dt>Best run</dt>
              <dd>
                #{data.bestRun.runIndex + 1}{" "}
                <span className="mono-inline">({data.bestRun.runId.slice(0, 8)}…)</span>
              </dd>
            </div>
          ) : null}
          {data.bestRun ? (
            <div className="baseline-summary__row">
              <dt>Selection</dt>
              <dd>{data.bestRun.selectionReason}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="panel panel--runtime-training-history">
        <h2 className="panel__title">Run History</h2>
        <p className="panel__body panel__body--muted">
          Each row is one simulation with the script version used at that step.
        </p>
        <div className="runtime-table-wrap">
          <table className="runtime-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Status</th>
                <th>Actual (m)</th>
                <th>Error (m)</th>
                <th>|error| (m)</th>
                <th>Score</th>
                <th>Duration</th>
                <th>Patch reason</th>
                <th>Best</th>
              </tr>
            </thead>
            <tbody>
              {data.runs.map((run, index) => {
                const previousRun = index > 0 ? data.runs[index - 1] : undefined;
                const isBest = data.bestRun?.runId === run.runId;

                return (
                  <tr key={run.runId} className={isBest ? "runtime-table__row--best" : undefined}>
                    <td>{run.runIndex + 1}</td>
                    <td>
                      <span
                        className={`runtime-badge ${
                          run.missionStatus === "success"
                            ? "runtime-badge--success"
                            : "runtime-badge--warning"
                        }`}
                      >
                        {run.missionStatus}
                      </span>
                    </td>
                    <td>{formatMeters(run.metrics.actualDistanceMeters)}</td>
                    <td>{formatSignedMeters(run.metrics.errorMeters)}</td>
                    <td>{formatMeters(run.metrics.absoluteDistanceErrorMeters)}</td>
                    <td className="mono-inline">{run.score.value.toLocaleString()}</td>
                    <td>{formatDurationMs(run.metrics.durationMs)}</td>
                    <td>{inferRunPatchNote(run, previousRun)}</td>
                    <td>{isBest ? "★ best" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel panel--runtime-training-best-script">
        <h2 className="panel__title">Best Script</h2>
        <p className="panel__body panel__body--muted">
          Initial compile vs best script after training patches.
        </p>
        <p className="panel__label">Initial pretty script</p>
        <pre className="code-block">{data.prettyScript}</pre>
        <p className="panel__label">Best pretty script</p>
        <pre className="code-block">{prettyPrintModuleScript(bestScript)}</pre>
        {bestRunRecord ? (
          <>
            <p className="panel__label">Best run motor command</p>
            <pre className="code-block code-block--compact">
              {JSON.stringify(bestRunRecord.script.commands, null, 2)}
            </pre>
          </>
        ) : null}
      </section>

      <section className="panel panel--runtime-training-diff">
        <h2 className="panel__title">Script Diff</h2>
        <p className="panel__body panel__body--muted">Initial → best parameter changes.</p>
        <pre className="code-block">{scriptDiff}</pre>
      </section>

      {bestRunRecord ? (
        <section className="panel panel--runtime-training-telemetry">
          <h2 className="panel__title">Telemetry Summary Preview</h2>
          <p className="panel__body panel__body--muted">
            Aggregates from the best run — not a live replay.
          </p>
          <dl className="baseline-summary">
            <div className="baseline-summary__row">
              <dt>Samples</dt>
              <dd>{bestRunRecord.telemetrySummary.sampleCount}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Duration</dt>
              <dd>{formatDurationMs(bestRunRecord.telemetrySummary.durationMs)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Final distance</dt>
              <dd>{formatMeters(bestRunRecord.telemetrySummary.finalDistanceMeters)}</dd>
            </div>
          </dl>
          {bestRunRecord.reason ? <p className="sample-reason">{bestRunRecord.reason}</p> : null}
        </section>
      ) : null}
    </>
  );
}
