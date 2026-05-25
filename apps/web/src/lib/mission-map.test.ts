import { describe, expect, it } from "vitest";

import {
  derivePlannedMissionCopy,
  distanceToTargetMeters,
  MISSION_MAP_START,
  svgToWorld,
  worldToSvg,
} from "./mission-map";

describe("mission-map helpers", () => {
  it("derives straight drive mission when target is ahead on +X from center", () => {
    expect(derivePlannedMissionCopy({ x: 35, y: 25 })).toBe("Planned mission: drive 10.00 m");
  });

  it("derives turn + drive mission for off-axis target", () => {
    expect(derivePlannedMissionCopy({ x: 25, y: 35 })).toMatch(
      /^Planned mission: turn .+ → drive 10\.00 m$/,
    );
  });

  it("converts world and svg coordinates", () => {
    const svg = worldToSvg(10, 5);
    const world = svgToWorld(svg.x, svg.y);
    expect(world.x).toBeCloseTo(10);
    expect(world.y).toBeCloseTo(5);
  });

  it("computes distance from centered start to target", () => {
    expect(distanceToTargetMeters({ x: 28, y: 29 })).toBe(5);
    expect(MISSION_MAP_START).toEqual({ x: 25, y: 25, headingRad: 0 });
  });
});
