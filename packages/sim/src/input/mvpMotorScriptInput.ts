import type { ModuleScript } from "@modubot/dsl";

/**
 * @deprecated Use {@link ModuleScript} from `@modubot/dsl`.
 * Interim EPIC-03 shape without `version` — retained for backward-compatible exports only.
 */
export type MvpMotorScriptInput = Omit<ModuleScript, "version">;

/** @deprecated Use {@link MotorRotateCommand} from `@modubot/dsl`. */
export type MvpMotorRotateCommand = ModuleScript["commands"][number];

/** @deprecated Use motor module ids from `@modubot/domain`. */
export type MvpMotorModuleId = MvpMotorRotateCommand["moduleId"];
