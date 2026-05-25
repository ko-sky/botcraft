import type { ZodError } from "zod";

import type { CompilerIssue } from "@modubot/compiler";
import type { ValidationIssue } from "@modubot/domain";

/** Pipeline stage where a product request failed before returning success data. */
export type ProductPipelinePhase = "parse" | "compile" | "validate" | "simulate";

/** Machine-readable product API error codes. */
export const PRODUCT_ERROR_CODES = {
  INVALID_REQUEST: "INVALID_REQUEST",
  MISSION_PARSE_FAILED: "MISSION_PARSE_FAILED",
  SCRIPT_COMPILE_FAILED: "SCRIPT_COMPILE_FAILED",
  SCRIPT_VALIDATION_FAILED: "SCRIPT_VALIDATION_FAILED",
  SIMULATION_FAILED: "SIMULATION_FAILED",
  TRAINING_FAILED: "TRAINING_FAILED",
  LOCAL_AI_UNAVAILABLE: "LOCAL_AI_UNAVAILABLE",
  AI_CONTROLLER_UNAVAILABLE: "AI_CONTROLLER_UNAVAILABLE",
  AI_LEARNING_RESET_UNAVAILABLE: "AI_LEARNING_RESET_UNAVAILABLE",
  AI_PROPOSAL_REJECTED: "AI_PROPOSAL_REJECTED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ProductErrorCode = (typeof PRODUCT_ERROR_CODES)[keyof typeof PRODUCT_ERROR_CODES];

/** Structured issue attached to product error responses. */
export type ProductApiIssue = {
  code: string;
  message: string;
  path?: string;
};

export type ProductErrorDetails = {
  code: ProductErrorCode;
  message: string;
  phase?: ProductPipelinePhase;
  issues?: ProductApiIssue[];
  details?: Record<string, unknown>;
};

export type ProductErrorResponse = {
  ok: false;
  requestId: string;
  error: ProductErrorDetails;
};

export type ProductSuccessResponse<T> = {
  ok: true;
  requestId: string;
  data: T;
};

export type ProductResponse<T> = ProductSuccessResponse<T> | ProductErrorResponse;

/** Creates a correlation id for product responses. */
export function createProductRequestId(): string {
  return crypto.randomUUID();
}

/** Maps pipeline phase to the primary product error code. */
export function productErrorCodeForPhase(phase: ProductPipelinePhase): ProductErrorCode {
  switch (phase) {
    case "parse":
      return PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED;
    case "compile":
      return PRODUCT_ERROR_CODES.SCRIPT_COMPILE_FAILED;
    case "validate":
      return PRODUCT_ERROR_CODES.SCRIPT_VALIDATION_FAILED;
    case "simulate":
      return PRODUCT_ERROR_CODES.SIMULATION_FAILED;
  }
}

/** HTTP status for product error codes. */
export function getHttpStatusForProductError(code: ProductErrorCode): number {
  switch (code) {
    case PRODUCT_ERROR_CODES.INVALID_REQUEST:
      return 400;
    case PRODUCT_ERROR_CODES.INTERNAL_ERROR:
      return 500;
    case PRODUCT_ERROR_CODES.TRAINING_FAILED:
      return 422;
    case PRODUCT_ERROR_CODES.LOCAL_AI_UNAVAILABLE:
    case PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE:
    case PRODUCT_ERROR_CODES.AI_LEARNING_RESET_UNAVAILABLE:
      return 503;
    default:
      return 422;
  }
}

export function mapCompilerIssueToProductIssue(issue: CompilerIssue): ProductApiIssue {
  return {
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  };
}

export function mapValidationIssueToProductIssue(issue: ValidationIssue): ProductApiIssue {
  return {
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  };
}

export function mapZodErrorToProductIssues(error: ZodError): ProductApiIssue[] {
  return error.issues.map((issue) => ({
    code: "INVALID_REQUEST_FIELD",
    message: issue.message,
    ...(issue.path.length > 0 ? { path: issue.path.join(".") } : {}),
  }));
}

export function buildProductSuccess<T>(requestId: string, data: T): ProductSuccessResponse<T> {
  return {
    ok: true,
    requestId,
    data,
  };
}

export function buildProductError(params: {
  requestId: string;
  code: ProductErrorCode;
  message: string;
  phase?: ProductPipelinePhase;
  issues?: ProductApiIssue[];
  details?: Record<string, unknown>;
}): ProductErrorResponse {
  return {
    ok: false,
    requestId: params.requestId,
    error: {
      code: params.code,
      message: params.message,
      ...(params.phase !== undefined ? { phase: params.phase } : {}),
      ...(params.issues !== undefined && params.issues.length > 0 ? { issues: params.issues } : {}),
      ...(params.details !== undefined ? { details: params.details } : {}),
    },
  };
}

export function buildInvalidRequestError(
  requestId: string,
  issues: ProductApiIssue[],
  message = "Request body validation failed.",
): ProductErrorResponse {
  return buildProductError({
    requestId,
    code: PRODUCT_ERROR_CODES.INVALID_REQUEST,
    message,
    issues,
  });
}

export function buildPipelineError(params: {
  requestId: string;
  phase: ProductPipelinePhase;
  message: string;
  issues: ProductApiIssue[];
  details?: Record<string, unknown>;
}): ProductErrorResponse {
  return buildProductError({
    requestId: params.requestId,
    code: productErrorCodeForPhase(params.phase),
    phase: params.phase,
    message: params.message,
    issues: params.issues,
    ...(params.details !== undefined ? { details: params.details } : {}),
  });
}

export function buildInternalError(
  requestId: string,
  message = "An unexpected error occurred.",
): ProductErrorResponse {
  return buildProductError({
    requestId,
    code: PRODUCT_ERROR_CODES.INTERNAL_ERROR,
    message,
  });
}

export function isProductErrorResponse(value: unknown): value is ProductErrorResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<ProductErrorResponse>;
  return (
    candidate.ok === false &&
    typeof candidate.requestId === "string" &&
    candidate.error !== undefined
  );
}

export function isProductSuccessResponse<T>(
  value: ProductResponse<T>,
): value is ProductSuccessResponse<T> {
  return value.ok;
}
