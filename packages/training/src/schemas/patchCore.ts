import { z } from "zod";

export const scriptPatchAxisSchema = z.enum(["durationMs", "speed"]);

export type ScriptPatchAxis = z.infer<typeof scriptPatchAxisSchema>;

export const moduleScriptPatchStatusSchema = z.enum(["patched", "no_patch", "rejected"]);

export type ModuleScriptPatchStatus = z.infer<typeof moduleScriptPatchStatusSchema>;
