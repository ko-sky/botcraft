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
import {
  fetchTrainingRun,
  TrainingRunRequestError,
  type TrainingPatchStrategyId,
  type TrainingRunSuccessData,
} from "../lib/training-api";
import { TRAINING_STRATEGY_OPTIONS, formatTrainingStrategyId } from "../lib/local-ai-formatters";
import { TrainingResultsPanel } from "./TrainingResultsPanel";
import { StraightDriveSegmentationPanel } from "./StraightDriveSegmentationPanel";

const DEFAULT_MISSION_TEXT = "drive 10 meters";
const DEFAULT_MAX_RUNS = 5;
const DEFAULT_TRAINING_STRATEGY: TrainingPatchStrategyId = "heuristic";

type TrainingRequestMeta = {
  strategy: TrainingPatchStrategyId;
  fallbackToHeuristic: boolean;
  maxRuns: number;
};

type MissionRunState =
  | { kind: "idle" }
  | { kind: "loading"; missionText: string }
  | { kind: "success"; data: MissionRunSuccessData; requestLabel: string }
  | { kind: "error"; missionText: string; error: ProductErrorResponse };

type TrainingRunState =
  | { kind: "idle" }
  | { kind: "loading"; missionText: string; request: TrainingRequestMeta }
  | {
      kind: "success";
      data: TrainingRunSuccessData;
      requestLabel: string;
      request: TrainingRequestMeta;
    }
  | {
      kind: "error";
      missionText: string;
      error: ProductErrorResponse;
      request: TrainingRequestMeta;
    };

type ActiveView = "mission" | "training";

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

function buildNetworkError(error: unknown): ProductErrorResponse {
  return {
    ok: false,
    requestId: "client",
    error: {
      code: "NETWORK_ERROR",
      message: error instanceof Error ? error.message : "Failed to reach the API.",
    },
  };
}

function PipelineErrorPanel({
  title,
  error,
  hint,
}: {
  title: string;
  error: ProductErrorResponse;
  hint?: string;
}) {
  return (
    <section className="panel panel--runtime-error">
      <h2 className="panel__title">{title}</h2>
      <div className="runtime-banner runtime-banner--error">
        <strong>{error.error.code}</strong>
        {error.error.phase ? (
          <span className="runtime-badge runtime-badge--error">phase: {error.error.phase}</span>
        ) : null}
      </div>
      <p className="runtime-status">{error.error.message}</p>
      {hint ? <p className="panel__body panel__body--muted">{hint}</p> : null}
      {error.error.issues && error.error.issues.length > 0 ? (
        <ul className="runtime-issue-list">
          {error.error.issues.map((issue) => (
            <li key={`${issue.code}-${issue.path ?? issue.message}`}>
              <span className="mono-inline">{issue.code}</span> — {issue.message}
              {issue.path ? ` (${issue.path})` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function MissionRuntimeLab() {
  const [missionText, setMissionText] = useState(DEFAULT_MISSION_TEXT);
  const [maxRuns, setMaxRuns] = useState(DEFAULT_MAX_RUNS);
  const [trainingStrategy, setTrainingStrategy] =
    useState<TrainingPatchStrategyId>(DEFAULT_TRAINING_STRATEGY);
  const [fallbackToHeuristic, setFallbackToHeuristic] = useState(false);
  const [missionState, setMissionState] = useState<MissionRunState>({ kind: "idle" });
  const [trainingState, setTrainingState] = useState<TrainingRunState>({ kind: "idle" });
  const [activeView, setActiveView] = useState<ActiveView>("mission");

  const isBusy = missionState.kind === "loading" || trainingState.kind === "loading";

  const handleRunMission = async (): Promise<void> => {
    const trimmed = missionText.trim();

    if (trimmed.length === 0) {
      return;
    }

    setActiveView("mission");
    setMissionState({ kind: "loading", missionText: trimmed });

    try {
      const data = await fetchMissionRun({
        missionText: trimmed,
        includeTelemetry: true,
      });

      setMissionState({
        kind: "success",
        data,
        requestLabel: trimmed,
      });
    } catch (error) {
      if (error instanceof MissionRunRequestError) {
        setMissionState({
          kind: "error",
          missionText: trimmed,
          error: error.response,
        });
        return;
      }

      setMissionState({
        kind: "error",
        missionText: trimmed,
        error: buildNetworkError(error),
      });
    }
  };

  const handleRunTraining = async (): Promise<void> => {
    const trimmed = missionText.trim();

    if (trimmed.length === 0) {
      return;
    }

    const requestMeta: TrainingRequestMeta = {
      strategy: trainingStrategy,
      fallbackToHeuristic,
      maxRuns,
    };

    setActiveView("training");
    setTrainingState({ kind: "loading", missionText: trimmed, request: requestMeta });

    try {
      const data = await fetchTrainingRun({
        missionText: trimmed,
        maxRuns,
        trainingStrategy,
        fallbackToHeuristic,
      });

      setTrainingState({
        kind: "success",
        data,
        requestLabel: trimmed,
        request: requestMeta,
      });
    } catch (error) {
      if (error instanceof TrainingRunRequestError) {
        setTrainingState({
          kind: "error",
          missionText: trimmed,
          error: error.response,
          request: requestMeta,
        });
        return;
      }

      setTrainingState({
        kind: "error",
        missionText: trimmed,
        error: buildNetworkError(error),
        request: requestMeta,
      });
    }
  };

  const missionData = missionState.kind === "success" ? missionState.data : undefined;
  const trainingData = trainingState.kind === "success" ? trainingState.data : undefined;
  const trainingRequestMeta =
    trainingState.kind === "success" ||
    trainingState.kind === "error" ||
    trainingState.kind === "loading"
      ? trainingState.request
      : undefined;

  const viewportTraining = activeView === "training" && trainingData !== undefined;
  const trackTargetMeters = viewportTraining
    ? trainingData.targetDistanceMeters
    : (missionData?.simulation.result.targetDistanceMeters ??
      trainingData?.targetDistanceMeters ??
      10);
  const trackActualMeters = viewportTraining
    ? trainingData.bestActualDistanceMeters
    : (missionData?.simulation.result.actualDistanceMeters ??
      trainingData?.initialActualDistanceMeters ??
      0);
  const trackProgress = Math.min(Math.max(trackActualMeters / trackTargetMeters, 0), 1);

  const telemetryPreview =
    missionData !== undefined
      ? pickTelemetryPreview(
          missionData.simulation.telemetry ?? missionData.simulation.result.telemetry,
        )
      : [];

  return (
    <div className="runtime-lab">
      <section className="panel panel--runtime-mission">
        <h2 className="panel__title">Mission Input</h2>
        <p className="panel__body panel__body--muted">
          Enter a drive-distance command. Run a single pipeline or a training loop that updates
          instructions via bounded patches.
        </p>
        <label className="runtime-field">
          <span className="runtime-field__label">Mission text</span>
          <textarea
            className="runtime-input"
            rows={3}
            value={missionText}
            onChange={(event) => setMissionText(event.target.value)}
            placeholder='e.g. "drive 10 meters" or "проедь 10 метров"'
            disabled={isBusy}
          />
        </label>
        <label className="runtime-field">
          <span className="runtime-field__label">Training strategy</span>
          <select
            className="runtime-input"
            value={trainingStrategy}
            onChange={(event) => setTrainingStrategy(event.target.value as TrainingPatchStrategyId)}
            disabled={isBusy}
          >
            {TRAINING_STRATEGY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="panel__body panel__body--muted">
            {
              TRAINING_STRATEGY_OPTIONS.find((option) => option.id === trainingStrategy)
                ?.description
            }
          </span>
        </label>
        <label className="runtime-field runtime-field--checkbox">
          <input
            type="checkbox"
            checked={fallbackToHeuristic}
            onChange={(event) => setFallbackToHeuristic(event.target.checked)}
            disabled={isBusy || trainingStrategy !== "local_ai"}
          />
          <span className="runtime-field__label">
            Fall back to heuristic if local AI controller is unavailable
          </span>
        </label>
        <label className="runtime-field">
          <span className="runtime-field__label">Training max runs</span>
          <input
            className="runtime-input runtime-input--compact"
            type="number"
            min={2}
            max={10}
            value={maxRuns}
            onChange={(event) => setMaxRuns(Number(event.target.value))}
            disabled={isBusy}
          />
        </label>
        <div className="runtime-actions">
          <button
            type="button"
            className="runtime-button runtime-button--primary"
            onClick={() => void handleRunMission()}
            disabled={isBusy || missionText.trim().length === 0}
          >
            {missionState.kind === "loading" ? "Running mission…" : "Run mission"}
          </button>
          <button
            type="button"
            className="runtime-button runtime-button--secondary"
            onClick={() => void handleRunTraining()}
            disabled={isBusy || missionText.trim().length === 0}
          >
            {trainingState.kind === "loading" ? "Running training…" : "Run training"}
          </button>
        </div>
        {missionState.kind === "loading" ? (
          <p className="runtime-status runtime-status--loading" aria-live="polite">
            Executing single pipeline for{" "}
            <span className="mono-inline">{missionState.missionText}</span>
          </p>
        ) : null}
        {trainingState.kind === "loading" ? (
          <p className="runtime-status runtime-status--loading" aria-live="polite">
            Running instruction update loop for{" "}
            <span className="mono-inline">{trainingState.missionText}</span> (
            {formatTrainingStrategyId(trainingState.request.strategy)}, up to {maxRuns} runs)
          </p>
        ) : null}
      </section>

      <section className="panel panel--runtime-viewport">
        <h2 className="panel__title">Distance Snapshot</h2>
        {viewportTraining || missionData ? (
          <>
            <div className="runtime-viewport-tabs">
              <button
                type="button"
                className={`runtime-viewport-tab ${
                  activeView === "mission" ? "runtime-viewport-tab--active" : ""
                }`}
                onClick={() => setActiveView("mission")}
                disabled={missionData === undefined}
              >
                Single run
              </button>
              <button
                type="button"
                className={`runtime-viewport-tab ${
                  activeView === "training" ? "runtime-viewport-tab--active" : ""
                }`}
                onClick={() => setActiveView("training")}
                disabled={trainingData === undefined}
              >
                Training best instruction
              </button>
            </div>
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
                <dt>View</dt>
                <dd>{viewportTraining ? "Training best instruction" : "Single run"}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Target</dt>
                <dd>{formatMeters(trackTargetMeters, 1)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Actual</dt>
                <dd>{formatMeters(trackActualMeters)}</dd>
              </div>
              {viewportTraining && trainingData ? (
                <div className="baseline-summary__row">
                  <dt>Initial</dt>
                  <dd>{formatMeters(trainingData.initialActualDistanceMeters)}</dd>
                </div>
              ) : null}
            </dl>
          </>
        ) : (
          <p className="panel__body panel__body--muted">
            Run a mission or training session to see target vs actual distance. Training selects the
            best known instruction after patches. Canvas replay arrives in EPIC-10.
          </p>
        )}
      </section>

      {missionState.kind === "error" ? (
        <PipelineErrorPanel title="Mission Pipeline Error" error={missionState.error} />
      ) : null}

      {trainingState.kind === "error" ? (
        <PipelineErrorPanel
          title="Training Error"
          error={trainingState.error}
          {...(trainingState.error.error.code === "LOCAL_AI_UNAVAILABLE"
            ? {
                hint: "Start the optional controller (docker compose --profile ai-lab) or enable fallback to heuristic.",
              }
            : {})}
        />
      ) : null}

      {missionData ? (
        <>
          <section className="panel panel--runtime-pipeline">
            <h2 className="panel__title">Single Run — Pipeline Status</h2>
            <div className="runtime-banner-row">
              <span className="runtime-badge runtime-badge--success">Pipeline: completed</span>
              <span
                className={`runtime-badge ${
                  missionData.pipeline.missionStatus === "success"
                    ? "runtime-badge--success"
                    : "runtime-badge--warning"
                }`}
              >
                Mission: {missionData.pipeline.missionStatus}
              </span>
            </div>
            <p className="panel__body panel__body--muted">
              Pipeline success means every stage executed. Mission status reflects whether the
              simulated robot reached the target band.
            </p>
            <ul className="runtime-phase-list">
              {Object.entries(missionData.pipeline.phases).map(([phase, status]) => (
                <li key={phase}>
                  <span>{formatPhaseLabel(phase)}</span>
                  <span className="runtime-badge runtime-badge--neutral">{status}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel panel--runtime-intent">
            <h2 className="panel__title">Single Run — Parsed Intent</h2>
            <dl className="baseline-summary">
              <div className="baseline-summary__row">
                <dt>Source</dt>
                <dd>{missionData.sourceText}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Type</dt>
                <dd>{missionData.intent.type}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Direction</dt>
                <dd>{missionData.intent.direction}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Distance</dt>
                <dd>{formatDistanceMeters(missionData.intent.distanceMeters)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Tolerance</dt>
                <dd>{formatToleranceMeters(missionData.intent.toleranceMeters)}</dd>
              </div>
            </dl>
          </section>

          <section className="panel panel--runtime-script">
            <h2 className="panel__title">Single Run — Generated Script</h2>
            <StraightDriveSegmentationPanel script={missionData.script} />
            <p className="panel__label">Pretty script</p>
            <pre className="code-block">{missionData.prettyScript}</pre>
            <p className="panel__label">Per-module commands</p>
            <pre className="code-block code-block--compact">
              {JSON.stringify(missionData.script.commands, null, 2)}
            </pre>
            <p className="panel__body panel__body--muted">
              Strategy: <span className="mono-inline">{missionData.strategy.id}</span>
            </p>
          </section>

          <section className="panel panel--runtime-result">
            <h2 className="panel__title">Single Run — Simulation Result</h2>
            <dl className="baseline-summary">
              <div className="baseline-summary__row">
                <dt>Sim status</dt>
                <dd>{missionData.simulation.result.status}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Target</dt>
                <dd>{formatMeters(missionData.simulation.result.targetDistanceMeters, 1)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Actual</dt>
                <dd>{formatMeters(missionData.simulation.result.actualDistanceMeters)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Error</dt>
                <dd>{formatSignedMeters(missionData.simulation.result.errorMeters)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Duration</dt>
                <dd>{formatDurationMs(missionData.simulation.result.durationMs)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Battery used</dt>
                <dd>
                  {missionData.simulation.result.batteryUsedWh.toFixed(2)} Wh (
                  {formatPercent(missionData.simulation.batteryUsedPercent)})
                </dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Telemetry</dt>
                <dd>{missionData.simulation.telemetrySummary.sampleCount} samples</dd>
              </div>
            </dl>
            {missionData.simulation.reason ? (
              <p className="sample-reason">{missionData.simulation.reason}</p>
            ) : null}
          </section>

          <section className="panel panel--runtime-telemetry">
            <h2 className="panel__title">Single Run — Telemetry Preview</h2>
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

      {trainingData && trainingRequestMeta ? (
        <TrainingResultsPanel
          data={trainingData}
          requestedStrategy={trainingRequestMeta.strategy}
          requestedFallback={trainingRequestMeta.fallbackToHeuristic}
        />
      ) : null}
    </div>
  );
}
