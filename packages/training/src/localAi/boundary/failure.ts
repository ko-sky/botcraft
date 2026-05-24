import type {
  LocalAiControllerFailure,
  LocalAiControllerFailureReason,
  LocalAiFallbackBehavior,
  LocalAiProposalRejection,
} from "./schemas.js";
import { localAiControllerFailureSchema } from "./schemas.js";

export function buildLocalAiControllerFailure(params: {
  reason: LocalAiControllerFailureReason;
  message: string;
  fallback?: LocalAiFallbackBehavior;
  rejection?: LocalAiProposalRejection;
}): LocalAiControllerFailure {
  return localAiControllerFailureSchema.parse({
    reason: params.reason,
    message: params.message,
    fallback: params.fallback ?? "skip_patch",
    ...(params.rejection !== undefined ? { rejection: params.rejection } : {}),
  });
}
