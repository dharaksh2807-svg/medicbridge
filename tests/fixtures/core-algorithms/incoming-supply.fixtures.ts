import {
  FIXED_TEST_AS_OF,
  FIXED_TEST_LOCAL_DATE,
  FIXED_TEST_TIMEZONE,
  type BatchInput,
  type ConfirmedInboundPoLineInput,
  type ConfirmedInboundTransferInput,
  type CoreAlgorithmFixture,
} from "./types";

export type IncomingSupplyInput = {
  asOf: string;
  facilityTimezone: string;
  asOfFacilityDate: string;
  adu?: number;
  horizonDays?: number;
  safetyStockQuantity?: number;
  batches?: BatchInput[];
  transfers: ConfirmedInboundTransferInput[];
  purchaseOrderLines: ConfirmedInboundPoLineInput[];
};

export type IncomingSupplyExpected = {
  usableAvailableQuantity?: number;
  transferInboundQuantity: number;
  purchaseOrderInboundQuantity: number;
  totalConfirmedInboundQuantity: number;
  openProposedQuantity: number;
  projectedStockoutDayOffset?: number | null;
  safetyStockBreachDayOffset?: number | null;
  reasonCodes: string[];
};

export const INCOMING_SUPPLY_FIXTURES: readonly CoreAlgorithmFixture<
  IncomingSupplyInput,
  IncomingSupplyExpected
>[] = [
  {
    id: "IN-01-CONFIRMED-INBOUND-AGGREGATION",
    category: "INCOMING_SUPPLY",
    title: "Confirmed inbound sums eligible transfers (minus good, damaged, and discrepancy) and APPROVED/ORDERED POs",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/IMPLEMENTATION_CONTRACT.md §5 (getConfirmedInboundRemaining)",
      "docs/PHASE_0C1_FINAL_REVIEW.md DEC-05",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      transfers: [
        {
          transferId: "00000000-0000-4000-8000-000000000501",
          status: "RESERVED",
          approvedQuantity: 30,
          dispatchedQuantity: null,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-08T10:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000502",
          status: "IN_TRANSIT",
          approvedQuantity: 50,
          dispatchedQuantity: 45,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-07T14:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000503",
          status: "PARTIALLY_RECEIVED",
          approvedQuantity: 40,
          dispatchedQuantity: 40,
          receivedGoodQuantity: 20,
          receivedDamagedQuantity: 5,
          discrepancyQuantity: 3,
          estimatedArrivalAt: "2026-12-06T18:00:00.000Z",
        },
      ],
      purchaseOrderLines: [
        {
          purchaseOrderId: "00000000-0000-4000-8000-000000000601",
          status: "APPROVED",
          quantityOrdered: 100,
          quantityReceived: 0,
          expectedDeliveryAt: "2026-12-10T00:00:00.000Z",
        },
        {
          purchaseOrderId: "00000000-0000-4000-8000-000000000602",
          status: "ORDERED",
          quantityOrdered: 60,
          quantityReceived: 25,
          expectedDeliveryAt: "2026-12-09T00:00:00.000Z",
        },
      ],
    },
    expected: {
      transferInboundQuantity: 87,
      purchaseOrderInboundQuantity: 135,
      totalConfirmedInboundQuantity: 222,
      openProposedQuantity: 0,
      reasonCodes: [],
    },
    explanation:
      "RESERVED uses approvedQuantity (30). IN_TRANSIT uses dispatchedQuantity (45, not approvedQuantity 50). PARTIALLY_RECEIVED subtracts good (20), damaged (5), and discrepancy (3) from dispatched (40) = 12. Transfer total = 30 + 45 + 12 = 87. PO total = (100 - 0) + (60 - 25) = 135. Grand total = 222.",
    boundaryConditions: [
      "dispatchedQuantity (45) differs from approvedQuantity (50) — dispatchedQuantity takes precedence via ??.",
      "discrepancyQuantity (3) and receivedDamagedQuantity (5) are BOTH subtracted so lost/damaged units never inflate remaining inbound.",
      "Zero double-counting of already-received PO units (25).",
    ],
  },
  {
    id: "IN-02-UNCONFIRMED-AND-TERMINAL-EXCLUDED",
    category: "INCOMING_SUPPLY",
    title: "DRAFT/SUBMITTED/RECEIVED POs and PROPOSED/PENDING_APPROVAL/REJECTED/CANCELLED/EXCEPTION/COMPLETED transfers are excluded",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3 line 55",
      "docs/IMPLEMENTATION_CONTRACT.md §5, §11 (openProposedQuantity informational only)",
      "docs/TEST_PLAN.md PO-01",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      transfers: [
        {
          transferId: "00000000-0000-4000-8000-000000000511",
          status: "PROPOSED",
          approvedQuantity: null,
          dispatchedQuantity: null,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-07T00:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000512",
          status: "PENDING_APPROVAL",
          approvedQuantity: null,
          dispatchedQuantity: null,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-07T00:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000513",
          status: "REJECTED",
          approvedQuantity: 20,
          dispatchedQuantity: null,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-07T00:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000514",
          status: "CANCELLED",
          approvedQuantity: 25,
          dispatchedQuantity: null,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-07T00:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000515",
          status: "EXCEPTION",
          approvedQuantity: 30,
          dispatchedQuantity: 30,
          receivedGoodQuantity: 10,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 20,
          estimatedArrivalAt: "2026-12-07T00:00:00.000Z",
        },
        {
          transferId: "00000000-0000-4000-8000-000000000516",
          status: "COMPLETED",
          approvedQuantity: 40,
          dispatchedQuantity: 40,
          receivedGoodQuantity: 40,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-05T00:00:00.000Z",
        },
      ],
      purchaseOrderLines: [
        {
          purchaseOrderId: "00000000-0000-4000-8000-000000000611",
          status: "DRAFT",
          quantityOrdered: 100,
          quantityReceived: 0,
          expectedDeliveryAt: "2026-12-08T00:00:00.000Z",
        },
        {
          purchaseOrderId: "00000000-0000-4000-8000-000000000612",
          status: "SUBMITTED",
          quantityOrdered: 80,
          quantityReceived: 0,
          expectedDeliveryAt: "2026-12-08T00:00:00.000Z",
        },
        {
          purchaseOrderId: "00000000-0000-4000-8000-000000000613",
          status: "RECEIVED",
          quantityOrdered: 50,
          quantityReceived: 50,
          expectedDeliveryAt: "2026-12-05T00:00:00.000Z",
        },
      ],
    },
    expected: {
      transferInboundQuantity: 0,
      purchaseOrderInboundQuantity: 0,
      totalConfirmedInboundQuantity: 0,
      openProposedQuantity: 0,
      reasonCodes: [],
    },
    explanation:
      "Every listed transfer and PO is in an excluded status. Confirmed inbound is strictly 0. (Note: PROPOSED/PENDING_APPROVAL proposedQuantity is tracked separately as informational openProposedQuantity when present, never in confirmed inbound.)",
    boundaryConditions: [
      "Covers all 6 excluded TransferStatus values and all 3 excluded PurchaseOrderStatus values.",
      "EXCEPTION transfer with closed discrepancy must contribute 0.",
    ],
  },
  {
    id: "IN-03-RECEIPT-EXACTLY-ON-STOCKOUT-DAY",
    category: "INCOMING_SUPPLY",
    title: "Confirmed inbound arriving on the exact projected stockout day prevents stockout",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3, §13 ('Incoming receipt exactly on projected stockout date')",
      "docs/TEST_PLAN.md FC-03",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 5,
      horizonDays: 7,
      safetyStockQuantity: 10,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000521",
          batchNumber: "IN-03-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 13,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      transfers: [
        {
          transferId: "00000000-0000-4000-8000-000000000522",
          status: "IN_TRANSIT",
          approvedQuantity: 40,
          dispatchedQuantity: 40,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-09T00:00:00.000Z", // Day +3
        },
      ],
      purchaseOrderLines: [],
    },
    expected: {
      usableAvailableQuantity: 13,
      transferInboundQuantity: 40,
      purchaseOrderInboundQuantity: 0,
      totalConfirmedInboundQuantity: 40,
      openProposedQuantity: 0,
      safetyStockBreachDayOffset: 1,
      projectedStockoutDayOffset: null,
      reasonCodes: [],
    },
    explanation:
      "Without inbound, stock trajectory is Day 1=8 (< 10 safety stock breach), Day 2=3, Day 3=-2 (stockout). Because 40 confirmed units arrive on Day 3 (added before Day 3 demand is netted in projectedStock[d] = prev + receipts[d] - demand[d]), Day 3 ends at 3 + 40 - 5 = 38, and Day 7 ends at 18 (> 0). Inbound is NOT added to usableAvailableQuantity (remains 13) and NOT counted earlier than Day 3 (so Day 1 safety-stock breach still occurs).",
    boundaryConditions: [
      "Inbound must NOT prevent Day 1 safety-stock breach (arrives on Day 3, not Day 0).",
      "Inbound must NOT inflate usableAvailableQuantity on Day 0 (remains 13, not 53).",
      "Inbound arriving on Day 3 prevents the Day 3 stockout.",
    ],
  },
  {
    id: "IN-04-RECEIPT-ONE-DAY-AFTER-STOCKOUT",
    category: "INCOMING_SUPPLY",
    title: "Confirmed inbound arriving 1 day after stockout does NOT retroactively erase the stockout",
    status: "DETERMINISTIC",
    specReferences: [
      "docs/ALGORITHMS.md §3 ('first day projected usable stock falls below or equal to zero')",
      "docs/TEST_PLAN.md FC-03",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 5,
      horizonDays: 7,
      safetyStockQuantity: 10,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000531",
          batchNumber: "IN-04-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 13,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      transfers: [
        {
          transferId: "00000000-0000-4000-8000-000000000532",
          status: "IN_TRANSIT",
          approvedQuantity: 40,
          dispatchedQuantity: 40,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: "2026-12-10T00:00:00.000Z", // Day +4 (1 day after Day 3 stockout)
        },
      ],
      purchaseOrderLines: [],
    },
    expected: {
      usableAvailableQuantity: 13,
      transferInboundQuantity: 40,
      purchaseOrderInboundQuantity: 0,
      totalConfirmedInboundQuantity: 40,
      openProposedQuantity: 0,
      safetyStockBreachDayOffset: 1,
      projectedStockoutDayOffset: 3,
      reasonCodes: [],
    },
    explanation:
      "Day 1 = 8 (< 10 breach), Day 2 = 3, Day 3 = -2 (stockout!). Even though 40 units arrive on Day 4, stockout has already occurred on Day 3 and must be reported as Day 3.",
    boundaryConditions: [
      "Verifies first-crossing semantics: later replenishment never clears an earlier stockout date.",
      "Contrasts directly with IN-03 (Day 3 arrival vs Day 4 arrival).",
    ],
  },
  {
    id: "IN-05-MISSING-OR-OVERDUE-ETA-AND-INBOUND-EXPIRY-AMBIGUITY",
    category: "INCOMING_SUPPLY",
    title: "Confirmed inbound with null/overdue expectedArrivalAt or near-term batchExpirySnapshot",
    status: "AMBIGUOUS_BUSINESS_RULE",
    specReferences: [
      "docs/ALGORITHMS.md §3, §12 rule 2",
      "docs/IMPLEMENTATION_CONTRACT.md §5, §6",
      "prisma/schema.prisma (Transfer.estimatedArrivalAt?, PurchaseOrder.expectedDeliveryAt?)",
    ],
    input: {
      asOf: FIXED_TEST_AS_OF,
      facilityTimezone: FIXED_TEST_TIMEZONE,
      asOfFacilityDate: FIXED_TEST_LOCAL_DATE,
      adu: 5,
      horizonDays: 10,
      safetyStockQuantity: 10,
      batches: [
        {
          id: "00000000-0000-4000-8000-000000000541",
          batchNumber: "IN-05-B1",
          expiryDate: "2027-06-01",
          receivedAt: "2026-11-01T08:00:00.000Z",
          qualityStatus: "RELEASED",
          physicalQuantity: 12,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      ],
      transfers: [
        {
          transferId: "00000000-0000-4000-8000-000000000542",
          status: "IN_TRANSIT",
          approvedQuantity: 25,
          dispatchedQuantity: 25,
          receivedGoodQuantity: 0,
          receivedDamagedQuantity: 0,
          discrepancyQuantity: 0,
          estimatedArrivalAt: null, // Undated confirmed inbound
          batchExpirySnapshot: "2026-12-10", // Expires Day +4
        },
      ],
      purchaseOrderLines: [
        {
          purchaseOrderId: "00000000-0000-4000-8000-000000000641",
          status: "ORDERED",
          quantityOrdered: 30,
          quantityReceived: 0,
          expectedDeliveryAt: "2026-12-04T00:00:00.000Z", // 2 days overdue relative to asOf
        },
      ],
    },
    expected: null,
    ambiguity: {
      ambiguityId: "AMB-09",
      title: "Handling of null/overdue inbound ETAs and inbound batch expiry during daily projection (also AMB-10)",
      conflictingOrMissingRule:
        "IMPLEMENTATION_CONTRACT.md §5 counts RESERVED/DISPATCHED/IN_TRANSIT transfers and APPROVED/ORDERED POs in confirmed inbound, and prisma/schema.prisma allows nullable estimatedArrivalAt/expectedDeliveryAt. Neither ALGORITHMS.md nor IMPLEMENTATION_CONTRACT.md specifies (AMB-09) which day offset undated or overdue inbound arrives on in projectedStock[d] (exclude with warning vs Day 1), nor (AMB-10) whether inbound transfer batchExpirySnapshot enters the FEFO expiry-aware projection queue.",
      sourceDocs: [
        "docs/ALGORITHMS.md §3",
        "docs/IMPLEMENTATION_CONTRACT.md §5, §6",
        "prisma/schema.prisma",
      ],
      candidateInterpretations: [
        "Exclude undated/overdue inbound from daily projectedStock[d] and emit INBOUND_ETA_MISSING / INBOUND_OVERDUE while still reporting totalConfirmedInboundQuantity = 55.",
        "Place overdue inbound on Day 1 and exclude null-ETA inbound with INBOUND_ETA_MISSING.",
        "For AMB-10: insert inbound transfer lines with batchExpirySnapshot into the FEFO bucket list so they expire if expiryDay < projectionDay.",
      ],
      blockingQuestion:
        "How should confirmed inbound with null or past-due expectedArrivalAt be scheduled in daily projection, and should inbound transfer batches participate in mid-horizon expiry?",
    },
    explanation:
      "totalConfirmedInboundQuantity is unambiguously 25 + 30 = 55 under IMPLEMENTATION_CONTRACT.md §5, but the day-by-day projectedStockoutAt cannot be determined without ratified rules for null/overdue ETAs and inbound expiry.",
    boundaryConditions: [
      "estimatedArrivalAt === null on an IN_TRANSIT transfer.",
      "expectedDeliveryAt < asOf (2 days overdue) on an ORDERED PO.",
      "batchExpirySnapshot falls inside the 10-day forecast horizon.",
    ],
  },
];
