import { z } from "zod";

export const EVALUATOR_EMAIL = "evaluator@demo.medibridge.invalid";
export const EVALUATOR_NAME = "Read-only synthetic evaluator";
const configSchema = z.object({
  APP_ENV: z.literal("demo"),
  EVALUATOR_DEMO_ENABLED: z.literal("true"),
  EVALUATOR_USER_ID: z.uuid(),
  EVALUATOR_PASSWORD: z.string().min(32).max(128),
  EVALUATOR_FACILITY_IDS: z
    .string()
    .transform((v) => v.split(",").map((id) => id.trim()))
    .pipe(z.array(z.uuid()).min(1).max(50)),
  SCENARIO_AS_OF: z.iso.datetime(),
});

/** Server configuration only. Invalid or incomplete configuration disables entry. */
export function getEvaluatorConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = configSchema.safeParse(env);
  if (
    !parsed.success ||
    parsed.data.EVALUATOR_PASSWORD === env.DEMO_SEED_PASSWORD
  )
    return null;
  return parsed.data;
}

export type EvaluatorAccount = {
  id: string;
  email: string;
  active: boolean;
  userRole_user: { role: { code: string } }[];
  facilityMembership_user: { facilityId: string }[];
};

export function evaluatorFacilityScope(
  user: EvaluatorAccount,
): string[] | null {
  const config = getEvaluatorConfig();
  if (
    !config ||
    !user.active ||
    user.id !== config.EVALUATOR_USER_ID ||
    user.email !== EVALUATOR_EMAIL ||
    user.userRole_user.length !== 1 ||
    user.userRole_user[0].role.code !== "AUDITOR"
  )
    return null;
  const permitted = new Set(config.EVALUATOR_FACILITY_IDS);
  const scope = user.facilityMembership_user
    .map((m) => m.facilityId)
    .filter((id) => permitted.has(id));
  return scope.length ? scope : null;
}
