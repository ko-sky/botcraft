import { formatDurationMs } from "../lib/formatters";
import type { ModuleScriptSummary } from "../lib/product-api";
import {
  formatPerModuleSegmentCommands,
  formatStraightDriveSegmentationSummary,
  summarizeStraightDriveSegmentation,
} from "../lib/straight-drive-segmentation";

type StraightDriveSegmentationPanelProps = {
  script: ModuleScriptSummary;
  title?: string;
};

export function StraightDriveSegmentationPanel({
  script,
  title = "Movement segmentation",
}: StraightDriveSegmentationPanelProps) {
  const summary = summarizeStraightDriveSegmentation(script.commands);

  return (
    <>
      <p className="panel__label">{title}</p>
      <dl className="baseline-summary">
        <div className="baseline-summary__row">
          <dt>Segments</dt>
          <dd>{formatStraightDriveSegmentationSummary(summary)}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Total duration</dt>
          <dd>{formatDurationMs(summary.totalDurationMs)}</dd>
        </div>
        <div className="baseline-summary__row">
          <dt>Segment duration limit</dt>
          <dd>{formatDurationMs(summary.maxSegmentDurationMs)}</dd>
        </div>
      </dl>
      {summary.segmented ? (
        <>
          <p className="panel__label">Per-module segment sequence</p>
          <pre className="code-block code-block--compact">
            {formatPerModuleSegmentCommands(script.commands)}
          </pre>
        </>
      ) : null}
    </>
  );
}
