import "server-only";
import { getServerSession } from "next-auth";
import { authOptions } from "./options";
import { EVALUATOR_EMAIL, evaluatorFacilityScope } from "./evaluator-config";
import { getDb } from "@/server/db/client";
import { ApiFailure } from "@/server/api/errors";
import type { Principal } from "@/contracts/auth";
export async function requirePrincipal(): Promise<Principal> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id)
    throw new ApiFailure(401, "UNAUTHENTICATED", "Sign in required.");
  // Reload active status, roles and memberships every request; never authorize JWT/client role claims.
  const user = await getDb().user.findUnique({
    where: { id: session.user.id },
    include: {
      userRole_user: { include: { role: true } },
      facilityMembership_user: { where: { active: true } },
    },
  });
  if (!user?.active)
    throw new ApiFailure(401, "UNAUTHENTICATED", "Sign in required.");
  if (
    user.email === EVALUATOR_EMAIL ||
    user.id === process.env.EVALUATOR_USER_ID
  ) {
    const facilityIds = evaluatorFacilityScope(user);
    if (!facilityIds)
      throw new ApiFailure(
        401,
        "UNAUTHENTICATED",
        "Evaluator access is unavailable.",
      );
    return { id: user.id, roles: ["AUDITOR"], facilityIds, isEvaluator: true };
  }
  return {
    id: user.id,
    roles: user.userRole_user.map((x) => x.role.code),
    facilityIds: user.facilityMembership_user.map((x) => x.facilityId),
  };
}
