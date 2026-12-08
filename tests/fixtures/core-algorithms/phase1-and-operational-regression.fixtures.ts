import {
  FIXED_TEST_AS_OF,
  FIXED_TEST_LOCAL_DATE,
  FIXED_TEST_TIMEZONE,
  type CoreAlgorithmFixture,
} from "./types";

export type OperationalRegressionInput = {
  scenarioKind:
    | "SIMULTANEOUS_APPROVAL_CONTENTION"
    | "IDEMPOTENCY_REPLAY_AND_CONFLICT"
    | "INVALID_INPUTS_AND_BUCKET_INVARIANTS"
    | "FOUR_DELTA_LEDGER_RECONCILIATION"
    | "CROSS_FACILITY_ISOLATION_AND_RBAC"
    | "PHASE1_QUANTITIES_CONTRACT_REGRESSION";
  asOf: string;
  payload: Record<string, unknown>;
};

export type OperationalRegressionExpected = {
  expectedHttpStatus?: number;
  expectedErrorCode?: string;
  expectedOutcome: Record<string, unknown>;
};

export const PHASE1_AND_OPERATIONAL_REGRESSION_FIXTURES: readonly CoreAlgorithmFixture<
  OperationalRegressionInput,
  OperationalRegressionExpected
>[] = [
  {
    id: "OP-01-SIMULTANEOUS-APPROVAL-CONTENTION",
    category: "OPERATIONAL_AND_PHASE1_REGRESSION",
    title: "Simultaneous transfer approvals competing for the same batch never oversubscribe",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/IMPLEMENTATION_CONTRACT.md §4.1 (Atomic approval/reservation & ORDER BY id ASC row locking)",
      "docs/TEST_PLAN.md §4, §8 (TRANSFER)",
    ],
    input: {
      scenarioKind: "SIMULTANEOUS_APPROVAL_CONTENTION",
      asOf: FIXED_TEST_AS_OF,
      payload: {
        donorBatch: {
          id: "00000000-0000-4000-8000-000000000801",
          physicalQuantity: 100,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          expiryDate: "2027-06-01",
          qualityStatus: "RELEASED",
        },
        donorSafetyStock: 40,
        donorProjectedDemandOverHorizon: 10,
        concurrentApprovals: [
          { transferId: "trf-1", approvedQuantity: 40, approverUserId: "user-mgr-1" },
          { transferId: "trf-2", approvedQuantity: 25, approverUserId: "user-mgr-2" },
        ],
      },
    },
    expected: {
      expectedHttpStatus: 409,
      expectedErrorCode: "INSUFFICIENT_STOCK",
      expectedOutcome: {
        donorSurplusBeforeApprovals: 50,
        winnerTransferStatus: "RESERVED",
        winnerReservedQuantity: 40,
        loserHttpStatus: 409,
        loserErrorCode: "INSUFFICIENT_STOCK",
        finalBatchReservedQuantity: 40,
        finalBatchUsableQuantity: 60,
        oversubscriptionPrevented: true,
      },
    },
    explanation:
      "Initial donor surplus above safety stock + 7-day demand is 100 - 40 - 10 = 50. Two concurrent approvals request 40 and 25 (total 65 > 50). Canonical SELECT ... FOR UPDATE ORDER BY id ASC serializes them: the first reserves 40 (leaving 10 surplus), and the second fails cleanly with 409 INSUFFICIENT_STOCK without partial corruption.",
    boundaryConditions: [
      "Combined requests (65) exceed surplus (50) while each individual request (40, 25) is <= 50.",
      "Total reservedQuantity (40) never exceeds usableAvailable or violates donor safety stock.",
    ],
  },
  {
    id: "OP-02-IDEMPOTENCY-REPLAY-AND-HASH-CONFLICT",
    category: "OPERATIONAL_AND_PHASE1_REGRESSION",
    title: "Multi-batch idempotency key allows exact retry (200 OK) and rejects mismatched payload (409 IDEMPOTENCY_CONFLICT)",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/IMPLEMENTATION_CONTRACT.md §3, §10",
      "docs/TEST_PLAN.md INV-03, TR-03, §8 (IDEMPOTENCY)",
    ],
    input: {
      scenarioKind: "IDEMPOTENCY_REPLAY_AND_CONFLICT",
      asOf: FIXED_TEST_AS_OF,
      payload: {
        idempotencyKey: "idem-multi-batch-2026-12-06-0001",
        firstRequest: {
          action: "CONSUMPTION",
          batchesAffected: 2,
          requestHash: "sha256:aaa111",
        },
        exactRetryRequest: {
          action: "CONSUMPTION",
          batchesAffected: 2,
          requestHash: "sha256:aaa111",
        },
        mismatchedRetryRequest: {
          action: "CONSUMPTION",
          batchesAffected: 2,
          requestHash: "sha256:bbb222",
        },
      },
    },
    expected: {
      expectedOutcome: {
        firstRequestLedgerRowsWritten: 2,
        firstRequestSharedCorrelationKeyAllowed: true,
        exactRetryHttpStatus: 200,
        exactRetryAdditionalLedgerRows: 0,
        mismatchedRetryHttpStatus: 409,
        mismatchedRetryErrorCode: "IDEMPOTENCY_CONFLICT",
      },
    },
    explanation:
      "Per IMPLEMENTATION_CONTRACT.md §3, IdempotencyRecord(key PK) guards request replay while InventoryLedgerEntry.idempotencyKey is a non-unique indexed correlation column. A 2-batch consumption writes 2 ledger rows under one key, an exact retry returns 200 OK with 0 additional writes, and reusing the key with a different requestHash returns 409 IDEMPOTENCY_CONFLICT.",
    boundaryConditions: [
      "Multi-batch mutation (2 ledger rows sharing 1 idempotencyKey) must NOT self-collide.",
      "Exact retry must be a strict no-op on balances and ledger.",
      "Different requestHash with same key must abort with 409 IDEMPOTENCY_CONFLICT.",
    ],
  },
  {
    id: "OP-03-INVALID-INPUTS-AND-BUCKET-INVARIANTS",
    category: "OPERATIONAL_AND_PHASE1_REGRESSION",
    title: "Invalid bucket invariants, negative quantities, self-transfers, and over-receipts are rejected",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/IMPLEMENTATION_CONTRACT.md §2.1, §4.4",
      "src/contracts/inventory.ts (bucketsSchema, transferReceiptSchema)",
      "src/contracts/transfers.ts (transferProposalSchema)",
    ],
    input: {
      scenarioKind: "INVALID_INPUTS_AND_BUCKET_INVARIANTS",
      asOf: FIXED_TEST_AS_OF,
      payload: {
        invalidBucketsExceedingPhysical: {
          physicalQuantity: 50,
          reservedQuantity: 25,
          quarantinedQuantity: 20,
          expiredQuantity: 10, // sum = 55 > 50
        },
        negativeBucket: {
          physicalQuantity: 10,
          reservedQuantity: -1,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
        selfTransfer: {
          donorFacilityId: "00000000-0000-4000-8000-000000000901",
          recipientFacilityId: "00000000-0000-4000-8000-000000000901",
          proposedQuantity: 10,
        },
        overAccountedShipmentLine: {
          dispatchedQuantity: 40,
          receivedGoodQuantity: 30,
          receivedDamagedQuantity: 8,
          discrepancyQuantity: 5, // 43 > 40
        },
      },
    },
    expected: {
      expectedOutcome: {
        bucketsExceedingPhysicalValid: false,
        negativeBucketValid: false,
        selfTransferValid: false,
        overAccountedShipmentLineThrows: true,
      },
    },
    explanation:
      "Every invalid payload violates a binding Phase 1 contract invariant: reserved + quarantined + expired <= physical (55 > 50), non-negative integers (-1), donor !== recipient, and receivedGood + receivedDamaged + discrepancy <= dispatched (43 > 40).",
    boundaryConditions: [
      "Off-by-one overflow on bucket sum (55 vs 50) and shipment accounting (43 vs 40).",
      "Negative integer (-1) rejected at schema boundary.",
      "Self-transfer (donor === recipient) rejected by transferProposalSchema refinement.",
    ],
  },
  {
    id: "OP-04-FOUR-DELTA-LEDGER-AND-INTRANSIT-RECONCILIATION",
    category: "OPERATIONAL_AND_PHASE1_REGRESSION",
    title: "Four-delta ledger sums reconcile identically with MedicineBatch buckets across receipt, reserve, dispatch, quarantine, and expiry",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/IMPLEMENTATION_CONTRACT.md §2.1, §2.2, §4.4",
      "docs/TEST_PLAN.md §4, §8 (LEDGER, RECEIPT)",
    ],
    input: {
      scenarioKind: "FOUR_DELTA_LEDGER_RECONCILIATION",
      asOf: FIXED_TEST_AS_OF,
      payload: {
        ledgerEntries: [
          { eventType: "RECEIPT", physicalDelta: 100, reservedDelta: 0, quarantinedDelta: 0, expiredDelta: 0 },
          { eventType: "RESERVE", physicalDelta: 0, reservedDelta: 30, quarantinedDelta: 0, expiredDelta: 0 },
          { eventType: "DISPATCH", physicalDelta: -30, reservedDelta: -30, quarantinedDelta: 0, expiredDelta: 0 },
          { eventType: "QUARANTINE", physicalDelta: 0, reservedDelta: 0, quarantinedDelta: 20, expiredDelta: 0 },
          { eventType: "EXPIRE", physicalDelta: 0, reservedDelta: 0, quarantinedDelta: -20, expiredDelta: 70 },
          { eventType: "WRITE_OFF", physicalDelta: -70, reservedDelta: 0, quarantinedDelta: 0, expiredDelta: -70 },
        ],
        recipientDamagedReceipt: {
          goodQuantity: 22,
          damagedQuantity: 3,
          dispatchedQuantity: 30,
          discrepancyQuantity: 0,
        },
      },
    },
    expected: {
      expectedOutcome: {
        donorFinalPhysical: 0,
        donorFinalReserved: 0,
        donorFinalQuarantined: 0,
        donorFinalExpired: 0,
        donorFinalUsable: 0,
        recipientAddedPhysical: 25,
        recipientAddedQuarantined: 3,
        recipientAddedUsable: 22,
        remainingInTransit: 5,
      },
    },
    explanation:
      "Summing the donor's 4 signed deltas yields physical = 100 - 30 - 70 = 0, reserved = 30 - 30 = 0, quarantined = 20 - 20 = 0, expired = 70 - 70 = 0. Notice EXPIRE clears overlapping quarantine (-20) while moving remaining physical (70) to expired so the subset invariant holds at every step. On recipient partial receipt (22 good + 3 damaged of 30 dispatched), physical increases by 25, quarantined by 3, usable by 22, and 5 remain in transit.",
    boundaryConditions: [
      "EXPIRE on a partially quarantined batch (70 physical, 20 quarantined) must clear quarantine before setting expired = 70.",
      "WRITE_OFF deducts only from expired/quarantined (never usable stock).",
      "Damaged receipt units increase both physical and quarantined so usableAvailable increases only by goodQuantity (22).",
    ],
  },
  {
    id: "OP-05-CROSS-FACILITY-ISOLATION-AND-RBAC",
    category: "OPERATIONAL_AND_PHASE1_REGRESSION",
    title: "Cross-facility ledger/audit access returns 403 FORBIDDEN; separation of duties blocks self-approval; AUDITOR cannot mutate",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/IMPLEMENTATION_CONTRACT.md §1.1, §1.2, §1.3",
      "docs/TEST_PLAN.md AUTH-01, AUTH-02, TR-01, §8 (AUTH)",
    ],
    input: {
      scenarioKind: "CROSS_FACILITY_ISOLATION_AND_RBAC",
      asOf: FIXED_TEST_AS_OF,
      payload: {
        cases: [
          {
            caseId: "OUT_OF_SCOPE_LEDGER",
            actorRoles: ["FACILITY_MANAGER"],
            actorFacilityIds: ["fac-A"],
            targetFacilityId: "fac-B",
            endpoint: "GET /api/v1/facilities/fac-B/ledger",
          },
          {
            caseId: "UNAUTHENTICATED_REQUEST",
            actorRoles: [],
            actorFacilityIds: [],
            targetFacilityId: "fac-A",
            endpoint: "GET /api/v1/facilities/fac-A/ledger",
          },
          {
            caseId: "SELF_APPROVAL_TRANSFER",
            actorUserId: "user-1",
            requestedById: "user-1",
            actorRoles: ["FACILITY_MANAGER"],
            actorFacilityIds: ["fac-donor"],
            donorFacilityId: "fac-donor",
            endpoint: "POST /api/v1/transfers/:id/approve",
          },
          {
            caseId: "AUDITOR_MUTATION",
            actorRoles: ["AUDITOR"],
            actorFacilityIds: ["fac-A"],
            targetFacilityId: "fac-A",
            endpoint: "POST /api/v1/inventory/receipt",
          },
          {
            caseId: "MULTI_ROLE_UNION_IN_SCOPE",
            actorRoles: ["AUDITOR", "INVENTORY_OFFICER"],
            actorFacilityIds: ["fac-A"],
            targetFacilityId: "fac-A",
            endpoint: "POST /api/v1/inventory/receipt",
          },
        ],
      },
    },
    expected: {
      expectedOutcome: {
        OUT_OF_SCOPE_LEDGER: { status: 403, code: "FORBIDDEN" },
        UNAUTHENTICATED_REQUEST: { status: 401, code: "UNAUTHENTICATED" },
        SELF_APPROVAL_TRANSFER: { status: 403, code: "FORBIDDEN" },
        AUDITOR_MUTATION: { status: 403, code: "FORBIDDEN" },
        MULTI_ROLE_UNION_IN_SCOPE: { allowed: true },
      },
    },
    explanation:
      "Authenticated out-of-scope access returns 403 FORBIDDEN (unauthenticated returns 401). Transfer approval requires donor scope AND actorUserId !== requestedById. AUDITOR alone cannot mutate, while combining AUDITOR + INVENTORY_OFFICER preserves INVENTORY_OFFICER write rights strictly within assigned FacilityMembership (fac-A).",
    boundaryConditions: [
      "Multi-role union (AUDITOR + INVENTORY_OFFICER) must NOT strip write permissions in-scope, and must NOT grant write permissions out-of-scope.",
      "Network donor summaries remain readable across facilities, but raw ledger/audit routes are strictly facility-scoped.",
    ],
  },
  {
    id: "OP-06-PHASE1-QUANTITIES-CONTRACT-REGRESSION",
    category: "OPERATIONAL_AND_PHASE1_REGRESSION",
    title: "Phase 1 usableQuantity() and inTransitQuantity() pure domain functions preserve exact contract behavior",
    status: "DETERMINISTIC",
    specReferences: [
      "src/domain/inventory/quantities.ts",
      "docs/IMPLEMENTATION_CONTRACT.md §2.1, §2.2, §4.4",
    ],
    input: {
      scenarioKind: "PHASE1_QUANTITIES_CONTRACT_REGRESSION",
      asOf: FIXED_TEST_AS_OF,
      payload: {
        asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
        facilityTimezone: FIXED_TEST_TIMEZONE,
        releasedUnexpiredBatch: {
          physicalQuantity: 100,
          reservedQuantity: 15,
          quarantinedQuantity: 10,
          expiredQuantity: 5,
          expiryDate: "2026-12-06", // expires today -> still usable
          qualityStatus: "RELEASED",
        },
        releasedExpiredYesterdayBatch: {
          physicalQuantity: 50,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          expiryDate: "2026-12-05", // < 2026-12-06 -> 0 usable
          qualityStatus: "RELEASED",
        },
        unreleasedBatch: {
          physicalQuantity: 40,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
          expiryDate: "2027-06-01",
          qualityStatus: "PENDING_QC",
        },
        shipmentLine: {
          dispatchedQuantity: 40,
          receivedGoodQuantity: 22,
          receivedDamagedQuantity: 3,
          discrepancyQuantity: 5,
        },
      },
    },
    expected: {
      expectedOutcome: {
        releasedUnexpiredUsable: 70,
        releasedExpiredYesterdayUsable: 0,
        unreleasedUsable: 0,
        inTransitRemaining: 10,
      },
    },
    explanation:
      "Direct regression anchor against Phase 1 src/domain/inventory/quantities.ts: usableQuantity returns 100 - 15 - 10 - 5 = 70 when expiryDate === asOfFacilityDate and qualityStatus === RELEASED, 0 when expiryDate < asOfFacilityDate or qualityStatus !== RELEASED; inTransitQuantity returns 40 - 22 - 3 - 5 = 10.",
    boundaryConditions: [
      "expiryDate === asOfFacilityDate (2026-12-06) returns 70; 2026-12-05 returns 0.",
      "inTransitQuantity accounts for all three deductions (good + damaged + discrepancy).",
    ],
  },
];
