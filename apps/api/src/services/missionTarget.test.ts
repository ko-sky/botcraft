import { describe, expect, it } from "vitest";

import { resolveProductMissionText } from "./missionTarget.js";

describe("resolveProductMissionText", () => {
  it("uses mission text when no target point", () => {
    expect(resolveProductMissionText({ missionText: " drive 10 meters " })).toBe("drive 10 meters");
  });

  it("derives distance from target point", () => {
    expect(
      resolveProductMissionText({
        missionText: "ignored",
        targetPoint: { x: 10, y: 0 },
      }),
    ).toBe("drive 10 meters");
  });
});
