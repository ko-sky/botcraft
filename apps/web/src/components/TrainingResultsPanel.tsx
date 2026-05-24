/**
 * Legacy debug panel for POST /training/run regression.
 * Not mounted in the EPIC-10 product UI — MissionRuntimeLab uses AttemptExplorer (AI-only).
 */
"use client";

import { formatImprovementSummaryCopy, formatStopReason } from "../lib/improvement-formatters";
import { formatDurationMs, formatMeters, formatSignedMeters } from "../lib/formatters";
import {
  buildSelfLearningEvidenceView,
  describeLocalAiEvidence,
  formatLocalAiDisabledReason,
  formatTrainUpdateStatus,
  formatTrainingStrategyId,
} from "../lib/local-ai-formatters";
import { formatProductInstructionSource } from "../lib/product-ai-formatters";
import {
  buildScriptCommandDiff,
  formatPatchSource,
  prettyPrintModuleScript,
  resolveRunInstructionUpdateReason,
} from "../lib/script-diff";
import type { TrainingPatchStrategyId, TrainingRunSuccessData } from "../lib/training-api";
import { StraightDriveSegmentationPanel } from "./StraightDriveSegmentationPanel";

type TrainingResultsPanelProps = {
  data: TrainingRunSuccessData;
  requestedStrategy?: TrainingPatchStrategyId;
  requestedFallback?: boolean;
  productAiMode?: boolean;
  policyMetadata?: {
    before: { policyVersion: number; checkpointId?: string };
    after: { policyVersion: number; checkpointId?: string };
    trainUpdateApplied: boolean;
  };
};

function formatPatchChangeSummary(
  change: TrainingRunSuccessData["appliedInstructionPatches"][number]["changes"][number],
): string {
  const scale =
    change.scaleFactor !== undefined ? ` (scale ${change.scaleFactor.toFixed(3)}×)` : "";

  return `${change.moduleId}.${change.field}: ${change.previousValue} → ${change.nextValue}${scale}`;
}

export function TrainingResultsPanel({
  data,
  requestedStrategy,
  requestedFallback,
  productAiMode = false,
  policyMetadata,
}: TrainingResultsPanelProps) {
  const bestRunRecord =
    data.bestRun !== null ? data.runs.find((run) => run.runId === data.bestRun?.runId) : undefined;

  const bestScript = data.bestScript ?? data.initialScript;
  const scriptDiff =
    data.bestScript !== null
      ? buildScriptCommandDiff(data.initialScript, data.bestScript)
      : "No instruction update — best run kept the initial compile.";

  const patchSourceLabel = productAiMode
    ? formatProductInstructionSource(data.trainingStrategy.patchSource)
    : formatPatchSource(data.trainingStrategy.patchSource);
  const aiPatches = data.appliedInstructionPatches.filter(
    (patch) => patch.source === "ai_controller",
  );
  const usedFallback =
    data.localAi.enabled && !data.localAi.available && "usedFallback" in data.localAi;

  const selfLearning = buildSelfLearningEvidenceView(data.localAi, requestedStrategy ?? "local_ai");

  return (
    <>
      <section className="panel panel--runtime-training-summary">
        <h2 className="panel__title">Training Summary</h2>
        <p className="domain-notice">
          Training does not magically solve the mission. It simulates the current instruction,
          measures undershoot or overshoot, applies a bounded patch to motor commands, re-runs, and
          selects the best known instruction by physical result — not by AI self-report.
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
            Stop: {formatStopReason(data.stopReason, data.improvementSummary)}
          </span>
          <span className="runtime-badge runtime-badge--neutral">
            Patch source: {patchSourceLabel}
          </span>
          {!productAiMode && requestedStrategy ? (
            <span className="runtime-badge runtime-badge--neutral">
              Requested: {formatTrainingStrategyId(requestedStrategy)}
            </span>
          ) : null}
          {!productAiMode && usedFallback ? (
            <span className="runtime-badge runtime-badge--warning">Heuristic fallback used</span>
          ) : null}
          {productAiMode && usedFallback ? (
            <span className="runtime-badge runtime-badge--warning">Safety recovery used</span>
          ) : null}
          {productAiMode ? (
            <span className="runtime-badge runtime-badge--neutral">Mode: AI learning</span>
          ) : null}
          {data.improvementSummary.reachedTarget ? (
            <span className="runtime-badge runtime-badge--success">Target reached</span>
          ) : (
            <span className="runtime-badge runtime-badge--warning">Target not reached</span>
          )}
        </div>
        <p className="panel__body panel__body--muted">
          {formatImprovementSummaryCopy(data.improvementSummary)}
        </p>
        {data.stopMessage !== formatImprovementSummaryCopy(data.improvementSummary) ? (
          <p className="panel__body panel__body--muted">{data.stopMessage}</p>
        ) : null}
        <dl className="baseline-summary">
          {productAiMode && policyMetadata ? (
            <>
              <div className="baseline-summary__row">
                <dt>Policy before → after</dt>
                <dd>
                  v{policyMetadata.before.policyVersion}
                  {policyMetadata.before.checkpointId
                    ? ` (${policyMetadata.before.checkpointId})`
                    : ""}{" "}
                  → v{policyMetadata.after.policyVersion}
                  {policyMetadata.after.checkpointId
                    ? ` (${policyMetadata.after.checkpointId})`
                    : ""}
                </dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Train update applied</dt>
                <dd>{policyMetadata.trainUpdateApplied ? "Yes" : "No"}</dd>
              </div>
            </>
          ) : null}
          <div className="baseline-summary__row">
            <dt>Session</dt>
            <dd className="mono-inline">{data.sessionId}</dd>
          </div>
          <div className="baseline-summary__row">
            <dt>Runs</dt>
            <dd>{data.improvementSummary.runCount}</dd>
          </div>
          {!productAiMode && requestedStrategy ? (
            <div className="baseline-summary__row">
              <dt>Requested strategy</dt>
              <dd>{formatTrainingStrategyId(requestedStrategy)}</dd>
            </div>
          ) : null}
          <div className="baseline-summary__row">
            <dt>{productAiMode ? "Instruction patch source" : "Applied patch strategy"}</dt>
            <dd>
              {productAiMode ? (
                patchSourceLabel
              ) : (
                <>
                  <span className="mono-inline">{data.trainingStrategy.id}</span>
                  {" — "}
                  {data.trainingStrategy.description}
                </>
              )}
            </dd>
          </div>
          {!productAiMode ? (
            <div className="baseline-summary__row">
              <dt>Fallback allowed</dt>
              <dd>{requestedFallback ? "Yes" : "No"}</dd>
            </div>
          ) : null}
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
          {data.instructionView.bestKnown ? (
            <div className="baseline-summary__row">
              <dt>Best known instruction</dt>
              <dd>{data.instructionView.bestKnown.selectionReason}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="panel panel--runtime-training-local-ai">
        <h2 className="panel__title">Local AI Evidence</h2>
        <p className="panel__body panel__body--muted">
          Controller access is API-mediated only — the browser never calls{" "}
          <span className="mono-inline">services/controller</span> directly.
        </p>
        <div className="runtime-banner-row">
          {!data.localAi.enabled ? (
            <span className="runtime-badge runtime-badge--neutral">
              {formatLocalAiDisabledReason(data.localAi.reason)}
            </span>
          ) : data.localAi.available ? (
            <span className="runtime-badge runtime-badge--success">Controller available</span>
          ) : (
            <span className="runtime-badge runtime-badge--warning">Controller unavailable</span>
          )}
          {usedFallback ? (
            <span className="runtime-badge runtime-badge--warning">
              {productAiMode ? "Safety recovery used" : "Fallback to heuristic optimizer"}
            </span>
          ) : null}
        </div>
        <dl className="baseline-summary">
          <div className="baseline-summary__row">
            <dt>Evidence summary</dt>
            <dd>{describeLocalAiEvidence(data.localAi)}</dd>
          </div>
          {data.localAi.enabled && data.localAi.available ? (
            <>
              {data.localAi.controllerVersion !== undefined ? (
                <div className="baseline-summary__row">
                  <dt>Controller version</dt>
                  <dd className="mono-inline">{data.localAi.controllerVersion}</dd>
                </div>
              ) : null}
              <div className="baseline-summary__row">
                <dt>Policy version</dt>
                <dd>{data.localAi.policyVersion}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Training steps</dt>
                <dd>{data.localAi.trainingSteps}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Experiences submitted</dt>
                <dd>{data.localAi.experiencesSubmitted}</dd>
              </div>
              <div className="baseline-summary__row">
                <dt>Train/update status</dt>
                <dd>{formatTrainUpdateStatus(data.localAi.trainUpdateStatus)}</dd>
              </div>
            </>
          ) : null}
        </dl>
        {aiPatches.length > 0 ? (
          <>
            <p className="panel__label">AI controller proposals (validated & applied by API)</p>
            <ul className="runtime-issue-list">
              {aiPatches.map((patch, index) => (
                <li key={`${patch.strategyId}-${index}`}>
                  <span className="mono-inline">{patch.status}</span> — {patch.rationale}
                  {patch.changes.length > 0 ? (
                    <ul className="runtime-issue-list">
                      {patch.changes.map((change, changeIndex) => (
                        <li key={`${change.moduleId}-${changeIndex}`}>
                          {formatPatchChangeSummary(change)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : requestedStrategy === "local_ai" && !usedFallback ? (
          <p className="panel__body panel__body--muted">
            No AI-sourced patches were applied in this session.
          </p>
        ) : null}
      </section>

      {!productAiMode ? (
        <section className="panel panel--runtime-training-self-learning">
          <h2 className="panel__title">Self-Learning Evidence</h2>
          <p className="panel__body panel__body--muted">{selfLearning.headline}</p>
          <div className="runtime-banner-row">
            <span className="runtime-badge runtime-badge--neutral">
              Strategy: {selfLearning.strategyLabel}
            </span>
            <span className={`runtime-badge runtime-badge--${selfLearning.controllerStatusTone}`}>
              Controller: {selfLearning.controllerStatusLabel}
            </span>
            {selfLearning.isFallback ? (
              <span className="runtime-badge runtime-badge--warning">Fallback to heuristic</span>
            ) : null}
            {selfLearning.trainUpdateLabel === "Policy updated" ? (
              <span className="runtime-badge runtime-badge--success">Policy updated</span>
            ) : null}
          </div>
          <dl className="baseline-summary">
            <div className="baseline-summary__row">
              <dt>Strategy</dt>
              <dd>{selfLearning.strategyLabel}</dd>
            </div>
            <div className="baseline-summary__row">
              <dt>Controller status</dt>
              <dd>{selfLearning.controllerStatusLabel}</dd>
            </div>
            {selfLearning.showLearningDetails ? (
              <>
                {selfLearning.policyVersionLabel !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Policy version</dt>
                    <dd className="mono-inline">{selfLearning.policyVersionLabel}</dd>
                  </div>
                ) : null}
                {selfLearning.trainUpdateLabel !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Train update</dt>
                    <dd>{selfLearning.trainUpdateLabel}</dd>
                  </div>
                ) : null}
                {selfLearning.experienceCount !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Experience count</dt>
                    <dd>{selfLearning.experienceCount}</dd>
                  </div>
                ) : null}
                {selfLearning.rewardMean !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Reward mean</dt>
                    <dd className="mono-inline">{selfLearning.rewardMean.toFixed(3)}</dd>
                  </div>
                ) : null}
                {selfLearning.lossValue !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Loss</dt>
                    <dd className="mono-inline">{selfLearning.lossValue.toFixed(4)}</dd>
                  </div>
                ) : null}
                {selfLearning.checkpointId !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Checkpoint</dt>
                    <dd className="mono-inline">{selfLearning.checkpointId}</dd>
                  </div>
                ) : null}
                {selfLearning.nextSessionHint !== null ? (
                  <div className="baseline-summary__row">
                    <dt>Next session</dt>
                    <dd>{selfLearning.nextSessionHint}</dd>
                  </div>
                ) : null}
              </>
            ) : null}
          </dl>
        </section>
      ) : null}

      <section className="panel panel--runtime-training-history">
        <h2 className="panel__title">Run History</h2>
        <p className="panel__body panel__body--muted">
          Each row is one simulation with the instruction version (ModuleScript) used at that step.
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
                <th>Instruction update reason</th>
                <th>Best</th>
              </tr>
            </thead>
            <tbody>
              {data.runs.map((run, index) => {
                const previousRun = index > 0 ? data.runs[index - 1] : undefined;
                const isBest = data.bestRun?.runId === run.runId;
                const appliedPatch =
                  index > 0 ? data.appliedInstructionPatches[index - 1] : undefined;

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
                    <td>{resolveRunInstructionUpdateReason(run, previousRun, appliedPatch)}</td>
                    <td>{isBest ? "★ best known" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel panel--runtime-training-best-script">
        <h2 className="panel__title">Best Instruction</h2>
        <p className="panel__body panel__body--muted">
          Best known instruction after training patches — shown as ModuleScript (best script).
        </p>
        <StraightDriveSegmentationPanel script={bestScript} title="Best instruction segmentation" />
        <p className="panel__label">Initial instruction (pretty script)</p>
        <pre className="code-block">{data.prettyScript}</pre>
        <p className="panel__label">Best instruction (pretty script)</p>
        <pre className="code-block">{prettyPrintModuleScript(bestScript)}</pre>
        {bestRunRecord ? (
          <>
            <p className="panel__label">Best run module commands</p>
            <pre className="code-block code-block--compact">
              {JSON.stringify(bestRunRecord.script.commands, null, 2)}
            </pre>
          </>
        ) : null}
      </section>

      <section className="panel panel--runtime-training-diff">
        <h2 className="panel__title">Instruction Patch</h2>
        <p className="panel__body panel__body--muted">
          Module-level parameter changes from initial instruction to best known instruction (script
          diff view).
        </p>
        {data.lastInstructionPatch ? (
          <p className="panel__body panel__body--muted">
            Last patch ({patchSourceLabel}): {data.lastInstructionPatch.rationale}
          </p>
        ) : null}
        <pre className="code-block">{scriptDiff}</pre>
      </section>

      {bestRunRecord ? (
        <section className="panel panel--runtime-training-telemetry">
          <h2 className="panel__title">Telemetry Summary Preview</h2>
          <p className="panel__body panel__body--muted">
            Aggregates from the best known instruction run — not a live replay.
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
