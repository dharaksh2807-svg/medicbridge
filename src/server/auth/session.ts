import "server-only";
import { getServerSession } from "next-auth";
import { authOptions } from "./options";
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
  return {
    id: user.id,
    roles: user.userRole_user.map((x) => x.role.code),
    facilityIds: user.facilityMembership_user.map((x) => x.facilityId),
  };
}
