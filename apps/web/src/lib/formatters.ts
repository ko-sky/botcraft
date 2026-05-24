export function formatMeters(value: number, fractionDigits = 3): string {
  return `${value.toFixed(fractionDigits)} m`;
}

export function formatSignedMeters(value: number, fractionDigits = 3): string {
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(fractionDigits)} m`;
}

export function formatDurationMs(value: number): string {
  return `${value.toLocaleString()} ms`;
}

export function formatPercent(value: number, fractionDigits = 1): string {
  return `${value.toFixed(fractionDigits)}%`;
}
