import type { LocalAiActiveSessionEvidence } from "../api/sessionEvidence.js";
import type { LocalAiControllerClient, LocalAiControllerMetadata } from "../client/types.js";
import {
  buildLocalAiLearningEvaluationMetrics,
  buildLocalAiLearningEvidenceFromSessions,
  type LocalAiLearningEvaluationMetrics,
  type LocalAiSuggestProbeResult,
} from "./buildLearningEvidenceFromSessions.js";
import type { LocalAiLearningEvidence } from "./evidenceSchemas.js";
import {
  evaluateSelfLearningAcceptance,
  withSelfLearningCriteria,
  type SelfLearningAcceptanceReport,
} from "./evaluateSelfLearning.js";

export type LocalAiLearningEvaluationResult = {
  metadataBefore: LocalAiControllerMetadata;
  metadataAfterFirstTrain: LocalAiControllerMetadata;
  metadataAfterSecondSession: LocalAiControllerMetadata;
  firstSession: LocalAiActiveSessionEvidence;
  secondSession: LocalAiActiveSessionEvidence;
  evidence: LocalAiLearningEvidence;
  report: SelfLearningAcceptanceReport;
  metrics: LocalAiLearningEvaluationMetrics;
  suggestAfterFirstTrain?: LocalAiSuggestProbeResult;
};

export type RunLocalAiLearningEvaluationParams = {
  client: LocalAiControllerClient;
  /** Runs one full local_ai training session (e.g. POST /training/run). */
  runTrainingSession: () => Promise<LocalAiActiveSessionEvidence>;
  /** Optional suggest probe after session 1 train — verifies policyVersionUsed. */
  probeSuggestAfterFirstTrain?: (
    client: LocalAiControllerClient,
    metadataAfterFirstTrain: LocalAiControllerMetadata,
  ) => Promise<LocalAiSuggestProbeResult | undefined>;
  /** Optional baseline suggest magnitude captured before session 1. */
  baselineSuggestChangeMagnitude?: number;
};

/**
 * Multi-session self-learning evaluation harness (EPIC-09 Stream E).
 * Runs two local_ai sessions and verifies policy/checkpoint continuity.
 */
export async function runLocalAiLearningEvaluation(
  params: RunLocalAiLearningEvaluationParams,
): Promise<LocalAiLearningEvaluationResult> {
  const metadataBefore = await params.client.getMetadata();

  const firstSession = await params.runTrainingSession();
  const metadataAfterFirstTrain = await params.client.getMetadata();

  const suggestAfterFirstTrain =
    params.probeSuggestAfterFirstTrain !== undefined
      ? await params.probeSuggestAfterFirstTrain(params.client, metadataAfterFirstTrain)
      : undefined;

  const secondSession = await params.runTrainingSession();
  const metadataAfterSecondSession = await params.client.getMetadata();

  const evidence = withSelfLearningCriteria(
    buildLocalAiLearningEvidenceFromSessions({
      metadataBefore,
      metadataAfterFirstTrain,
      firstSession,
      secondSession,
      ...(suggestAfterFirstTrain !== undefined ? { suggestAfterFirstTrain } : {}),
      ...(params.baselineSuggestChangeMagnitude !== undefined
        ? { baselineSuggestChangeMagnitude: params.baselineSuggestChangeMagnitude }
        : {}),
    }),
  );

  const report = evaluateSelfLearningAcceptance(evidence);

  const metrics = buildLocalAiLearningEvaluationMetrics({
    metadataAfterFirstTrain,
    metadataAfterSecondSession,
    firstSession,
    secondSession,
    ...(suggestAfterFirstTrain !== undefined ? { suggestAfterFirstTrain } : {}),
    ...(params.baselineSuggestChangeMagnitude !== undefined
      ? { baselineSuggestChangeMagnitude: params.baselineSuggestChangeMagnitude }
      : {}),
  });

  return {
    metadataBefore,
    metadataAfterFirstTrain,
    metadataAfterSecondSession,
    firstSession,
    secondSession,
    evidence,
    report,
    metrics,
    ...(suggestAfterFirstTrain !== undefined ? { suggestAfterFirstTrain } : {}),
  };
}
