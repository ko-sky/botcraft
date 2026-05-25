import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { EPIC08_SAFETY_INVARIANTS } from "./epic08SafetyAnchor.js";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "../../../..");
const webSrcRoot = join(repoRoot, "apps/web/src");

function collectSourceFiles(directory: string): string[] {
  const entries = readdirSync(directory);
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(directory, entry);
    const stats = statSync(fullPath);

    if (stats.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".test.ts") && !entry.endsWith(".test.tsx")) {
      files.push(fullPath);
    }
  }

  return files;
}

function findForbiddenImports(filePath: string, contents: string): string[] {
  const violations: string[] = [];

  for (const pkg of EPIC08_SAFETY_INVARIANTS.forbiddenWebExecutionImports) {
    const patterns = [
      new RegExp(`from\\s+["']${pkg.replace("/", "\\/")}["']`),
      new RegExp(`import\\s+["']${pkg.replace("/", "\\/")}["']`),
      new RegExp(`require\\(["']${pkg.replace("/", "\\/")}["']\\)`),
    ];

    if (patterns.some((pattern) => pattern.test(contents))) {
      violations.push(pkg);
    }
  }

  if (violations.length > 0) {
    return violations.map((pkg) => `${filePath}: ${pkg}`);
  }

  return [];
}

describe("Web execution boundary (EPIC-08 Stream H)", () => {
  it("does not import server-side execution packages under apps/web/src", () => {
    const files = collectSourceFiles(webSrcRoot);
    expect(files.length).toBeGreaterThan(0);

    const violations = files.flatMap((filePath) =>
      findForbiddenImports(filePath, readFileSync(filePath, "utf8")),
    );

    expect(violations).toEqual([]);
  });

  it("does not embed direct controller HTTP endpoints in web client code", () => {
    const files = collectSourceFiles(webSrcRoot);
    const forbiddenPatterns = [
      { name: "controller port", pattern: /localhost:8081|:8081\b/ },
      { name: "controller host", pattern: /https?:\/\/controller\b/ },
      { name: "controller /suggest fetch", pattern: /fetch\([^)]*\/suggest/ },
      {
        name: "controller /train fetch",
        pattern: /fetch\([^)]*['"`]\/train['"`]/,
      },
    ];

    const violations = files.flatMap((filePath) => {
      const contents = readFileSync(filePath, "utf8");

      return forbiddenPatterns
        .filter(({ pattern }) => pattern.test(contents))
        .map(({ name }) => `${filePath}: ${name}`);
    });

    expect(violations).toEqual([]);
  });

  it("routes AI product endpoints through apps/api only", () => {
    const aiApiPath = join(webSrcRoot, "lib/ai-api.ts");
    const contents = readFileSync(aiApiPath, "utf8");

    expect(contents).toContain("getApiBaseUrl()}/ai/run");
    expect(contents).toContain("getApiBaseUrl()}/ai/train");
    expect(contents).toContain("getApiBaseUrl()}/ai/learning/reset");
    expect(contents).not.toMatch(/8081/);
    expect(contents).not.toMatch(/\/suggest/);
  });

  it("routes training through apps/api only", () => {
    const trainingApiPath = join(webSrcRoot, "lib/training-api.ts");
    const contents = readFileSync(trainingApiPath, "utf8");

    expect(contents).toContain("getApiBaseUrl()}/training/run");
    expect(contents).not.toMatch(/8081/);
  });
});
