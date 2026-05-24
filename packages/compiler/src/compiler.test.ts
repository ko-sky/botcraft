import { describe, expect, it } from "vitest";

import { parseMissionText } from "./index.js";

describe("@modubot/compiler pipeline", () => {
  it('parses "drive 10 meters" into DriveDistanceMissionIntent', () => {
    const result = parseMissionText("drive 10 meters");

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.sourceText).toBe("drive 10 meters");
    expect(result.intent).toEqual({
      type: "drive_distance",
      direction: "forward",
      distanceMeters: 10,
      toleranceMeters: 0.2,
    });
  });

  it("rejects unsupported mission text deterministically", () => {
    const result = parseMissionText("rotate 90 degrees");

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe("UNSUPPORTED_MISSION");
  });
});
