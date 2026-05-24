import type { DriveDistanceMissionIntent } from "@modubot/domain";
import {
  DEFAULT_MISSION_TOLERANCE_METERS,
  driveDistanceMissionIntentSchema,
} from "@modubot/domain";

import type { CompilerIssue, MissionParseResult } from "../types/compilerTypes.js";

export const MISSION_PARSE_CODES = {
  EMPTY_INPUT: "EMPTY_INPUT",
  UNSUPPORTED_MISSION: "UNSUPPORTED_MISSION",
  NO_DISTANCE_FOUND: "NO_DISTANCE_FOUND",
  INVALID_DISTANCE: "INVALID_DISTANCE",
  AMBIGUOUS_COMMAND: "AMBIGUOUS_COMMAND",
  SCHEMA_REJECTED: "SCHEMA_REJECTED",
} as const;

type ParsedDriveDistance = {
  direction: DriveDistanceMissionIntent["direction"];
  distanceMeters: number;
  toleranceMeters: number;
};

const MISSION_VERBS = String.raw`(?:drive|go|проедь)`;
const DISTANCE_UNITS = String.raw`(?:meters?|metres?|m\.?|метр(?:а|ов)?|м\.?)`;
const DISTANCE = String.raw`(?<distance>\d+(?:\.\d+)?)`;
const DIRECTION = String.raw`(?<direction>forward|backward|вперед|назад)`;

type DrivePattern = {
  regex: RegExp;
  direction: (match: RegExpMatchArray) => DriveDistanceMissionIntent["direction"] | undefined;
};

const DRIVE_DISTANCE_PATTERNS: DrivePattern[] = [
  {
    regex: new RegExp(String.raw`^${MISSION_VERBS}\s+${DISTANCE}\s*${DISTANCE_UNITS}$`, "iu"),
    direction: () => "forward",
  },
  {
    regex: new RegExp(
      String.raw`^${MISSION_VERBS}\s+${DIRECTION}\s+${DISTANCE}\s*${DISTANCE_UNITS}$`,
      "iu",
    ),
    direction: (match) => mapDirection(match.groups?.direction),
  },
  {
    regex: new RegExp(
      String.raw`^${MISSION_VERBS}\s+${DISTANCE}\s*${DISTANCE_UNITS}\s+${DIRECTION}$`,
      "iu",
    ),
    direction: (match) => mapDirection(match.groups?.direction),
  },
];

function normalizeInput(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function mapDirection(
  raw: string | undefined,
): DriveDistanceMissionIntent["direction"] | undefined {
  if (raw === undefined) {
    return undefined;
  }

  const normalized = raw.toLowerCase();

  if (normalized === "forward" || normalized === "вперед") {
    return "forward";
  }

  if (normalized === "backward" || normalized === "назад") {
    return "backward";
  }

  return undefined;
}

function parseDistanceMeters(raw: string): number | undefined {
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function hasMissionVerb(text: string): boolean {
  return new RegExp(String.raw`\b(?:drive|go|проедь)\b`, "iu").test(text);
}

function hasConflictingDirections(text: string): boolean {
  const forward = /\b(?:forward|вперед)\b/iu.test(text);
  const backward = /\b(?:backward|назад)\b/iu.test(text);
  return forward && backward;
}

function parseKey(parsed: ParsedDriveDistance): string {
  return `${parsed.direction}:${parsed.distanceMeters}:${parsed.toleranceMeters}`;
}

function tryParseDriveDistance(text: string): ParsedDriveDistance | CompilerIssue[] {
  if (hasConflictingDirections(text)) {
    return [
      {
        code: MISSION_PARSE_CODES.AMBIGUOUS_COMMAND,
        message: "Mission text contains conflicting forward and backward directions.",
        path: "direction",
      },
    ];
  }

  const matches: ParsedDriveDistance[] = [];

  for (const pattern of DRIVE_DISTANCE_PATTERNS) {
    const match = text.match(pattern.regex);
    if (!match) {
      continue;
    }

    const rawDistance = match.groups?.distance ?? "";
    const numericDistance = Number.parseFloat(rawDistance);

    if (!Number.isFinite(numericDistance)) {
      return [
        {
          code: MISSION_PARSE_CODES.NO_DISTANCE_FOUND,
          message: "Mission text does not contain a numeric distance.",
          path: "distanceMeters",
        },
      ];
    }

    if (numericDistance <= 0) {
      return [
        {
          code: MISSION_PARSE_CODES.INVALID_DISTANCE,
          message: "Mission distance must be greater than zero.",
          path: "distanceMeters",
        },
      ];
    }

    const distanceMeters = parseDistanceMeters(rawDistance);
    if (distanceMeters === undefined) {
      return [
        {
          code: MISSION_PARSE_CODES.INVALID_DISTANCE,
          message: "Mission distance must be a positive number.",
          path: "distanceMeters",
        },
      ];
    }

    const direction = pattern.direction(match);
    if (direction === undefined) {
      continue;
    }

    matches.push({
      direction,
      distanceMeters,
      toleranceMeters: DEFAULT_MISSION_TOLERANCE_METERS,
    });
  }

  if (matches.length === 0) {
    if (hasMissionVerb(text)) {
      return [
        {
          code: MISSION_PARSE_CODES.NO_DISTANCE_FOUND,
          message: "Mission verb recognized, but no valid distance and unit were found.",
          path: "distanceMeters",
        },
      ];
    }

    return [
      {
        code: MISSION_PARSE_CODES.UNSUPPORTED_MISSION,
        message:
          'Unsupported mission text. MVP accepts drive-distance phrases like "drive 10 meters" or "проедь 10 метров".',
        path: "sourceText",
      },
    ];
  }

  const unique = new Set(matches.map(parseKey));
  if (unique.size > 1) {
    return [
      {
        code: MISSION_PARSE_CODES.AMBIGUOUS_COMMAND,
        message: "Mission text matches multiple conflicting drive-distance interpretations.",
        path: "sourceText",
      },
    ];
  }

  return matches[0]!;
}

/** Parses natural-language mission text into a validated {@link MissionIntent}. */
export function parseMissionText(text: string): MissionParseResult {
  const sourceText = normalizeInput(text);

  if (sourceText.length === 0) {
    return {
      ok: false,
      issues: [
        {
          code: MISSION_PARSE_CODES.EMPTY_INPUT,
          message: "Mission text must not be empty.",
          path: "sourceText",
        },
      ],
    };
  }

  const parsed = tryParseDriveDistance(sourceText);

  if (Array.isArray(parsed)) {
    return { ok: false, issues: parsed };
  }

  const schemaResult = driveDistanceMissionIntentSchema.safeParse({
    type: "drive_distance",
    direction: parsed.direction,
    distanceMeters: parsed.distanceMeters,
    toleranceMeters: parsed.toleranceMeters,
  });

  if (!schemaResult.success) {
    return {
      ok: false,
      issues: schemaResult.error.issues.map((issue) => ({
        code: MISSION_PARSE_CODES.SCHEMA_REJECTED,
        message: issue.message,
        path: issue.path.join("."),
      })),
    };
  }

  return {
    ok: true,
    intent: schemaResult.data,
    sourceText,
  };
}
