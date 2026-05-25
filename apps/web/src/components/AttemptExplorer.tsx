"use client";

import type { AiRunSuccessData, AiTrainSuccessData, AiTrainingSessionData } from "../lib/ai-api";
import { resolveDefaultSelectedAttemptId } from "../lib/attempt-paths";
import { formatDurationMs, formatMeters, formatSignedMeters } from "../lib/formatters";
import type { MapTargetPoint } from "../lib/mission-map";
import type { TrainingRunRecord } from "../lib/training-api";
import { AttemptDetailsPanel } from "./AttemptDetailsPanel";
import { InstructionPhasesPanel } from "./InstructionPhasesPanel";

type AttemptListItemProps = {
  attempt: TrainingRunRecord;
  selected: boolean;
  isBest: boolean;
  onSelect: (runId: string) => void;
};

function AttemptListItem({ attempt, selected, isBest, onSelect }: AttemptListItemProps) {
  const finalDistance =
    attempt.metrics.reachPoint?.finalDistanceToTargetMeters ??
    attempt.metrics.distanceToTargetMeters ??
    attempt.metrics.absoluteDistanceErrorMeters;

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
        <span className="attempt-list__metric">{formatMeters(finalDistance)}</span>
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

type SessionAttemptExplorerProps = {
  mode: "session";
  data: AiTrainingSessionData;
  target: MapTargetPoint | null;
  selectedAttemptId: string;
  onSelectAttempt: (runId: string) => void;
};

type AttemptExplorerProps =
  | RunAttemptExplorerProps
  | TrainAttemptExplorerProps
  | SessionAttemptExplorerProps;

function resolveSelectedRun(
  runs: readonly TrainingRunRecord[],
  selectedAttemptId: string,
): TrainingRunRecord | undefined {
  return runs.find((run) => run.runId === selectedAttemptId) ?? runs[0];
}

export function resolveInitialSelectedAttemptId(
  mode: "run" | "train" | "session",
  data: AiRunSuccessData | AiTrainSuccessData | AiTrainingSessionData,
): string {
  if (mode === "run") {
    return (data as AiRunSuccessData).attempt.runId;
  }

  if (mode === "session") {
    const sessionData = data as AiTrainingSessionData;
    return (
      resolveDefaultSelectedAttemptId(sessionData.attempts, sessionData.bestAttemptId) ??
      sessionData.currentAttempt?.runId ??
      sessionData.attempts[0]?.runId ??
      ""
    );
  }

  const trainData = data as AiTrainSuccessData;
  return (
    resolveDefaultSelectedAttemptId(trainData.runs, trainData.bestRun?.runId ?? null) ??
    trainData.runs[0]?.runId ??
    ""
  );
}

function uniqueAttempts(attempts: readonly TrainingRunRecord[]): TrainingRunRecord[] {
  const seen = new Set<string>();
  return attempts.filter((attempt) => {
    if (seen.has(attempt.runId)) {
      return false;
    }

    seen.add(attempt.runId);
    return true;
  });
}

function buildMilestoneAttempts(data: AiTrainingSessionData): TrainingRunRecord[] {
  const first = data.attempts[0];
  const policyUpdates = data.policyUpdateEvents
    .map((event) => data.attempts[event.lastAttemptNumber - 1])
    .filter((attempt): attempt is TrainingRunRecord => attempt !== undefined);
  const firstSuccess = data.attempts.find((attempt) => attempt.missionStatus === "success");

  return uniqueAttempts([
    ...(first ? [first] : []),
    ...policyUpdates,
    ...(data.bestAttempt ? [data.bestAttempt] : []),
    ...(firstSuccess ? [firstSuccess] : []),
  ]);
}

function AttemptSection({
  title,
  attempts,
  selectedAttemptId,
  bestAttemptId,
  onSelectAttempt,
}: {
  title: string;
  attempts: readonly TrainingRunRecord[];
  selectedAttemptId: string;
  bestAttemptId: string | null;
  onSelectAttempt: (runId: string) => void;
}) {
  if (attempts.length === 0) {
    return null;
  }

  return (
    <div className="attempt-section">
      <p className="panel__label">{title}</p>
      <ul className="attempt-list">
        {attempts.map((attempt) => (
          <AttemptListItem
            key={attempt.runId}
            attempt={attempt}
            selected={attempt.runId === selectedAttemptId}
            isBest={attempt.runId === bestAttemptId}
            onSelect={onSelectAttempt}
          />
        ))}
      </ul>
    </div>
  );
}

function SessionAttemptDetailsPanel({
  data,
  attempt,
  target,
  isBest,
}: {
  data: AiTrainingSessionData;
  attempt: TrainingRunRecord;
  target: MapTargetPoint | null;
  isBest: boolean;
}) {
  const reachPoint = attempt.metrics.reachPoint;
  const policyUpdate = data.policyUpdateEvents.find(
    (event) =>
      attempt.runIndex + 1 >= event.firstAttemptNumber &&
      attempt.runIndex + 1 <= event.lastAttemptNumber,
  );

  return (
    <section className="panel panel--attempt-details">
      <h2 className="panel__title">
        Attempt #{attempt.runIndex + 1}
        {isBest ? <span className="attempt-badge attempt-badge--best">Best known</span> : null}
      </h2>
      <div className="runtime-banner-row">
        <span
          className={`runtime-badge ${
            attempt.missionStatus === "success"
              ? "runtime-badge--success"
              : "runtime-badge--warning"
          }`}
        >
          Status: {attempt.missionStatus}
        </span>
        <span className="runtime-badge runtime-badge--neutral">
          Policy v{attempt.policyVersionUsed ?? data.policyBefore?.policyVersion ?? "?"}
        </span>
        {attempt.safetyRecoveryUsed ? (
          <span className="runtime-badge runtime-badge--warning">Safety recovery, not pure AI</span>
        ) : null}
      </div>
      <dl className="baseline-summary">
        {reachPoint ? (
          <>
            <div className="baseline-summary__row">
              <dt>Travelled distance</dt>
              <dd>{formatMeters(reachPoint.travelledDistanceMeters, 2)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Along-track progress</dt>
              <dd>{formatMeters(reachPoint.alongTrackProgressMeters, 2)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Cross-track error</dt>
              <dd>{formatSignedMeters(reachPoint.crossTrackErrorMeters)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Heading error</dt>
              <dd>{((Math.abs(reachPoint.headingErrorRad) * 180) / Math.PI).toFixed(1)}°</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Final distance to target</dt>
              <dd>{formatMeters(reachPoint.finalDistanceToTargetMeters)}</dd>
            </div>
          </>
        ) : (
          <div className="baseline-summary__row">
            <dt>Final distance</dt>
            <dd>{formatMeters(attempt.metrics.absoluteDistanceErrorMeters)}</dd>
          </div>
        )}
        <div className="baseline-summary__row">
          <dt>Reward</dt>
          <dd className="mono-inline">{attempt.score.value.toLocaleString()}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Batch</dt>
          <dd>{attempt.batchNumber ?? "n/a"}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Patched phase</dt>
          <dd>{attempt.patchedPhase?.replaceAll("_", " ") ?? "initial or no patch"}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Patch reason</dt>
          <dd>
            {attempt.patchReason ?? attempt.reason ?? "No patch reason recorded for this attempt."}
          </dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Target</dt>
          <dd>{target ? `${target.x.toFixed(2)}, ${target.y.toFixed(2)}` : "n/a"}</dd>
        </div>
      </dl>
      {policyUpdate ? (
        <>
          <p className="panel__label">Policy update evidence</p>
          <dl className="baseline-summary baseline-summary--compact">
            <div className="baseline-summary__row">
              <dt>Policy</dt>
              <dd>
                v{policyUpdate.policyBefore.policyVersion} → v
                {policyUpdate.policyAfter.policyVersion}
              </dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Experiences</dt>
              <dd>{policyUpdate.experiencesSubmitted}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Reward mean</dt>
              <dd>{policyUpdate.rewardMean.toFixed(2)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Loss</dt>
              <dd>{policyUpdate.loss === null ? "n/a" : policyUpdate.loss.toFixed(4)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Checkpoint</dt>
              <dd className="mono-inline">{policyUpdate.checkpointId}</dd>
            </div>
          </dl>
        </>
      ) : null}
      <InstructionPhasesPanel script={attempt.script} title="Instruction phases" />
      <details className="runtime-advanced">
        <summary>Raw module commands</summary>
        <pre className="code-block code-block--compact">
          {JSON.stringify(attempt.script.commands, null, 2)}
        </pre>
      </details>
    </section>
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

  if (props.mode === "session") {
    const { data, selectedAttemptId } = props;
    const selectedAttempt = resolveSelectedRun(data.attempts, selectedAttemptId);

    if (selectedAttempt === undefined) {
      return null;
    }

    const recentAttempts = data.attempts.slice(-20).reverse();
    const milestoneAttempts = buildMilestoneAttempts(data);
    const currentAttempts = data.currentAttempt ? [data.currentAttempt] : [];
    const bestAttempts = data.bestAttempt ? [data.bestAttempt] : [];

    return (
      <div className="attempt-explorer">
        <section className="panel panel--attempt-list">
          <h2 className="panel__title">Train — Attempt Explorer</h2>
          <p className="panel__body panel__body--muted">
            Live session grouped by current, best, milestones, recent attempts, and a collapsed
            all-attempts list. Select any attempt to inspect path, instructions, module commands,
            telemetry summary, and policy evidence.
          </p>
          <AttemptSection
            title="Current"
            attempts={currentAttempts}
            selectedAttemptId={selectedAttemptId}
            bestAttemptId={data.bestAttemptId}
            onSelectAttempt={props.onSelectAttempt}
          />
          <AttemptSection
            title="Best"
            attempts={bestAttempts}
            selectedAttemptId={selectedAttemptId}
            bestAttemptId={data.bestAttemptId}
            onSelectAttempt={props.onSelectAttempt}
          />
          <AttemptSection
            title="Milestones"
            attempts={milestoneAttempts}
            selectedAttemptId={selectedAttemptId}
            bestAttemptId={data.bestAttemptId}
            onSelectAttempt={props.onSelectAttempt}
          />
          <AttemptSection
            title="Recent attempts"
            attempts={recentAttempts}
            selectedAttemptId={selectedAttemptId}
            bestAttemptId={data.bestAttemptId}
            onSelectAttempt={props.onSelectAttempt}
          />
          <details className="runtime-advanced">
            <summary>All attempts ({data.attempts.length})</summary>
            <ul className="attempt-list">
              {data.attempts.map((attempt) => (
                <AttemptListItem
                  key={attempt.runId}
                  attempt={attempt}
                  selected={attempt.runId === selectedAttemptId}
                  isBest={attempt.runId === data.bestAttemptId}
                  onSelect={props.onSelectAttempt}
                />
              ))}
            </ul>
          </details>
        </section>

        <SessionAttemptDetailsPanel
          data={data}
          attempt={selectedAttempt}
          target={props.target}
          isBest={selectedAttempt.runId === data.bestAttemptId}
        />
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
        {data.runs.length === 1 && data.stopReason !== "success" ? (
          <p className="sample-reason">Training stopped after 1 attempt: {data.stopMessage}</p>
        ) : null}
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
