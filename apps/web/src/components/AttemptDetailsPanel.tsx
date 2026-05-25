"use client";

import type { AiRunSuccessData } from "../lib/ai-api";
import { formatDurationMs, formatMeters, formatSignedMeters } from "../lib/formatters";
import { formatTrainUpdateStatus } from "../lib/local-ai-formatters";
import type { MapTargetPoint } from "../lib/mission-map";
import {
  describeProductControllerEvidence,
  formatProductInstructionSource,
  formatProductRecoveryBadge,
  formatProductSafetyGuardAction,
} from "../lib/product-ai-formatters";
import { resolveRunInstructionUpdateReason } from "../lib/script-diff";
import type { TrainingRunRecord, TrainingRunSuccessData } from "../lib/training-api";
import { InstructionPhasesPanel } from "./InstructionPhasesPanel";

type RunAttemptContext = {
  mode: "run";
  data: AiRunSuccessData;
  attempt: TrainingRunRecord;
  target: MapTargetPoint | null;
};

type TrainAttemptContext = {
  mode: "train";
  data: TrainingRunSuccessData;
  attempt: TrainingRunRecord;
  target: MapTargetPoint | null;
  previousAttempt: TrainingRunRecord | undefined;
  appliedPatch: TrainingRunSuccessData["appliedInstructionPatches"][number] | undefined;
  isBest: boolean;
};

type AttemptDetailsPanelProps = RunAttemptContext | TrainAttemptContext;

function resolveProductInstructionSource(props: AttemptDetailsPanelProps): string {
  if (props.mode === "run" && props.data.safetyRecovery.applied) {
    return "Safety recovery";
  }

  const rawSource =
    props.mode === "run"
      ? (props.data.instructionPatch?.source ?? "ai_controller")
      : (props.appliedPatch?.source ?? props.data.trainingStrategy.patchSource);

  if (
    props.mode === "train" &&
    props.data.localAi.enabled &&
    props.data.localAi.available &&
    props.data.localAi.safetyGuard?.action === "fallback_to_heuristic" &&
    (rawSource === "heuristic_optimizer" || rawSource === "phase_recovery")
  ) {
    return "Safety recovery";
  }

  return formatProductInstructionSource(rawSource);
}

export function AttemptDetailsPanel(props: AttemptDetailsPanelProps) {
  const { attempt } = props;
  const reachPoint = attempt.metrics.reachPoint;
  const phaseEvidence = props.mode === "train" ? props.appliedPatch?.phaseEvidence : undefined;

  const patchReason =
    props.mode === "run"
      ? (props.data.instructionPatch?.rationale ??
        (props.data.safetyRecovery.applied ? props.data.safetyRecovery.label : null) ??
        attempt.reason ??
        "Inference run — no instruction patch applied.")
      : resolveRunInstructionUpdateReason(attempt, props.previousAttempt, props.appliedPatch);

  const instructionSource = resolveProductInstructionSource(props);
  const recoveryBadge =
    props.mode === "run"
      ? formatProductRecoveryBadge(
          props.data.safetyRecovery.applied,
          props.data.safetyRecovery.label,
        )
      : props.data.localAi.enabled && props.data.localAi.available && props.data.localAi.safetyGuard
        ? formatProductRecoveryBadge(
            true,
            formatProductSafetyGuardAction(props.data.localAi.safetyGuard.action),
          )
        : null;

  return (
    <section className="panel panel--attempt-details">
      <h2 className="panel__title">
        Attempt #{attempt.runIndex + 1}
        {props.mode === "train" && props.isBest ? (
          <span className="attempt-badge attempt-badge--best">Best known</span>
        ) : null}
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
          Instruction: {instructionSource}
        </span>
        {props.mode === "run" ? (
          <span className="runtime-badge runtime-badge--success">No policy update</span>
        ) : props.isBest ? (
          <span className="runtime-badge runtime-badge--success">Best known instruction</span>
        ) : null}
        {recoveryBadge ? (
          <span className="runtime-badge runtime-badge--warning">{recoveryBadge}</span>
        ) : null}
      </div>

      <dl className="baseline-summary">
        {reachPoint ? (
          <>
            <div className="baseline-summary__row">
              <dt>Planned drive distance</dt>
              <dd>{formatMeters(reachPoint.plannedDriveDistanceMeters, 2)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Travelled distance</dt>
              <dd>{formatMeters(reachPoint.travelledDistanceMeters, 2)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Along-track progress</dt>
              <dd>{formatMeters(reachPoint.alongTrackProgressMeters, 2)}</dd>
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
          <>
            <div className="baseline-summary__row">
              <dt>Target distance</dt>
              <dd>{formatMeters(attempt.metrics.targetDistanceMeters, 1)}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Actual distance</dt>
              <dd>{formatMeters(attempt.metrics.actualDistanceMeters)}</dd>
            </div>
          </>
        )}
        <div className="baseline-summary__row">
          <dt>Error</dt>
          <dd>{formatSignedMeters(attempt.metrics.errorMeters)}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Duration</dt>
          <dd>{formatDurationMs(attempt.metrics.durationMs)}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Score / reward</dt>
          <dd className="mono-inline">{attempt.score.value.toLocaleString()}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Update reason</dt>
          <dd>{patchReason}</dd>
        </div>
        {phaseEvidence ? (
          <>
            <div className="baseline-summary__row">
              <dt>Patched phase</dt>
              <dd>{phaseEvidence.patchedPhase.replaceAll("_", " ")}</dd>
            </div>
            {phaseEvidence.frozenPhase ? (
              <div className="baseline-summary__row">
                <dt>Frozen phase</dt>
                <dd>{phaseEvidence.frozenPhase.replaceAll("_", " ")}</dd>
              </div>
            ) : null}
            <div className="baseline-summary__row">
              <dt>Heading gate</dt>
              <dd>
                {phaseEvidence.headingGate} ({phaseEvidence.headingErrorDeg.toFixed(1)}°)
              </dd>
            </div>
            {phaseEvidence.scaleFactor ? (
              <div className="baseline-summary__row">
                <dt>Drive scale</dt>
                <dd>{phaseEvidence.scaleFactor.toFixed(2)}×</dd>
              </div>
            ) : null}
          </>
        ) : null}
        {props.mode === "run" ? (
          <div className="baseline-summary__row">
            <dt>Policy checkpoint</dt>
            <dd>
              v{props.data.policy.before.policyVersion}
              {props.data.policy.before.checkpointId
                ? ` (${props.data.policy.before.checkpointId})`
                : ""}
            </dd>
          </div>
        ) : null}
      </dl>

      <InstructionPhasesPanel script={attempt.script} title="Instruction phases" />

      <details className="runtime-advanced">
        <summary>Raw module commands</summary>
        <pre className="code-block code-block--compact">
          {JSON.stringify(attempt.script.commands, null, 2)}
        </pre>
      </details>

      <p className="panel__label">Telemetry summary</p>
      <dl className="baseline-summary baseline-summary--compact">
        <div className="baseline-summary__row">
          <dt>Samples</dt>
          <dd>{attempt.telemetrySummary.sampleCount}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Duration</dt>
          <dd>{formatDurationMs(attempt.telemetrySummary.durationMs)}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Final distance</dt>
          <dd>{formatMeters(attempt.telemetrySummary.finalDistanceMeters)}</dd>
        </div>
      </dl>

      {attempt.reason ? <p className="sample-reason">{attempt.reason}</p> : null}

      {props.mode === "run" && props.data.instructionPatch && !props.data.safetyRecovery.applied ? (
        <>
          <p className="panel__label">AI proposal evidence</p>
          <p className="panel__body panel__body--muted">{props.data.instructionPatch.rationale}</p>
        </>
      ) : null}

      {props.mode === "train" ? (
        <>
          <p className="panel__label">AI session evidence</p>
          <dl className="baseline-summary baseline-summary--compact">
            <div className="baseline-summary__row">
              <dt>Controller</dt>
              <dd>{describeProductControllerEvidence(props.data.localAi)}</dd>
            </div>
            {"experiencesSubmitted" in props.data.localAi ? (
              <div className="baseline-summary__row">
                <dt>Experiences submitted</dt>
                <dd>{props.data.localAi.experiencesSubmitted}</dd>
              </div>
            ) : null}
            {"trainUpdateStatus" in props.data.localAi ? (
              <div className="baseline-summary__row">
                <dt>Policy update</dt>
                <dd>{formatTrainUpdateStatus(props.data.localAi.trainUpdateStatus)}</dd>
              </div>
            ) : null}
            {props.data.localAi.enabled &&
            props.data.localAi.available &&
            props.data.localAi.safetyGuard ? (
              <div className="baseline-summary__row">
                <dt>Safety guard</dt>
                <dd>
                  {formatProductSafetyGuardAction(props.data.localAi.safetyGuard.action)} —{" "}
                  {props.data.localAi.safetyGuard.reason}
                </dd>
              </div>
            ) : null}
          </dl>
        </>
      ) : null}
    </section>
  );
}
