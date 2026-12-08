import type {
  CostEstimateDTO,
  ForecastDTO,
  MedicineDTO,
  RecommendationDTO,
  RouteDTO,
  TransportEstimateDTO,
} from "../../../src/contracts/dto";
import type { TransferStatus } from "../../../src/contracts/transfers";

export type CoreAlgorithmCategory =
  | "STOCKOUT_FORECASTING"
  | "SAFETY_STOCK_BREACHES"
  | "EXPIRY_FEFO"
  | "DEMAND_SURGES"
  | "EMERGENCY_PRIORITY"
  | "INCOMING_SUPPLY"
  | "MISSING_INCOMPLETE_DATA"
  | "OPERATIONAL_AND_PHASE1_REGRESSION";

export type FixtureStatus = "DETERMINISTIC" | "AMBIGUOUS_BUSINESS_RULE";

export type AmbiguityReference = {
  ambiguityId: string;
  title: string;
  conflictingOrMissingRule: string;
  sourceDocs: string[];
  candidateInterpretations: string[];
  blockingQuestion: string;
};

export type CoreAlgorithmFixture<TInput, TExpected> = {
  id: string;
  category: CoreAlgorithmCategory;
  title: string;
  status: FixtureStatus;
  specReferences: string[];
  input: TInput;
  /**
   * Populated ONLY when the approved specifications define an unambiguous
   * deterministic output. Explicitly `null` when `status === "AMBIGUOUS_BUSINESS_RULE"`.
   */
  expected: TExpected | null;
  /**
   * Populated when `status === "AMBIGUOUS_BUSINESS_RULE"` to explain why an
   * expected result was intentionally withheld instead of invented.
   */
  ambiguity?: AmbiguityReference;
  explanation: string;
  boundaryConditions: string[];
};

export type BatchInput = {
  id: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD calendar date in facility local timezone
  receivedAt: string; // ISO-8601 UTC timestamp
  qualityStatus: "RELEASED" | "PENDING_QC" | "QUARANTINED" | "REJECTED";
  physicalQuantity: number;
  reservedQuantity: number;
  quarantinedQuantity: number;
  expiredQuantity: number;
};

export type DailyObservationInput = {
  date: string; // YYYY-MM-DD
  quantity: number | null; // null = missing observation (NOT zero)
};

export type ConfirmedInboundTransferInput = {
  transferId: string;
  status: TransferStatus;
  approvedQuantity: number | null;
  dispatchedQuantity: number | null;
  receivedGoodQuantity: number;
  receivedDamagedQuantity: number;
  discrepancyQuantity: number;
  estimatedArrivalAt: string | null;
  batchExpirySnapshot?: string | null;
};

export type ConfirmedInboundPoLineInput = {
  purchaseOrderId: string;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "ORDERED" | "RECEIVED";
  quantityOrdered: number;
  quantityReceived: number;
  expectedDeliveryAt: string | null;
};

export type ForecastDataQuality = ForecastDTO["dataQuality"];
export type ForecastMethod = ForecastDTO["method"];
export type MedicineCriticality = MedicineDTO["criticality"];
export type UrgencyTier = RecommendationDTO["priority"];
export type RouteSource = RouteDTO["source"];
export type TransportFeasibility = TransportEstimateDTO["feasibility"];
export type CostSource = CostEstimateDTO["source"];

export const FIXED_TEST_AS_OF = "2026-12-06T00:00:00.000Z";
export const FIXED_TEST_LOCAL_DATE = "2026-12-06";
export const FIXED_TEST_TIMEZONE = "Asia/Kolkata";
