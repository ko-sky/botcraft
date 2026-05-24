import { describe, expect, it } from "vitest";

import {
  deriveMissionTextFromTarget,
  distanceToTargetMeters,
  svgToWorld,
  worldToSvg,
} from "./mission-map";

describe("mission-map helpers", () => {
  it("derives drive distance mission from target on +X axis", () => {
    expect(deriveMissionTextFromTarget({ x: 10, y: 0 })).toBe("drive 10 meters");
  });

  it("converts world and svg coordinates", () => {
    const svg = worldToSvg(10, 5);
    const world = svgToWorld(svg.x, svg.y);
    expect(world.x).toBeCloseTo(10);
    expect(world.y).toBeCloseTo(5);
  });

  it("computes distance from start to target", () => {
    expect(distanceToTargetMeters({ x: 3, y: 4 })).toBe(5);
  });
});
