import { z } from "zod";
export const roleSchema = z.enum([
  "PLATFORM_ADMIN",
  "FACILITY_MANAGER",
  "INVENTORY_OFFICER",
  "LOGISTICS_COORDINATOR",
  "PROCUREMENT_OFFICER",
  "AUDITOR",
]);
export type RoleCode = z.infer<typeof roleSchema>;
export type Principal = {
  id: string;
  roles: RoleCode[];
  facilityIds: string[];
  /** Derived server-side from the dedicated evaluator account on every request. */
  isEvaluator?: boolean;
};
export const credentialsSchema = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();
