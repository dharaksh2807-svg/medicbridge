import type { Principal, RoleCode } from "@/contracts/auth";
import type { TransferStatus } from "@/contracts/transfers";
import { ApiFailure } from "@/server/api/errors";
export function requireScope(actor: Principal, facilityId: string) {
  if (
    !actor.roles.includes("PLATFORM_ADMIN") &&
    !actor.facilityIds.includes(facilityId)
  )
    throw new ApiFailure(403, "FORBIDDEN", "Facility access denied.");
}
function roleAt(actor: Principal, allowed: RoleCode[], facilityId: string) {
  requireScope(actor, facilityId);
  if (
    !actor.roles.includes("PLATFORM_ADMIN") &&
    !actor.roles.some((r) => allowed.includes(r))
  )
    throw new ApiFailure(403, "FORBIDDEN", "Action not permitted.");
}
export function requireAdmin(actor: Principal) {
  if (!actor.roles.includes("PLATFORM_ADMIN"))
    throw new ApiFailure(403, "FORBIDDEN", "Administrator access required.");
}
export function requireInventoryWrite(actor: Principal, facilityId: string) {
  roleAt(actor, ["INVENTORY_OFFICER"], facilityId);
}
const SIMULATION_WRITE_ROLES: readonly RoleCode[] = [
  "PLATFORM_ADMIN",
  "FACILITY_MANAGER",
  "INVENTORY_OFFICER",
  "LOGISTICS_COORDINATOR",
  "PROCUREMENT_OFFICER",
];
export function canPersistSimulation(roles: readonly RoleCode[]): boolean {
  return roles.some((r) => SIMULATION_WRITE_ROLES.includes(r));
}
export function requireSimulationWrite(actor: Principal) {
  if (!canPersistSimulation(actor.roles))
    throw new ApiFailure(
      403,
      "FORBIDDEN",
      "Read-only AUDITOR role cannot create or persist simulation runs.",
    );
}
export type TransferAuthority = {
  donorFacilityId: string;
  recipientFacilityId: string;
  requestedById: string;
  status: TransferStatus;
};
export function requireTransferPermission(
  actor: Principal,
  action:
    | "propose"
    | "submit"
    | "approve"
    | "reject"
    | "dispatch"
    | "in-transit"
    | "extend-reservation"
    | "receive"
    | "cancel"
    | "close-exception",
  transfer: TransferAuthority,
) {
  const { donorFacilityId: donor, recipientFacilityId: recipient } = transfer;
  const either = actor.facilityIds.includes(donor) ? donor : recipient;
  if (action === "approve" || action === "reject") {
    if (actor.id === transfer.requestedById)
      throw new ApiFailure(
        403,
        "FORBIDDEN",
        "Requester cannot approve or reject their own request.",
      );
    return roleAt(actor, ["FACILITY_MANAGER"], donor);
  }
  if (action === "extend-reservation")
    return roleAt(actor, ["FACILITY_MANAGER"], donor);
  if (action === "dispatch" || action === "in-transit")
    return roleAt(
      actor,
      ["LOGISTICS_COORDINATOR", "FACILITY_MANAGER", "INVENTORY_OFFICER"],
      donor,
    );
  if (action === "receive")
    return roleAt(
      actor,
      ["LOGISTICS_COORDINATOR", "FACILITY_MANAGER", "INVENTORY_OFFICER"],
      recipient,
    );
  if (action === "cancel") {
    if (!["PROPOSED", "PENDING_APPROVAL", "RESERVED"].includes(transfer.status))
      throw new ApiFailure(
        422,
        "INVALID_STATE_TRANSITION",
        "Cancellation is only permitted before dispatch.",
      );
    if (transfer.status !== "RESERVED" && actor.id === transfer.requestedById)
      return roleAt(actor, ["FACILITY_MANAGER", "INVENTORY_OFFICER"], either);
    return roleAt(actor, ["FACILITY_MANAGER"], either);
  }
  if (action === "close-exception")
    return roleAt(actor, ["FACILITY_MANAGER", "LOGISTICS_COORDINATOR"], either);
  return roleAt(actor, ["FACILITY_MANAGER", "INVENTORY_OFFICER"], either);
}
export function requirePurchaseOrderPermission(
  actor: Principal,
  action: "create" | "submit" | "approve" | "receive",
  facilityId: string,
  createdById?: string,
) {
  if (action === "approve") {
    if (!createdById || createdById === actor.id)
      throw new ApiFailure(
        403,
        "FORBIDDEN",
        "A different approver is required.",
      );
    return roleAt(
      actor,
      ["FACILITY_MANAGER", "PROCUREMENT_OFFICER"],
      facilityId,
    );
  }
  return roleAt(
    actor,
    action === "receive"
      ? ["INVENTORY_OFFICER", "FACILITY_MANAGER"]
      : ["PROCUREMENT_OFFICER"],
    facilityId,
  );
}
