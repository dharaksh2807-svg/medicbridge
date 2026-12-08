import type {
  Facility,
  Medicine,
  MedicineBatch,
  InventoryLedgerEntry,
  ConsumptionRecord,
  Supplier,
  SupplierMedicine,
  PurchaseOrder,
  PurchaseOrderLine,
} from "@/generated/prisma/client";
import type {
  FacilityDTO,
  MedicineDTO,
  BatchDTO,
  LedgerEntryDTO,
} from "@/contracts/dto";
import type {
  SupplierDTO,
  ConsumptionDTO,
  PurchaseOrderDTO,
} from "@/contracts/core";
import { usableQuantity } from "@/domain/inventory/quantities";
import { dateOnly, facilityDate } from "./context";
export function facilityDTO(f: Facility): FacilityDTO {
  return {
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    latitude: f.latitude,
    longitude: f.longitude,
    address: f.address,
    storageCapabilities: f.storageCapabilities,
    timezone: f.timezone,
  };
}
export function medicineDTO(m: Medicine): MedicineDTO {
  return {
    id: m.id,
    canonicalCode: m.canonicalCode,
    genericName: m.genericName,
    displayName: m.displayName,
    strength: m.strength,
    dosageForm: m.dosageForm,
    unitOfMeasure: m.unitOfMeasure,
    category: m.category,
    criticality: m.configuredCriticality,
    storageRequirements: m.storageRequirements,
    active: m.active,
  };
}
export function batchDTO(
  b: MedicineBatch,
  timezone: string,
  now: Date,
): BatchDTO {
  const expiryDate = dateOnly(b.expiryDate);
  return {
    id: b.id,
    facilityId: b.facilityId,
    medicineId: b.medicineId,
    batchNumber: b.batchNumber,
    expiryDate,
    qualityStatus: b.qualityStatus,
    physicalQuantity: b.physicalQuantity,
    reservedQuantity: b.reservedQuantity,
    quarantinedQuantity: b.quarantinedQuantity,
    expiredQuantity: b.expiredQuantity,
    usableAvailableQuantity: usableQuantity(
      { ...b, expiryDate },
      facilityDate(now, timezone),
    ),
  };
}
export function ledgerDTO(e: InventoryLedgerEntry): LedgerEntryDTO {
  return {
    id: e.id,
    batchId: e.batchId,
    medicineId: e.medicineId,
    eventType: e.eventType,
    physicalDelta: e.physicalDelta,
    reservedDelta: e.reservedDelta,
    quarantinedDelta: e.quarantinedDelta,
    expiredDelta: e.expiredDelta,
    reason: e.reason,
    referenceType: e.referenceType,
    referenceId: e.referenceId,
    actorUserId: e.actorUserId,
    createdAt: e.createdAt.toISOString(),
  };
}
export function consumptionDTO(c: ConsumptionRecord): ConsumptionDTO {
  return {
    id: c.id,
    facilityId: c.facilityId,
    medicineId: c.medicineId,
    consumedOn: dateOnly(c.consumedOn),
    quantity: c.quantity,
    source: c.source,
    confidence: c.confidence,
  };
}
export function supplierDTO(
  s: Supplier & { supplierMedicine_supplier: SupplierMedicine[] },
): SupplierDTO {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    leadTimeDays: s.leadTimeDays,
    minimumOrderQuantity: s.minimumOrderQuantity,
    packSize: s.packSize,
    status: s.status,
    contactMetadata: s.contactMetadata,
    medicines: s.supplierMedicine_supplier.map((m) => ({
      medicineId: m.medicineId,
      leadTimeDays: m.leadTimeDays,
      minimumOrderQuantity: m.minimumOrderQuantity,
      packSize: m.packSize,
      unitCostMinor: m.unitCostMinor,
      currency: m.currency as "INR",
    })),
    provenance: "SYNTHETIC",
  };
}
export function purchaseOrderDTO(
  p: PurchaseOrder & { purchaseOrderLine_purchaseOrder: PurchaseOrderLine[] },
): PurchaseOrderDTO {
  return {
    id: p.id,
    facilityId: p.facilityId,
    supplierId: p.supplierId,
    status: p.status,
    currency: p.currency,
    subtotalMinor: p.subtotalMinor,
    createdById: p.createdById,
    approvedById: p.approvedById,
    orderedAt: p.orderedAt?.toISOString() ?? null,
    expectedDeliveryAt: p.expectedDeliveryAt?.toISOString() ?? null,
    lines: p.purchaseOrderLine_purchaseOrder.map((l) => ({
      id: l.id,
      medicineId: l.medicineId,
      quantityOrdered: l.quantityOrdered,
      quantityReceived: l.quantityReceived,
      unitCostMinor: l.unitCostMinor,
      packSizeSnapshot: l.packSizeSnapshot,
    })),
    provenance: "SYNTHETIC",
  };
}
