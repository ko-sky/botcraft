"use client";

import type { PointerEvent } from "react";

import type { AttemptPathView } from "../lib/attempt-paths";
import {
  MISSION_MAP_HEIGHT_M,
  MISSION_MAP_START,
  MISSION_MAP_SUCCESS_RADIUS_M,
  MISSION_MAP_WIDTH_M,
  type MapTargetPoint,
  svgToWorld,
  worldToSvg,
} from "../lib/mission-map";

type MissionMap2DProps = {
  target: MapTargetPoint | null;
  onSelectTarget: (target: MapTargetPoint) => void;
  disabled?: boolean;
  attemptPaths?: readonly AttemptPathView[];
  selectedAttemptId?: string | null;
  onSelectAttempt?: (runId: string) => void;
};

function AttemptPathLayer({
  path,
  selected,
  onSelectAttempt,
}: {
  path: AttemptPathView;
  selected: boolean;
  onSelectAttempt?: (runId: string) => void;
}) {
  const startSvg = worldToSvg(path.start.x, path.start.y);
  const endSvg = worldToSvg(path.end.x, path.end.y);

  const handlePointerDown = (event: PointerEvent<SVGGElement>): void => {
    event.stopPropagation();
    onSelectAttempt?.(path.runId);
  };

  const pathClass = selected
    ? "mission-map__path mission-map__path--selected"
    : "mission-map__path mission-map__path--alternate";

  return (
    <g className="mission-map__path-group" onPointerDown={handlePointerDown}>
      <line
        className={`${pathClass} mission-map__path-hit`}
        x1={startSvg.x}
        y1={startSvg.y}
        x2={endSvg.x}
        y2={endSvg.y}
      />
      <line
        className={pathClass}
        x1={startSvg.x}
        y1={startSvg.y}
        x2={endSvg.x}
        y2={endSvg.y}
        pointerEvents="none"
      />
      <circle
        className={`mission-map__path-end ${selected ? "mission-map__path-end--selected" : ""}`}
        cx={endSvg.x}
        cy={endSvg.y}
        r={selected ? 0.55 : 0.4}
        pointerEvents="none"
      />
      {path.isBest ? (
        <g
          className="mission-map__path-best"
          transform={`translate(${endSvg.x + 0.9} ${endSvg.y - 0.9})`}
          pointerEvents="none"
        >
          <circle r={0.55} />
          <text y={0.18} textAnchor="middle">
            ★
          </text>
        </g>
      ) : null}
    </g>
  );
}

export function MissionMap2D({
  target,
  onSelectTarget,
  disabled = false,
  attemptPaths = [],
  selectedAttemptId = null,
  onSelectAttempt,
}: MissionMap2DProps) {
  const startSvg = worldToSvg(MISSION_MAP_START.x, MISSION_MAP_START.y);
  const targetSvg = target !== null ? worldToSvg(target.x, target.y) : null;

  const sortedPaths = [...attemptPaths].sort((left, right) => {
    const leftSelected = left.runId === selectedAttemptId;
    const rightSelected = right.runId === selectedAttemptId;
    if (leftSelected === rightSelected) {
      return left.runIndex - right.runIndex;
    }
    return leftSelected ? 1 : -1;
  });

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>): void => {
    if (disabled) {
      return;
    }

    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const scaleX = MISSION_MAP_WIDTH_M / rect.width;
    const scaleY = MISSION_MAP_HEIGHT_M / rect.height;
    const svgX = (event.clientX - rect.left) * scaleX;
    const svgY = (event.clientY - rect.top) * scaleY;

    onSelectTarget(svgToWorld(svgX, svgY));
  };

  return (
    <div className="mission-map">
      <svg
        className="mission-map__canvas"
        viewBox={`0 0 ${MISSION_MAP_WIDTH_M} ${MISSION_MAP_HEIGHT_M}`}
        role="img"
        aria-label="2D mission field — click to place target"
        onPointerDown={handlePointerDown}
      >
        <rect
          className="mission-map__field"
          x={0}
          y={0}
          width={MISSION_MAP_WIDTH_M}
          height={MISSION_MAP_HEIGHT_M}
          rx={1}
        />
        <g className="mission-map__grid" aria-hidden="true">
          {[10, 20, 30, 40].map((tick) => (
            <g key={tick}>
              <line x1={tick} y1={0} x2={tick} y2={MISSION_MAP_HEIGHT_M} />
              <line x1={0} y1={tick} x2={MISSION_MAP_WIDTH_M} y2={tick} />
            </g>
          ))}
        </g>
        {targetSvg !== null ? (
          <circle
            className="mission-map__success-radius"
            cx={targetSvg.x}
            cy={targetSvg.y}
            r={MISSION_MAP_SUCCESS_RADIUS_M}
          />
        ) : null}
        {sortedPaths.map((path) => (
          <AttemptPathLayer
            key={path.runId}
            path={path}
            selected={path.runId === selectedAttemptId}
            {...(onSelectAttempt ? { onSelectAttempt } : {})}
          />
        ))}
        <g className="mission-map__start" transform={`translate(${startSvg.x} ${startSvg.y})`}>
          <polygon points="0,-1.2 0.9,0.9 -0.9,0.9" />
          <circle r={0.35} className="mission-map__start-dot" />
        </g>
        {targetSvg !== null ? (
          <g className="mission-map__target" transform={`translate(${targetSvg.x} ${targetSvg.y})`}>
            <circle r={0.55} />
            <line x1={-0.8} y1={0} x2={0.8} y2={0} />
            <line x1={0} y1={-0.8} x2={0} y2={0.8} />
          </g>
        ) : null}
      </svg>
      <p className="panel__body panel__body--muted mission-map__hint">
        {disabled
          ? "Map interaction disabled while a request is running."
          : attemptPaths.length > 0
            ? "Click a path or attempt row to inspect. Click empty field to move target."
            : "Click the field to place the mission target."}
      </p>
    </div>
  );
}
