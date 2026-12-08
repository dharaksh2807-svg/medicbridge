-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('PLATFORM_ADMIN', 'FACILITY_MANAGER', 'INVENTORY_OFFICER', 'LOGISTICS_COORDINATOR', 'PROCUREMENT_OFFICER', 'AUDITOR');

-- CreateEnum
CREATE TYPE "Criticality" AS ENUM ('CRITICAL', 'HIGH', 'NORMAL', 'LOW');

-- CreateEnum
CREATE TYPE "UrgencyTier" AS ENUM ('CRITICAL_IMMINENT', 'HIGH', 'MODERATE', 'LOW');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PROPOSED', 'PENDING_APPROVAL', 'RESERVED', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'COMPLETED', 'REJECTED', 'CANCELLED', 'EXCEPTION');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'ORDERED', 'RECEIVED');

-- CreateEnum
CREATE TYPE "LedgerEventType" AS ENUM ('RECEIPT', 'CONSUMPTION', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RESERVE', 'RELEASE_RESERVATION', 'QUARANTINE', 'RELEASE_QUARANTINE', 'EXPIRE', 'DISPATCH', 'TRANSFER_RECEIPT', 'WRITE_OFF');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityMembership" (
    "id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "userId" UUID NOT NULL,
    "facilityId" UUID NOT NULL,

    CONSTRAINT "FacilityMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Facility" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "timezone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "storageCapabilities" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Facility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Medicine" (
    "id" UUID NOT NULL,
    "canonicalCode" TEXT NOT NULL,
    "genericName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "dosageForm" TEXT NOT NULL,
    "unitOfMeasure" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "configuredCriticality" "Criticality" NOT NULL,
    "storageRequirements" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Medicine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "leadTimeDays" INTEGER NOT NULL,
    "minimumOrderQuantity" INTEGER NOT NULL,
    "packSize" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "contactMetadata" JSONB,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicineBatch" (
    "id" UUID NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "expiryDate" DATE NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL,
    "qualityStatus" TEXT NOT NULL,
    "storageStatus" TEXT NOT NULL,
    "physicalQuantity" INTEGER NOT NULL DEFAULT 0,
    "reservedQuantity" INTEGER NOT NULL DEFAULT 0,
    "quarantinedQuantity" INTEGER NOT NULL DEFAULT 0,
    "expiredQuantity" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "facilityId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,

    CONSTRAINT "MedicineBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryLedgerEntry" (
    "id" UUID NOT NULL,
    "eventType" "LedgerEventType" NOT NULL,
    "physicalDelta" INTEGER NOT NULL DEFAULT 0,
    "reservedDelta" INTEGER NOT NULL DEFAULT 0,
    "quarantinedDelta" INTEGER NOT NULL DEFAULT 0,
    "expiredDelta" INTEGER NOT NULL DEFAULT 0,
    "referenceType" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "facilityId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,

    CONSTRAINT "InventoryLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "key" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ConsumptionRecord" (
    "id" UUID NOT NULL,
    "consumedOn" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "facilityId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,

    CONSTRAINT "ConsumptionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockPolicy" (
    "id" UUID NOT NULL,
    "safetyStockQuantity" INTEGER NOT NULL,
    "reviewPeriodDays" INTEGER NOT NULL,
    "forecastHorizonDays" INTEGER NOT NULL,
    "donorReviewPeriodDays" INTEGER NOT NULL DEFAULT 7,
    "criticalityOverride" "Criticality",
    "minRemainingShelfLifeDays" INTEGER,
    "deliverySafetyBufferMinutes" INTEGER NOT NULL,
    "serviceDependencyScore" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "facilityId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,

    CONSTRAINT "StockPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" UUID NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "orderedAt" TIMESTAMPTZ(3),
    "expectedDeliveryAt" TIMESTAMPTZ(3),
    "currency" CHAR(3) NOT NULL,
    "subtotalMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "facilityId" UUID NOT NULL,
    "supplierId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "approvedById" UUID,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" UUID NOT NULL,
    "quantityOrdered" INTEGER NOT NULL,
    "quantityReceived" INTEGER NOT NULL DEFAULT 0,
    "unitCostMinor" INTEGER NOT NULL,
    "packSizeSnapshot" INTEGER NOT NULL,
    "purchaseOrderId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,

    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedQuantity" INTEGER NOT NULL,
    "approvedQuantity" INTEGER,
    "dispatchedQuantity" INTEGER,
    "receivedQuantity" INTEGER NOT NULL DEFAULT 0,
    "requiredBy" TIMESTAMPTZ(3),
    "estimatedArrivalAt" TIMESTAMPTZ(3),
    "approvedAt" TIMESTAMPTZ(3),
    "reservationExpiresAt" TIMESTAMPTZ(3),
    "routeSnapshot" JSONB,
    "costSnapshot" JSONB,
    "priority" "UrgencyTier" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "donorFacilityId" UUID NOT NULL,
    "recipientFacilityId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,
    "recommendationId" UUID,
    "requestedById" UUID NOT NULL,
    "approvedById" UUID,
    "dispatchedById" UUID,
    "receivedById" UUID,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferLineBatch" (
    "id" UUID NOT NULL,
    "batchNumberSnapshot" TEXT NOT NULL,
    "batchExpirySnapshot" DATE NOT NULL,
    "allocatedQuantity" INTEGER NOT NULL,
    "dispatchedQuantity" INTEGER NOT NULL DEFAULT 0,
    "receivedGoodQuantity" INTEGER NOT NULL DEFAULT 0,
    "receivedDamagedQuantity" INTEGER NOT NULL DEFAULT 0,
    "discrepancyQuantity" INTEGER NOT NULL DEFAULT 0,
    "transferId" UUID NOT NULL,
    "donorBatchId" UUID NOT NULL,
    "recipientBatchId" UUID,

    CONSTRAINT "TransferLineBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferEvent" (
    "id" UUID NOT NULL,
    "fromStatus" "TransferStatus",
    "toStatus" "TransferStatus" NOT NULL,
    "note" TEXT,
    "metadata" JSONB,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "transferId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,

    CONSTRAINT "TransferEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recommendation" (
    "id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "predictedStockoutAt" TIMESTAMPTZ(3),
    "requiredQuantity" INTEGER NOT NULL,
    "priorityScore" DOUBLE PRECISION NOT NULL,
    "reasonCodes" TEXT[],
    "inputSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),
    "facilityId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,

    CONSTRAINT "Recommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecommendationCandidate" (
    "id" UUID NOT NULL,
    "feasible" BOOLEAN NOT NULL,
    "rejectionCodes" TEXT[],
    "transferableQuantity" INTEGER NOT NULL,
    "geographicDistanceKm" DOUBLE PRECISION,
    "roadDistanceKm" DOUBLE PRECISION,
    "etaMinutes" DOUBLE PRECISION,
    "deadlineMarginMinutes" DOUBLE PRECISION,
    "estimatedCostMinor" INTEGER,
    "currency" CHAR(3),
    "rankScore" DOUBLE PRECISION,
    "routeSource" TEXT,
    "calculationSnapshot" JSONB NOT NULL,
    "recommendationId" UUID NOT NULL,
    "donorFacilityId" UUID NOT NULL,

    CONSTRAINT "RecommendationCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteCache" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "durationSeconds" DOUBLE PRECISION NOT NULL,
    "retrievedAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "routeGeometry" JSONB,
    "originFacilityId" UUID NOT NULL,
    "destinationFacilityId" UUID NOT NULL,

    CONSTRAINT "RouteCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationRun" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "scenarioType" TEXT NOT NULL,
    "inputSnapshot" JSONB NOT NULL,
    "outputSnapshot" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" UUID NOT NULL,

    CONSTRAINT "SimulationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionExplanation" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "facts" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recommendationId" UUID,
    "transferId" UUID,

    CONSTRAINT "DecisionExplanation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "metadata" JSONB,
    "requestId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" UUID,
    "facilityId" UUID,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransportPricingProfile" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "fixedVehicleMinor" INTEGER NOT NULL,
    "ratePerKmMinor" INTEGER NOT NULL,
    "handlingCostMinor" INTEGER NOT NULL,
    "specialHandlingMinor" INTEGER NOT NULL,
    "coldChainCostMinor" INTEGER NOT NULL,
    "supportsColdChain" BOOLEAN NOT NULL,
    "maxUnitsPerTrip" INTEGER NOT NULL,
    "maxColdChainTransitMinutes" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'CONFIGURED_SIMULATION',

    CONSTRAINT "TransportPricingProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierMedicine" (
    "id" UUID NOT NULL,
    "leadTimeDays" INTEGER NOT NULL,
    "minimumOrderQuantity" INTEGER NOT NULL,
    "packSize" INTEGER NOT NULL,
    "unitCostMinor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "supplierId" UUID NOT NULL,
    "medicineId" UUID NOT NULL,

    CONSTRAINT "SupplierMedicine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Role_code_key" ON "Role"("code");

-- CreateIndex
CREATE UNIQUE INDEX "UserRole_userId_roleId_key" ON "UserRole"("userId", "roleId");

-- CreateIndex
CREATE UNIQUE INDEX "FacilityMembership_userId_facilityId_key" ON "FacilityMembership"("userId", "facilityId");

-- CreateIndex
CREATE UNIQUE INDEX "Facility_code_key" ON "Facility"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Medicine_canonicalCode_key" ON "Medicine"("canonicalCode");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_code_key" ON "Supplier"("code");

-- CreateIndex
CREATE INDEX "MedicineBatch_facilityId_medicineId_expiryDate_idx" ON "MedicineBatch"("facilityId", "medicineId", "expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "MedicineBatch_facilityId_medicineId_batchNumber_key" ON "MedicineBatch"("facilityId", "medicineId", "batchNumber");

-- CreateIndex
CREATE UNIQUE INDEX "MedicineBatch_id_facilityId_medicineId_key" ON "MedicineBatch"("id", "facilityId", "medicineId");

-- CreateIndex
CREATE INDEX "InventoryLedgerEntry_idempotencyKey_idx" ON "InventoryLedgerEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "InventoryLedgerEntry_facilityId_medicineId_createdAt_idx" ON "InventoryLedgerEntry"("facilityId", "medicineId", "createdAt");

-- CreateIndex
CREATE INDEX "ConsumptionRecord_facilityId_medicineId_consumedOn_idx" ON "ConsumptionRecord"("facilityId", "medicineId", "consumedOn");

-- CreateIndex
CREATE UNIQUE INDEX "StockPolicy_facilityId_medicineId_key" ON "StockPolicy"("facilityId", "medicineId");

-- CreateIndex
CREATE UNIQUE INDEX "Transfer_code_key" ON "Transfer"("code");

-- CreateIndex
CREATE INDEX "Transfer_status_createdAt_idx" ON "Transfer"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TransferLineBatch_transferId_donorBatchId_key" ON "TransferLineBatch"("transferId", "donorBatchId");

-- CreateIndex
CREATE INDEX "TransferEvent_transferId_createdAt_idx" ON "TransferEvent"("transferId", "createdAt");

-- CreateIndex
CREATE INDEX "TransferEvent_idempotencyKey_idx" ON "TransferEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Recommendation_facilityId_status_createdAt_idx" ON "Recommendation"("facilityId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_facilityId_createdAt_idx" ON "AuditEvent"("facilityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierMedicine_supplierId_medicineId_key" ON "SupplierMedicine"("supplierId", "medicineId");

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityMembership" ADD CONSTRAINT "FacilityMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityMembership" ADD CONSTRAINT "FacilityMembership_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicineBatch" ADD CONSTRAINT "MedicineBatch_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicineBatch" ADD CONSTRAINT "MedicineBatch_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedgerEntry" ADD CONSTRAINT "InventoryLedgerEntry_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedgerEntry" ADD CONSTRAINT "InventoryLedgerEntry_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedgerEntry" ADD CONSTRAINT "InventoryLedgerEntry_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MedicineBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLedgerEntry" ADD CONSTRAINT "InventoryLedgerEntry_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumptionRecord" ADD CONSTRAINT "ConsumptionRecord_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsumptionRecord" ADD CONSTRAINT "ConsumptionRecord_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPolicy" ADD CONSTRAINT "StockPolicy_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPolicy" ADD CONSTRAINT "StockPolicy_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_donorFacilityId_fkey" FOREIGN KEY ("donorFacilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_recipientFacilityId_fkey" FOREIGN KEY ("recipientFacilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_recommendationId_fkey" FOREIGN KEY ("recommendationId") REFERENCES "Recommendation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_dispatchedById_fkey" FOREIGN KEY ("dispatchedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferLineBatch" ADD CONSTRAINT "TransferLineBatch_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferLineBatch" ADD CONSTRAINT "TransferLineBatch_donorBatchId_fkey" FOREIGN KEY ("donorBatchId") REFERENCES "MedicineBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferLineBatch" ADD CONSTRAINT "TransferLineBatch_recipientBatchId_fkey" FOREIGN KEY ("recipientBatchId") REFERENCES "MedicineBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferEvent" ADD CONSTRAINT "TransferEvent_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferEvent" ADD CONSTRAINT "TransferEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecommendationCandidate" ADD CONSTRAINT "RecommendationCandidate_recommendationId_fkey" FOREIGN KEY ("recommendationId") REFERENCES "Recommendation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecommendationCandidate" ADD CONSTRAINT "RecommendationCandidate_donorFacilityId_fkey" FOREIGN KEY ("donorFacilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteCache" ADD CONSTRAINT "RouteCache_originFacilityId_fkey" FOREIGN KEY ("originFacilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteCache" ADD CONSTRAINT "RouteCache_destinationFacilityId_fkey" FOREIGN KEY ("destinationFacilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimulationRun" ADD CONSTRAINT "SimulationRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionExplanation" ADD CONSTRAINT "DecisionExplanation_recommendationId_fkey" FOREIGN KEY ("recommendationId") REFERENCES "Recommendation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionExplanation" ADD CONSTRAINT "DecisionExplanation_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "Transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierMedicine" ADD CONSTRAINT "SupplierMedicine_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierMedicine" ADD CONSTRAINT "SupplierMedicine_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain invariants not expressible in Prisma schema.
ALTER TABLE "MedicineBatch" ADD CONSTRAINT "MedicineBatch_invariants" CHECK ("physicalQuantity" >= 0 AND "reservedQuantity" >= 0 AND "quarantinedQuantity" >= 0 AND "expiredQuantity" >= 0 AND "reservedQuantity"::bigint + "quarantinedQuantity" + "expiredQuantity" <= "physicalQuantity");
ALTER TABLE "TransferLineBatch" ADD CONSTRAINT "TransferLineBatch_invariants" CHECK ("allocatedQuantity" > 0 AND "dispatchedQuantity" BETWEEN 0 AND "allocatedQuantity" AND "receivedGoodQuantity" >= 0 AND "receivedDamagedQuantity" >= 0 AND "discrepancyQuantity" >= 0 AND "receivedGoodQuantity"::bigint + "receivedDamagedQuantity" + "discrepancyQuantity" <= "dispatchedQuantity");
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_invariants" CHECK ("donorFacilityId" <> "recipientFacilityId" AND "proposedQuantity" > 0 AND ("approvedQuantity" IS NULL OR "approvedQuantity" BETWEEN 1 AND "proposedQuantity") AND ("dispatchedQuantity" IS NULL OR ("approvedQuantity" IS NOT NULL AND "dispatchedQuantity" BETWEEN 0 AND "approvedQuantity")) AND "receivedQuantity" >= 0 AND "receivedQuantity" <= COALESCE("dispatchedQuantity", 0) AND ("approvedById" IS NULL OR "approvedById" <> "requestedById"));
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_invariants" CHECK ("subtotalMinor" >= 0 AND ("approvedById" IS NULL OR "approvedById" <> "createdById"));
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_invariants" CHECK ("quantityOrdered" > 0 AND "quantityReceived" BETWEEN 0 AND "quantityOrdered" AND "unitCostMinor" >= 0 AND "packSizeSnapshot" > 0);
ALTER TABLE "ConsumptionRecord" ADD CONSTRAINT "ConsumptionRecord_invariants" CHECK ("quantity" >= 0 AND ("confidence" IS NULL OR "confidence" BETWEEN 0 AND 1));
ALTER TABLE "StockPolicy" ADD CONSTRAINT "StockPolicy_invariants" CHECK ("safetyStockQuantity" >= 0 AND "reviewPeriodDays" > 0 AND "forecastHorizonDays" > 0 AND "donorReviewPeriodDays" > 0 AND ("minRemainingShelfLifeDays" IS NULL OR "minRemainingShelfLifeDays" >= 0) AND "deliverySafetyBufferMinutes" >= 0 AND "serviceDependencyScore" BETWEEN 0 AND 1);
ALTER TABLE "Facility" ADD CONSTRAINT "Facility_invariants" CHECK (("latitude" IS NULL OR "latitude" BETWEEN -90 AND 90) AND ("longitude" IS NULL OR "longitude" BETWEEN -180 AND 180));
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_invariants" CHECK ("leadTimeDays" >= 0 AND "minimumOrderQuantity" > 0 AND "packSize" > 0);
ALTER TABLE "SupplierMedicine" ADD CONSTRAINT "SupplierMedicine_invariants" CHECK ("leadTimeDays" >= 0 AND "minimumOrderQuantity" > 0 AND "packSize" > 0 AND "unitCostMinor" >= 0);
ALTER TABLE "TransportPricingProfile" ADD CONSTRAINT "TransportPricingProfile_invariants" CHECK ("fixedVehicleMinor" >= 0 AND "ratePerKmMinor" >= 0 AND "handlingCostMinor" >= 0 AND "specialHandlingMinor" >= 0 AND "coldChainCostMinor" >= 0 AND "maxUnitsPerTrip" > 0 AND ("maxColdChainTransitMinutes" IS NULL OR "maxColdChainTransitMinutes" > 0));
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_invariants" CHECK ("requiredQuantity" >= 0 AND "priorityScore" BETWEEN 0 AND 1);
ALTER TABLE "RecommendationCandidate" ADD CONSTRAINT "RecommendationCandidate_invariants" CHECK ("transferableQuantity" >= 0 AND ("estimatedCostMinor" IS NULL OR "estimatedCostMinor" >= 0));
ALTER TABLE "RouteCache" ADD CONSTRAINT "RouteCache_invariants" CHECK ("distanceMeters" >= 0 AND "durationSeconds" >= 0);

-- Ledger entries must describe the same facility/medicine as their required batch.
ALTER TABLE "InventoryLedgerEntry" ADD CONSTRAINT "ledger_batch_identity"
 FOREIGN KEY ("batchId", "facilityId", "medicineId") REFERENCES "MedicineBatch" ("id", "facilityId", "medicineId") ON DELETE RESTRICT;
CREATE FUNCTION reject_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'History is append-only; use compensating events'; END;
$$;
CREATE TRIGGER "InventoryLedgerEntry_immutable" BEFORE UPDATE OR DELETE ON "InventoryLedgerEntry" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER "InventoryLedgerEntry_no_truncate" BEFORE TRUNCATE ON "InventoryLedgerEntry" FOR EACH STATEMENT EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER "TransferEvent_immutable" BEFORE UPDATE OR DELETE ON "TransferEvent" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER "TransferEvent_no_truncate" BEFORE TRUNCATE ON "TransferEvent" FOR EACH STATEMENT EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER "AuditEvent_immutable" BEFORE UPDATE OR DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER "AuditEvent_no_truncate" BEFORE TRUNCATE ON "AuditEvent" FOR EACH STATEMENT EXECUTE FUNCTION reject_history_mutation();
