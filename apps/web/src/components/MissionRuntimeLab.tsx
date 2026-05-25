"use client";

import { useEffect, useMemo, useState } from "react";

import {
  AiLearningResetRequestError,
  AiRunRequestError,
  AiTrainRequestError,
  fetchAiLearningReset,
  fetchAiRun,
  fetchAiTrain,
  type AiPolicyMetadata,
  type AiRunSuccessData,
  type AiTrainSuccessData,
} from "../lib/ai-api";
import { buildAttemptPathsFromRuns } from "../lib/attempt-paths";
import { formatToleranceMeters } from "../lib/domain-baseline";
import { formatMeters } from "../lib/formatters";
import {
  derivePlannedMissionCopy,
  distanceToTargetMeters,
  formatStartPoseLabel,
  formatTargetCoordinates,
  MISSION_MAP_SUCCESS_RADIUS_M,
  type MapTargetPoint,
} from "../lib/mission-map";
import type { ProductErrorResponse } from "../lib/product-api";
import { resolveProductControllerStatus } from "../lib/product-ai-formatters";
import { AttemptExplorer, resolveInitialSelectedAttemptId } from "./AttemptExplorer";
import { MissionMap2D } from "./MissionMap2D";

const DEFAULT_MISSION_TEXT = "drive 10 meters";
const DEFAULT_MAX_RUNS = 5;

type ActiveView = "run" | "train";

type RunState =
  | { kind: "idle" }
  | { kind: "loading"; target: MapTargetPoint }
  | { kind: "success"; data: AiRunSuccessData; target: MapTargetPoint }
  | { kind: "error"; target: MapTargetPoint; error: ProductErrorResponse };

type TrainState =
  | { kind: "idle" }
  | { kind: "loading"; target: MapTargetPoint; maxRuns: number }
  | { kind: "success"; data: AiTrainSuccessData; target: MapTargetPoint; maxRuns: number }
  | { kind: "error"; target: MapTargetPoint; maxRuns: number; error: ProductErrorResponse };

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
              <span className="mono-inline">{issue.code}</span> - {issue.message}
              {issue.path ? ` (${issue.path})` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function AiProductStatusPanel({
  policy,
  controllerStatus,
  controllerHint,
  modeLabel = "AI product mode",
}: {
  policy: AiPolicyMetadata | null;
  controllerStatus: ReturnType<typeof resolveProductControllerStatus>;
  controllerHint: string | null;
  modeLabel?: string;
}) {
  return (
    <div className="ai-policy-status">
      <p className="panel__label">AI product status</p>
      <div className="runtime-banner-row">
        <span className="runtime-badge runtime-badge--neutral">{modeLabel}</span>
        <span className={`runtime-badge runtime-badge--${controllerStatus.tone}`}>
          {controllerStatus.label}
        </span>
      </div>
      {policy ? (
        <dl className="baseline-summary baseline-summary--compact">
          <div className="baseline-summary__row">
            <dt>Policy version</dt>
            <dd>v{policy.policyVersion}</dd>
          </div>
          {policy.checkpointId ? (
            <div className="baseline-summary__row">
              <dt>Checkpoint</dt>
              <dd className="mono-inline">{policy.checkpointId}</dd>
            </div>
          ) : null}
          {policy.controllerVersion ? (
            <div className="baseline-summary__row">
              <dt>Controller</dt>
              <dd className="mono-inline">{policy.controllerVersion}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="panel__body panel__body--muted">
          Run or Train to load policy metadata from the AI controller.
        </p>
      )}
      {controllerHint ? (
        <p className="panel__body panel__body--muted ai-policy-status__hint">{controllerHint}</p>
      ) : null}
    </div>
  );
}

export function MissionRuntimeLab() {
  const [target, setTarget] = useState<MapTargetPoint | null>(null);
  const [debugMissionText, setDebugMissionText] = useState(DEFAULT_MISSION_TEXT);
  const [maxRuns, setMaxRuns] = useState(DEFAULT_MAX_RUNS);
  const [runState, setRunState] = useState<RunState>({ kind: "idle" });
  const [trainState, setTrainState] = useState<TrainState>({ kind: "idle" });
  const [activeView, setActiveView] = useState<ActiveView>("run");
  const [lastPolicy, setLastPolicy] = useState<AiPolicyMetadata | null>(null);
  const [selectedRunAttemptId, setSelectedRunAttemptId] = useState<string | null>(null);
  const [selectedTrainAttemptId, setSelectedTrainAttemptId] = useState<string | null>(null);
  const [resetState, setResetState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "success"; message: string }
    | { kind: "error"; error: ProductErrorResponse }
  >({ kind: "idle" });

  const isBusy =
    runState.kind === "loading" || trainState.kind === "loading" || resetState.kind === "loading";
  const hasTarget = target !== null;

  const runData = runState.kind === "success" ? runState.data : undefined;
  const trainData = trainState.kind === "success" ? trainState.data : undefined;

  useEffect(() => {
    if (runData) {
      setSelectedRunAttemptId(resolveInitialSelectedAttemptId("run", runData));
    }
  }, [runData]);

  useEffect(() => {
    if (trainData) {
      setSelectedTrainAttemptId(resolveInitialSelectedAttemptId("train", trainData));
    }
  }, [trainData]);

  const activeAttemptPaths = useMemo(() => {
    if (activeView === "run" && runData) {
      return buildAttemptPathsFromRuns([runData.attempt], null);
    }

    if (activeView === "train" && trainData) {
      return buildAttemptPathsFromRuns(trainData.runs, trainData.bestRun?.runId ?? null);
    }

    return [];
  }, [activeView, runData, trainData]);

  const activeSelectedAttemptId =
    activeView === "run" ? selectedRunAttemptId : selectedTrainAttemptId;

  const resolveRequestBody = (selectedTarget: MapTargetPoint) => ({
    missionText: derivePlannedMissionCopy(selectedTarget),
    targetPoint: selectedTarget,
  });

  const handleRun = async (): Promise<void> => {
    if (target === null) {
      return;
    }

    setActiveView("run");
    setRunState({ kind: "loading", target });

    try {
      const data = await fetchAiRun({
        ...resolveRequestBody(target),
        includeTelemetry: true,
      });

      setLastPolicy(data.policy.after);
      setRunState({ kind: "success", data, target });
    } catch (error) {
      if (error instanceof AiRunRequestError) {
        setRunState({ kind: "error", target, error: error.response });
        return;
      }

      setRunState({ kind: "error", target, error: buildNetworkError(error) });
    }
  };

  const handleTrain = async (): Promise<void> => {
    if (target === null) {
      return;
    }

    setActiveView("train");
    setTrainState({ kind: "loading", target, maxRuns });

    try {
      const data = await fetchAiTrain({
        ...resolveRequestBody(target),
        maxRuns,
      });

      setLastPolicy(data.policy.after);
      setTrainState({ kind: "success", data, target, maxRuns });
    } catch (error) {
      if (error instanceof AiTrainRequestError) {
        setTrainState({ kind: "error", target, maxRuns, error: error.response });
        return;
      }

      setTrainState({ kind: "error", target, maxRuns, error: buildNetworkError(error) });
    }
  };

  const handleResetLearning = async (): Promise<void> => {
    const confirmed = window.confirm(
      "Reset AI learning to baseline? The current policy checkpoint will be archived and training results on this page will be cleared.",
    );

    if (!confirmed) {
      return;
    }

    setResetState({ kind: "loading" });

    try {
      const data = await fetchAiLearningReset();

      setLastPolicy(data.policyAfter);
      setRunState({ kind: "idle" });
      setTrainState({ kind: "idle" });
      setSelectedRunAttemptId(null);
      setSelectedTrainAttemptId(null);
      setActiveView("run");
      setResetState({ kind: "success", message: data.message });
    } catch (error) {
      if (error instanceof AiLearningResetRequestError) {
        setResetState({ kind: "error", error: error.response });
        return;
      }

      setResetState({ kind: "error", error: buildNetworkError(error) });
    }
  };

  const handleSelectAttempt = (runId: string): void => {
    if (activeView === "run") {
      setSelectedRunAttemptId(runId);
      return;
    }

    setSelectedTrainAttemptId(runId);
  };

  const controllerHint =
    runState.kind === "error" && runState.error.error.code === "AI_CONTROLLER_UNAVAILABLE"
      ? "Start the optional controller (docker compose --profile controller) and ensure the API can reach it."
      : trainState.kind === "error" && trainState.error.error.code === "AI_CONTROLLER_UNAVAILABLE"
        ? "Train requires the local AI controller. Start the controller profile."
        : null;

  const controllerStatus = resolveProductControllerStatus({
    hasSuccessfulRun: runState.kind === "success",
    hasSuccessfulTrain: trainState.kind === "success",
    ...(trainData ? { localAi: trainData.localAi } : {}),
    controllerUnavailableError:
      (runState.kind === "error" && runState.error.error.code === "AI_CONTROLLER_UNAVAILABLE") ||
      (trainState.kind === "error" && trainState.error.error.code === "AI_CONTROLLER_UNAVAILABLE"),
  });

  return (
    <div className="runtime-lab runtime-lab--map">
      <section className="panel panel--runtime-mission">
        <h2 className="panel__title">2D Mission Lab</h2>
        <p className="panel__body panel__body--muted">
          Click the field to set a target. <strong>Run</strong> applies the latest AI policy
          (inference only). <strong>Train</strong> runs the AI learning loop and may update the
          policy. No strategy selection - internal safety recovery may apply when needed.
        </p>

        <AiProductStatusPanel
          policy={lastPolicy}
          controllerStatus={controllerStatus}
          controllerHint={controllerHint}
        />

        <dl className="baseline-summary baseline-summary--compact">
          <div className="baseline-summary__row">
            <dt>Start pose</dt>
            <dd>{formatStartPoseLabel()}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Target</dt>
            <dd>{hasTarget ? formatTargetCoordinates(target) : "Not selected"}</dd>
          </div>
          {hasTarget ? (
            <>
              <div className="baseline-summary__row">
                <dt>Distance to target</dt>
                <dd>{formatMeters(distanceToTargetMeters(target))}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Success radius</dt>
                <dd>{formatToleranceMeters(MISSION_MAP_SUCCESS_RADIUS_M)}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Planned mission</dt>
                <dd className="mono-inline">{derivePlannedMissionCopy(target)}</dd>
              </div>
            </>
          ) : null}
        </dl>

        <div className="runtime-actions">
          <button
            type="button"
            className="runtime-button runtime-button--primary"
            onClick={() => void handleRun()}
            disabled={isBusy || !hasTarget}
          >
            {runState.kind === "loading" ? "Running..." : "Run"}
          </button>
          <button
            type="button"
            className="runtime-button runtime-button--secondary"
            onClick={() => void handleTrain()}
            disabled={isBusy || !hasTarget}
          >
            {trainState.kind === "loading" ? "Training..." : "Train"}
          </button>
          <button
            type="button"
            className="runtime-button runtime-button--ghost"
            onClick={() => setTarget(null)}
            disabled={isBusy || !hasTarget}
          >
            Clear target
          </button>
          <button
            type="button"
            className="runtime-button runtime-button--ghost runtime-button--danger"
            onClick={() => void handleResetLearning()}
            disabled={isBusy}
          >
            {resetState.kind === "loading" ? "Resetting..." : "Reset learning"}
          </button>
        </div>

        {resetState.kind === "success" ? (
          <p className="runtime-status runtime-status--success" aria-live="polite">
            {resetState.message}
          </p>
        ) : null}
        {resetState.kind === "error" ? (
          <p className="runtime-status runtime-status--error" aria-live="polite">
            {resetState.error.error.message}
          </p>
        ) : null}

        <label className="runtime-field">
          <span className="runtime-field__label">Train max attempts</span>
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

        <details className="runtime-advanced">
          <summary>Advanced / debug</summary>
          <p className="panel__body panel__body--muted">
            Optional mission text override for regression. Product path uses target coordinates; the
            API derives drive distance from the selected point.
          </p>
          <label className="runtime-field">
            <span className="runtime-field__label">Debug mission text</span>
            <textarea
              className="runtime-input"
              rows={2}
              value={debugMissionText}
              onChange={(event) => setDebugMissionText(event.target.value)}
              disabled={isBusy}
            />
          </label>
        </details>

        {runState.kind === "loading" ? (
          <p className="runtime-status runtime-status--loading" aria-live="polite">
            AI inference for target {formatTargetCoordinates(runState.target)}...
          </p>
        ) : null}
        {trainState.kind === "loading" ? (
          <p className="runtime-status runtime-status--loading" aria-live="polite">
            AI training for target {formatTargetCoordinates(trainState.target)} (up to {maxRuns}{" "}
            attempts)...
          </p>
        ) : null}
      </section>

      <section className="panel panel--runtime-viewport">
        <h2 className="panel__title">Mission Field</h2>
        <div className="runtime-viewport-tabs">
          <button
            type="button"
            className={`runtime-viewport-tab ${
              activeView === "run" ? "runtime-viewport-tab--active" : ""
            }`}
            onClick={() => setActiveView("run")}
            disabled={runData === undefined}
          >
            Run result
          </button>
          <button
            type="button"
            className={`runtime-viewport-tab ${
              activeView === "train" ? "runtime-viewport-tab--active" : ""
            }`}
            onClick={() => setActiveView("train")}
            disabled={trainData === undefined}
          >
            Train result
          </button>
        </div>
        <MissionMap2D
          target={target}
          onSelectTarget={setTarget}
          disabled={isBusy}
          attemptPaths={activeAttemptPaths}
          selectedAttemptId={activeSelectedAttemptId}
          onSelectAttempt={handleSelectAttempt}
        />
      </section>

      {runState.kind === "error" ? (
        <PipelineErrorPanel title="Run Error" error={runState.error} />
      ) : null}

      {trainState.kind === "error" ? (
        <PipelineErrorPanel title="Train Error" error={trainState.error} />
      ) : null}

      {activeView === "run" && runData && selectedRunAttemptId ? (
        <AttemptExplorer
          mode="run"
          data={runData}
          target={target}
          selectedAttemptId={selectedRunAttemptId}
          onSelectAttempt={setSelectedRunAttemptId}
        />
      ) : null}

      {activeView === "train" && trainData && selectedTrainAttemptId ? (
        <AttemptExplorer
          mode="train"
          data={trainData}
          target={target}
          selectedAttemptId={selectedTrainAttemptId}
          onSelectAttempt={setSelectedTrainAttemptId}
        />
      ) : null}
    </div>
  );
}
