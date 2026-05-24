import { describe, expect, it } from "vitest";

import { MODUBOT_APP_NAME, MODUBOT_MVP_NAME, SHARED_PACKAGE_READY } from "./index.js";

describe("@modubot/shared", () => {
  it("exports readiness marker", () => {
    expect(SHARED_PACKAGE_READY).toBe(true);
  });

  it("exports app branding constants", () => {
    expect(MODUBOT_APP_NAME).toBe("ModuBot AI");
    expect(MODUBOT_MVP_NAME).toBe("Drive 10m Training Lab");
  });
});
