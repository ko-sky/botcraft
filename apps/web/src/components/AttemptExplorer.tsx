"use client";

import type { AiRunSuccessData, AiTrainSuccessData } from "../lib/ai-api";
import { resolveDefaultSelectedAttemptId } from "../lib/attempt-paths";
import { formatDurationMs, formatMeters, formatSignedMeters } from "../lib/formatters";
import type { MapTargetPoint } from "../lib/mission-map";
import type { TrainingRunRecord } from "../lib/training-api";
import { AttemptDetailsPanel } from "./AttemptDetailsPanel";

type AttemptListItemProps = {
  attempt: TrainingRunRecord;
  selected: boolean;
  isBest: boolean;
  onSelect: (runId: string) => void;
};

function AttemptListItem({ attempt, selected, isBest, onSelect }: AttemptListItemProps) {
  return (
    <li>
      <button
        type="button"
        className={`attempt-list__item ${selected ? "attempt-list__item--selected" : ""}`}
        onClick={() => onSelect(attempt.runId)}
        aria-pressed={selected}
      >
        <span className="attempt-list__index">#{attempt.runIndex + 1}</span>
        <span
          className={`runtime-badge ${
            attempt.missionStatus === "success"
              ? "runtime-badge--success"
              : "runtime-badge--warning"
          }`}
        >
          {attempt.missionStatus}
        </span>
        <span className="attempt-list__metric">
          {formatMeters(attempt.metrics.actualDistanceMeters)}
        </span>
        <span className="attempt-list__metric">
          {formatSignedMeters(attempt.metrics.errorMeters)}
        </span>
        <span className="attempt-list__metric">{formatDurationMs(attempt.metrics.durationMs)}</span>
        {isBest ? <span className="attempt-badge attempt-badge--best">Best</span> : null}
      </button>
    </li>
  );
}

type RunAttemptExplorerProps = {
  mode: "run";
  data: AiRunSuccessData;
  target: MapTargetPoint | null;
  selectedAttemptId: string;
  onSelectAttempt: (runId: string) => void;
};

type TrainAttemptExplorerProps = {
  mode: "train";
  data: AiTrainSuccessData;
  target: MapTargetPoint | null;
  selectedAttemptId: string;
  onSelectAttempt: (runId: string) => void;
};

type AttemptExplorerProps = RunAttemptExplorerProps | TrainAttemptExplorerProps;

function resolveSelectedRun(
  runs: readonly TrainingRunRecord[],
  selectedAttemptId: string,
): TrainingRunRecord | undefined {
  return runs.find((run) => run.runId === selectedAttemptId) ?? runs[0];
}

export function resolveInitialSelectedAttemptId(
  mode: "run" | "train",
  data: AiRunSuccessData | AiTrainSuccessData,
): string {
  if (mode === "run") {
    return (data as AiRunSuccessData).attempt.runId;
  }

  const trainData = data as AiTrainSuccessData;
  return (
    resolveDefaultSelectedAttemptId(trainData.runs, trainData.bestRun?.runId ?? null) ??
    trainData.runs[0]?.runId ??
    ""
  );
}

export function AttemptExplorer(props: AttemptExplorerProps) {
  if (props.mode === "run") {
    const attempt = props.data.attempt;

    return (
      <div className="attempt-explorer">
        <section className="panel panel--attempt-list">
          <h2 className="panel__title">Run — Attempt Explorer</h2>
          <p className="panel__body panel__body--muted">
            Single inference attempt — policy checkpoint used without learning update.
          </p>
          <ul className="attempt-list">
            <AttemptListItem
              attempt={attempt}
              selected
              isBest={false}
              onSelect={props.onSelectAttempt}
            />
          </ul>
        </section>

        <AttemptDetailsPanel mode="run" data={props.data} attempt={attempt} target={props.target} />
      </div>
    );
  }

  const { data, selectedAttemptId } = props;
  const bestRunId = data.bestRun?.runId ?? null;
  const selectedAttempt = resolveSelectedRun(data.runs, selectedAttemptId);

  if (selectedAttempt === undefined) {
    return null;
  }

  const selectedIndex = data.runs.findIndex((run) => run.runId === selectedAttempt.runId);
  const previousAttempt = selectedIndex > 0 ? data.runs[selectedIndex - 1] : undefined;
  const appliedPatch =
    selectedIndex > 0 ? data.appliedInstructionPatches[selectedIndex - 1] : undefined;

  return (
    <div className="attempt-explorer">
      <section className="panel panel--attempt-list">
        <h2 className="panel__title">Train — Attempt Explorer</h2>
        <p className="panel__body panel__body--muted">
          Select an attempt to inspect its path, instructions, and telemetry. Best known is marked.
          Product mode is AI-only — safety recovery evidence appears when internal fallback applies.
        </p>
        <ul className="attempt-list">
          {data.runs.map((run) => (
            <AttemptListItem
              key={run.runId}
              attempt={run}
              selected={run.runId === selectedAttemptId}
              isBest={run.runId === bestRunId}
              onSelect={props.onSelectAttempt}
            />
          ))}
        </ul>
        {data.policy ? (
          <dl className="baseline-summary baseline-summary--compact">
            <div className="baseline-summary__row">
              <dt>Policy before → after</dt>
              <dd>
                v{data.policy.before.policyVersion} → v{data.policy.after.policyVersion}
                {data.policy.trainUpdateApplied ? " (updated)" : ""}
              </dd>
            </div>
            {"experiencesSubmitted" in data.localAi ? (
              <div className="baseline-summary__row">
                <dt>Experiences submitted</dt>
                <dd>{data.localAi.experiencesSubmitted}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </section>

      <AttemptDetailsPanel
        mode="train"
        data={data}
        attempt={selectedAttempt}
        target={props.target}
        previousAttempt={previousAttempt}
        appliedPatch={appliedPatch}
        isBest={selectedAttempt.runId === bestRunId}
      />
    </div>
  );
}
