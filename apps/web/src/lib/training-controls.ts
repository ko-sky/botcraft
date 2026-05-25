export const TRAINING_BUDGET_OPTIONS = [50, 100, 300] as const;
export const TRAINING_BATCH_SIZE_OPTIONS = [5, 10, 20] as const;

export type TrainingBudgetOption = (typeof TRAINING_BUDGET_OPTIONS)[number];
export type TrainingBatchSizeOption = (typeof TRAINING_BATCH_SIZE_OPTIONS)[number];

export function sanitizeTrainingNumberInput(
  value: string,
  params: { min: number; max: number; fallback: number },
): number {
  const parsed = Number.parseInt(value.replace(/^0+(?=\d)/, ""), 10);

  if (!Number.isFinite(parsed)) {
    return params.fallback;
  }

  return Math.min(params.max, Math.max(params.min, parsed));
}

export function coerceTrainingBudget(value: number): TrainingBudgetOption {
  if (value <= 50) {
    return 50;
  }

  if (value <= 100) {
    return 100;
  }

  return 300;
}

export function coerceTrainingBatchSize(value: number): TrainingBatchSizeOption {
  if (value <= 5) {
    return 5;
  }

  if (value <= 10) {
    return 10;
  }

  return 20;
}
