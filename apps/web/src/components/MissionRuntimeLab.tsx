"use client";

import { useState } from "react";

import {
  fetchMissionRun,
  MissionRunRequestError,
  type MissionRunSuccessData,
  type ProductErrorResponse,
} from "../lib/product-api";
import {
  formatDurationMs,
  formatMeters,
  formatPercent,
  formatSignedMeters,
} from "../lib/formatters";
import { formatDistanceMeters, formatToleranceMeters } from "../lib/domain-baseline";

const DEFAULT_MISSION_TEXT = "drive 10 meters";

type RunState =
  | { kind: "idle" }
  | { kind: "loading"; missionText: string }
  | { kind: "success"; data: MissionRunSuccessData; requestLabel: string }
  | { kind: "error"; missionText: string; error: ProductErrorResponse };

const TELEMETRY_PREVIEW_HEAD = 3;
const TELEMETRY_PREVIEW_TAIL = 2;

function pickTelemetryPreview(points: MissionRunSuccessData["simulation"]["result"]["telemetry"]) {
  if (points.length <= TELEMETRY_PREVIEW_HEAD + TELEMETRY_PREVIEW_TAIL) {
    return points;
  }

  return [...points.slice(0, TELEMETRY_PREVIEW_HEAD), ...points.slice(-TELEMETRY_PREVIEW_TAIL)];
}

function formatPhaseLabel(phase: string): string {
  return phase.charAt(0).toUpperCase() + phase.slice(1);
}

export function MissionRuntimeLab() {
  const [missionText, setMissionText] = useState(DEFAULT_MISSION_TEXT);
  const [runState, setRunState] = useState<RunState>({ kind: "idle" });

  const handleRunMission = async (): Promise<void> => {
    const trimmed = missionText.trim();

    if (trimmed.length === 0) {
      return;
    }

    setRunState({ kind: "loading", missionText: trimmed });

    try {
      const data = await fetchMissionRun({
        missionText: trimmed,
        includeTelemetry: true,
      });

      setRunState({
        kind: "success",
        data,
        requestLabel: trimmed,
      });
    } catch (error) {
      if (error instanceof MissionRunRequestError) {
        setRunState({
          kind: "error",
          missionText: trimmed,
          error: error.response,
        });
        return;
      }

      setRunState({
        kind: "error",
        missionText: trimmed,
        error: {
          ok: false,
          requestId: "client",
          error: {
            code: "NETWORK_ERROR",
            message: error instanceof Error ? error.message : "Failed to reach the API.",
          },
        },
      });
    }
  };

  const successData = runState.kind === "success" ? runState.data : undefined;
  const telemetryPreview =
    successData !== undefined
      ? pickTelemetryPreview(
          successData.simulation.telemetry ?? successData.simulation.result.telemetry,
        )
      : [];
  const trackTargetMeters = successData?.simulation.result.targetDistanceMeters ?? 10;
  const trackActualMeters = successData?.simulation.result.actualDistanceMeters ?? 0;
  const trackProgress = Math.min(Math.max(trackActualMeters / trackTargetMeters, 0), 1);

  return (
    <div className="runtime-lab">
      <section className="panel panel--runtime-mission">
        <h2 className="panel__title">Mission Input</h2>
        <p className="panel__body panel__body--muted">
          Enter a drive-distance command. The API runs parse → compile → validate → simulate.
        </p>
        <label className="runtime-field">
          <span className="runtime-field__label">Mission text</span>
          <textarea
            className="runtime-input"
            rows={3}
            value={missionText}
            onChange={(event) => setMissionText(event.target.value)}
            placeholder='e.g. "drive 10 meters" or "проедь 10 метров"'
            disabled={runState.kind === "loading"}
          />
        </label>
        <div className="runtime-actions">
          <button
            type="button"
            className="runtime-button runtime-button--primary"
            onClick={() => void handleRunMission()}
            disabled={runState.kind === "loading" || missionText.trim().length === 0}
          >
            {runState.kind === "loading" ? "Running mission…" : "Run mission"}
          </button>
        </div>
        {runState.kind === "loading" ? (
          <p className="runtime-status runtime-status--loading" aria-live="polite">
            Executing pipeline for <span className="mono-inline">{runState.missionText}</span>
          </p>
        ) : null}
      </section>

      <section className="panel panel--runtime-viewport">
        <h2 className="panel__title">Distance Snapshot</h2>
        {successData ? (
          <>
            <div className="runtime-track" aria-label="Distance snapshot">
              <div className="runtime-track__line" />
              <div
                className="runtime-track__target"
                aria-hidden="true"
                title={`Target ${formatMeters(trackTargetMeters, 1)}`}
              />
              <div
                className="runtime-track__car"
                style={{ left: `calc(1rem + ${trackProgress} * (100% - 5rem))` }}
                aria-hidden="true"
                title={`Actual ${formatMeters(trackActualMeters)}`}
              />
            </div>
            <dl className="baseline-summary baseline-summary--compact">
              <div className="baseline-summary__row">
                <dt>Target</dt>
                <dd>{formatMeters(successData.simulation.result.targetDistanceMeters, 1)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Actual</dt>
                <dd>{formatMeters(successData.simulation.result.actualDistanceMeters)}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="panel__body panel__body--muted">
            Run a mission to see target vs actual distance. Canvas replay arrives in EPIC-10.
          </p>
        )}
      </section>

      {runState.kind === "error" ? (
        <section className="panel panel--runtime-error">
          <h2 className="panel__title">Pipeline Error</h2>
          <div className="runtime-banner runtime-banner--error">
            <strong>{runState.error.error.code}</strong>
            {runState.error.error.phase ? (
              <span className="runtime-badge runtime-badge--error">
                phase: {runState.error.error.phase}
              </span>
            ) : null}
          </div>
          <p className="runtime-status">{runState.error.error.message}</p>
          {runState.error.error.issues && runState.error.error.issues.length > 0 ? (
            <ul className="runtime-issue-list">
              {runState.error.error.issues.map((issue) => (
                <li key={`${issue.code}-${issue.path ?? issue.message}`}>
                  <span className="mono-inline">{issue.code}</span> — {issue.message}
                  {issue.path ? ` (${issue.path})` : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {successData ? (
        <>
          <section className="panel panel--runtime-pipeline">
            <h2 className="panel__title">Pipeline Status</h2>
            <div className="runtime-banner-row">
              <span className="runtime-badge runtime-badge--success">Pipeline: completed</span>
              <span
                className={`runtime-badge ${
                  successData.pipeline.missionStatus === "success"
                    ? "runtime-badge--success"
                    : "runtime-badge--warning"
                }`}
              >
                Mission: {successData.pipeline.missionStatus}
              </span>
            </div>
            <p className="panel__body panel__body--muted">
              Pipeline success means every stage executed. Mission status reflects whether the
              simulated robot reached the target band.
            </p>
            <ul className="runtime-phase-list">
              {Object.entries(successData.pipeline.phases).map(([phase, status]) => (
                <li key={phase}>
                  <span>{formatPhaseLabel(phase)}</span>
                  <span className="runtime-badge runtime-badge--neutral">{status}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel panel--runtime-intent">
            <h2 className="panel__title">Parsed Intent</h2>
            <dl className="baseline-summary">
              <div className="baseline-summary__row">
                <dt>Source</dt>
                <dd>{successData.sourceText}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Type</dt>
                <dd>{successData.intent.type}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Direction</dt>
                <dd>{successData.intent.direction}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Distance</dt>
                <dd>{formatDistanceMeters(successData.intent.distanceMeters)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Tolerance</dt>
                <dd>{formatToleranceMeters(successData.intent.toleranceMeters)}</dd>
              </div>
            </dl>
          </section>

          <section className="panel panel--runtime-script">
            <h2 className="panel__title">Generated Module Script</h2>
            <p className="panel__label">Pretty script</p>
            <pre className="code-block">{successData.prettyScript}</pre>
            <p className="panel__label">Per-module commands</p>
            <pre className="code-block code-block--compact">
              {JSON.stringify(successData.script.commands, null, 2)}
            </pre>
            <p className="panel__body panel__body--muted">
              Strategy: <span className="mono-inline">{successData.strategy.id}</span>
            </p>
          </section>

          <section className="panel panel--runtime-result">
            <h2 className="panel__title">Simulation Result</h2>
            <dl className="baseline-summary">
              <div className="baseline-summary__row">
                <dt>Sim status</dt>
                <dd>{successData.simulation.result.status}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Target</dt>
                <dd>{formatMeters(successData.simulation.result.targetDistanceMeters, 1)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Actual</dt>
                <dd>{formatMeters(successData.simulation.result.actualDistanceMeters)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Error</dt>
                <dd>{formatSignedMeters(successData.simulation.result.errorMeters)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Duration</dt>
                <dd>{formatDurationMs(successData.simulation.result.durationMs)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Battery used</dt>
                <dd>
                  {successData.simulation.result.batteryUsedWh.toFixed(2)} Wh (
                  {formatPercent(successData.simulation.batteryUsedPercent)})
                </dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Telemetry</dt>
                <dd>{successData.simulation.telemetrySummary.sampleCount} samples</dd>
              </div>
            </dl>
            {successData.simulation.reason ? (
              <p className="sample-reason">{successData.simulation.reason}</p>
            ) : null}
          </section>

          <section className="panel panel--runtime-telemetry">
            <h2 className="panel__title">Telemetry Preview</h2>
            <p className="panel__body panel__body--muted">
              Compact preview (first {TELEMETRY_PREVIEW_HEAD} and last {TELEMETRY_PREVIEW_TAIL}{" "}
              points). Full replay arrives in EPIC-10.
            </p>
            <div className="runtime-table-wrap">
              <table className="runtime-table">
                <thead>
                  <tr>
                    <th>timeMs</th>
                    <th>distanceM</th>
                    <th>velocity</th>
                    <th>batteryWh</th>
                  </tr>
                </thead>
                <tbody>
                  {telemetryPreview.map((point, index) => (
                    <tr key={`${point.timeMs}-${index}`}>
                      <td>{point.timeMs}</td>
                      <td>{point.distanceTravelledMeters.toFixed(3)}</td>
                      <td>{point.velocityMps.toFixed(3)}</td>
                      <td>{point.batteryRemainingWh.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
