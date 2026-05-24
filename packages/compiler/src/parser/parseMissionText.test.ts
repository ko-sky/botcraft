import { DEFAULT_MISSION_TOLERANCE_METERS } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { MISSION_PARSE_CODES, parseMissionText } from "./parseMissionText.js";

const expectedDrive10m = {
  type: "drive_distance" as const,
  direction: "forward" as const,
  distanceMeters: 10,
  toleranceMeters: DEFAULT_MISSION_TOLERANCE_METERS,
};

describe("parseMissionText", () => {
  it.each([
    ["drive 10 meters", expectedDrive10m],
    [
      "drive forward 10m",
      {
        ...expectedDrive10m,
      },
    ],
    [
      "go 2.5m",
      {
        type: "drive_distance" as const,
        direction: "forward" as const,
        distanceMeters: 2.5,
        toleranceMeters: DEFAULT_MISSION_TOLERANCE_METERS,
      },
    ],
    ["проедь 10 метров", expectedDrive10m],
    ["проедь вперед 10м", expectedDrive10m],
  ])('parses "%s"', (input, expectedIntent) => {
    const result = parseMissionText(input);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.intent).toEqual(expectedIntent);
  });

  it("rejects empty text", () => {
    const result = parseMissionText("   ");

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe(MISSION_PARSE_CODES.EMPTY_INPUT);
  });

  it("rejects text without distance", () => {
    const result = parseMissionText("drive forward");

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe(MISSION_PARSE_CODES.NO_DISTANCE_FOUND);
  });

  it("rejects zero distance", () => {
    const result = parseMissionText("drive 0 meters");

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe(MISSION_PARSE_CODES.INVALID_DISTANCE);
  });

  it("rejects unsupported mission type", () => {
    const result = parseMissionText("rotate 90 degrees");

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe(MISSION_PARSE_CODES.UNSUPPORTED_MISSION);
  });

  it("rejects ambiguous forward/backward directions", () => {
    const result = parseMissionText("drive forward backward 10 meters");

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe(MISSION_PARSE_CODES.AMBIGUOUS_COMMAND);
  });

  it("parses explicit backward direction", () => {
    const result = parseMissionText("drive backward 5 meters");

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.intent).toEqual({
      type: "drive_distance",
      direction: "backward",
      distanceMeters: 5,
      toleranceMeters: DEFAULT_MISSION_TOLERANCE_METERS,
    });
  });
});
