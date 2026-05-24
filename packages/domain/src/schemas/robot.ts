import { z } from "zod";

export const motorModuleIdSchema = z.enum(["left_motor", "right_motor"]);

export const motorModuleSchema = z.object({
  moduleId: motorModuleIdSchema,
  type: z.literal("motor"),
  maxSpeed: z.number().positive(),
  maxPower: z.number().positive(),
});

export const batteryModuleSchema = z.object({
  moduleId: z.literal("battery"),
  type: z.literal("battery"),
  capacityWh: z.number().positive(),
});

/** Structural body module — optional in MVP fixtures; physics lives on RobotDefinition. */
export const chassisModuleSchema = z.object({
  moduleId: z.literal("chassis"),
  type: z.literal("chassis"),
  widthMeters: z.number().positive(),
  lengthMeters: z.number().positive(),
});

export const robotModuleSchema = z.discriminatedUnion("type", [
  motorModuleSchema,
  batteryModuleSchema,
  chassisModuleSchema,
]);

export const robotPhysicsConfigSchema = z.object({
  massKg: z.number().positive(),
  widthMeters: z.number().positive(),
  lengthMeters: z.number().positive(),
  wheelRadiusMeters: z.number().positive(),
  frictionCoefficient: z.number().nonnegative(),
});

export const robotDefinitionSchema = z.object({
  robotId: z.string().min(1),
  name: z.string().min(1),
  modules: z.array(robotModuleSchema).min(1),
  physics: robotPhysicsConfigSchema,
});

export type MotorModuleId = z.infer<typeof motorModuleIdSchema>;
export type MotorModule = z.infer<typeof motorModuleSchema>;
export type BatteryModule = z.infer<typeof batteryModuleSchema>;
export type ChassisModule = z.infer<typeof chassisModuleSchema>;
export type RobotModule = z.infer<typeof robotModuleSchema>;
export type RobotPhysicsConfig = z.infer<typeof robotPhysicsConfigSchema>;
export type RobotDefinition = z.infer<typeof robotDefinitionSchema>;

export function parseRobotDefinition(value: unknown): RobotDefinition {
  return robotDefinitionSchema.parse(value);
}
