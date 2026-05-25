import { describe, expect, it } from "vitest";

import { resolveProductMissionText } from "./missionTarget.js";

describe("resolveProductMissionText", () => {
  it("uses mission text when no target point", () => {
    expect(resolveProductMissionText({ missionText: " drive 10 meters " })).toBe("drive 10 meters");
  });

  it("returns honest turn+drive copy for off-axis target from centered start", () => {
    expect(
      resolveProductMissionText({
        missionText: "ignored",
        targetPoint: { x: 10, y: 0 },
      }),
    ).toMatch(/^Planned mission: turn .+ → drive .+ m$/);
  });

  it("returns drive-only copy when target is ahead on +X from center", () => {
    expect(
      resolveProductMissionText({
        missionText: "ignored",
        targetPoint: { x: 35, y: 25 },
      }),
    ).toBe("Planned mission: drive 10.00 m");
  });
});
