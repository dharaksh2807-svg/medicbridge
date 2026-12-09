import { z } from "zod";
import { parseDatabaseTarget } from "./database-target";
import type { PrismaClient } from "../src/generated/prisma/client";
import {
  EVALUATOR_EMAIL,
  EVALUATOR_NAME,
  getEvaluatorConfig,
} from "../src/server/auth/evaluator-config";
import { hashPassword, verifyPassword } from "../src/server/auth/password";

/** Explicit target acknowledgement is required before creating a database client. */
export function evaluatorProvisionConfig(env: NodeJS.ProcessEnv) {
  const config = getEvaluatorConfig(env);
  const target = z
    .object({
      ALLOW_EVALUATOR_PROVISION: z.literal("true"),
      EVALUATOR_PROVISION_DATABASE_URL: z.url(),
      EVALUATOR_PROVISION_DATABASE_HOST: z.string().min(1),
      EVALUATOR_PROVISION_DATABASE_NAME: z.string().min(1),
    })
    .safeParse(env);
  if (
    !config ||
    !target.success ||
    env.NODE_ENV === "production" ||
    env.VERCEL_ENV === "production"
  )
    throw new Error(
      "Evaluator provisioning refused. Explicit local demo configuration and target acknowledgement are required.",
    );
  const url = parseDatabaseTarget(target.data.EVALUATOR_PROVISION_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname !== target.data.EVALUATOR_PROVISION_DATABASE_HOST ||
    decodeURIComponent(url.pathname.slice(1)) !==
      target.data.EVALUATOR_PROVISION_DATABASE_NAME
  )
    throw new Error(
      "Evaluator provisioning refused. Target does not match acknowledgement.",
    );
  return {
    ...config,
    ...target.data,
    EVALUATOR_PROVISION_DATABASE_URL: url.toString(),
  };
}

export async function provisionEvaluator(
  db: PrismaClient,
  env: NodeJS.ProcessEnv,
) {
  const config = evaluatorProvisionConfig(env);
  const facilityIds = [...new Set(config.EVALUATOR_FACILITY_IDS)].sort();
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('medibridge:evaluator-provision', 0))`;
      const facilities = await tx.facility.findMany({
        where: { id: { in: facilityIds }, status: "ACTIVE" },
        select: { id: true, code: true },
      });
      if (
        facilities.length !== facilityIds.length ||
        facilities.some((f) => !f.code.startsWith("DEMO-"))
      )
        throw new Error(
          "Evaluator provisioning refused. Every allowed facility must be an active DEMO- synthetic facility.",
        );
      const auditor = await tx.role.findUnique({ where: { code: "AUDITOR" } });
      if (!auditor)
        throw new Error(
          "Evaluator provisioning refused. AUDITOR role is missing.",
        );
      const users = await tx.user.findMany({
        include: {
          userRole_user: { include: { role: true } },
          facilityMembership_user: true,
        },
      });
      const existing = users.find(
        (u) => u.id === config.EVALUATOR_USER_ID || u.email === EVALUATOR_EMAIL,
      );
      for (const user of users) {
        if (
          user.id !== config.EVALUATOR_USER_ID &&
          (await verifyPassword(config.EVALUATOR_PASSWORD, user.passwordHash))
        )
          throw new Error(
            "Evaluator provisioning refused. Credential is shared with another account.",
          );
      }
      if (existing) {
        const memberships = existing.facilityMembership_user
          .filter((m) => m.active)
          .map((m) => m.facilityId)
          .sort();
        if (
          existing.id !== config.EVALUATOR_USER_ID ||
          existing.email !== EVALUATOR_EMAIL ||
          existing.name !== EVALUATOR_NAME ||
          !existing.active ||
          existing.userRole_user.length !== 1 ||
          existing.userRole_user[0].role.code !== "AUDITOR" ||
          JSON.stringify(memberships) !== JSON.stringify(facilityIds) ||
          !(await verifyPassword(
            config.EVALUATOR_PASSWORD,
            existing.passwordHash,
          ))
        )
          throw new Error(
            "Evaluator provisioning refused. Existing identity differs. Review it manually.",
          );
        return { created: false, userId: existing.id, facilityIds };
      }
      await tx.user.create({
        data: {
          id: config.EVALUATOR_USER_ID,
          email: EVALUATOR_EMAIL,
          name: EVALUATOR_NAME,
          passwordHash: await hashPassword(config.EVALUATOR_PASSWORD),
          active: true,
          userRole_user: { create: { roleId: auditor.id } },
          facilityMembership_user: {
            create: facilityIds.map((facilityId) => ({ facilityId })),
          },
        },
      });
      return { created: true, userId: config.EVALUATOR_USER_ID, facilityIds };
    },
    { isolationLevel: "Serializable", timeout: 30000 },
  );
}
