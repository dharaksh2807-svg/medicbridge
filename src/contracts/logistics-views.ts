import type {
  CostEstimateDTO,
  DonorCandidateDTO,
  FacilityDTO,
  MedicineDTO,
  RecommendationDTO,
  RouteDTO,
  TransferDTO,
  TransportEstimateDTO,
} from "@/contracts/dto";
import type {
  CanonicalRoleCode,
  DataProvenance,
  RouteSource,
  UrgencyTier,
} from "@/contracts/display";

/**
 * Approved Facility Location Contract & Logistics Map View Models.
 * Strictly consumes Phase 0 DTO shapes from `src/contracts/dto.ts`.
 */

export type FacilityMarkerShape =
  "hospital" | "clinic" | "care_centre" | "depot";

export type FacilityNetworkRole =
  | "RECIPIENT_SELECTED"
  | "DONOR_SELECTED"
  | "DONOR_ELIGIBLE"
  | "DONOR_CONSTRAINED"
  | "SHORTAGE_RECIPIENT"
  | "SURPLUS_NODE"
  | "HEALTHY_NODE";

export type MapFacilityNode = {
  facility: FacilityDTO;
  region: string;
  timezone: string;
  worstSeverity: UrgencyTier | "NONE";
  shortageCount: number;
  surplusMedicineCount: number;
  surplusTotalUnits: number;
  pendingInboundCount: number;
  pendingOutboundCount: number;
  hasColdChain: boolean;
  isInUserScope: boolean;
  isMetroCluster: boolean;
  coordinatesValid: boolean;
  markerShape: FacilityMarkerShape;
  activeShortageIds: string[];
  surplusHighlights: Array<{
    medicineId: string;
    canonicalCode: string;
    displayName: string;
    availableSurplus: number;
    unitOfMeasure: string;
  }>;
};

export interface TransportProfileOption {
  id: string;
  key: string;
  name: string;
  currency: string;
  fixedVehicleMinor: number;
  ratePerKmMinor: number;
  handlingCostMinor: number;
  specialHandlingMinor: number;
  coldChainCostMinor: number;
  supportsColdChain: boolean;
  maxUnitsPerTrip: number;
  maxColdChainTransitMinutes: number | null;
  speedMultiplier: number;
  source: "CONFIGURED_SIMULATION";
}

export interface RouteGeometryCorridor {
  id: string;
  originFacilityId: string;
  destinationFacilityId: string;
  originCode: string;
  destinationCode: string;
  straightLineDistanceKm: number | null;
  roadDistanceKm: number | null;
  travelDurationMinutes: number | null;
  source: RouteSource;
  retrievedAt: string | null;
  notes: string;
  /** Ordered [lat, lng] waypoints representing road corridor geometry (distinct from straight chord). */
  waypoints: Array<[number, number]>;
}

export interface EnrichedDonorCandidate {
  candidate: DonorCandidateDTO;
  donorCode: string;
  donorName: string;
  donorRegion: string;
  donorPostTransferUsable: number;
  donorSafetyStock: number;
  donorDaysOfSupplyAfter: number | null;
  coldChainCompatible: boolean;
  capacityCapped: boolean;
  maxUnitsPerTrip: number;
  transportProfileKey: string;
  transportProfileName: string;
  waypoints: Array<[number, number]>;
  batchNumbers: Record<string, string>;
  reasonSummary: string;
  provenance: DataProvenance;
}

export interface ShortageRecommendationCase {
  dataSource?: "api";
  recommendation: RecommendationDTO;
  scenarioCode: string;
  recipientCode: string;
  recipientName: string;
  recipientRegion: string;
  medicine: MedicineDTO;
  usableAvailableQuantity: number;
  safetyStockQuantity: number;
  confirmedInboundQuantity: number;
  openProposedQuantity: number;
  averageDailyUsage: number;
  daysOfSupply: number | null;
  deliveryDeadlineAt: string | null;
  deliverySafetyBufferMinutes: number;
  minRemainingShelfLifeDays: number | null;
  summaryNote: string;
  candidates: EnrichedDonorCandidate[];
  provenance: DataProvenance;
}

export interface ActiveTransferCorridor {
  transfer: TransferDTO;
  donorCode: string;
  donorName: string;
  recipientCode: string;
  recipientName: string;
  medicineCode: string;
  medicineName: string;
  unitOfMeasure: string;
  priority: UrgencyTier;
  roadDistanceKm: number | null;
  straightLineDistanceKm: number | null;
  etaMinutes: number | null;
  routeSource: RouteSource;
  waypoints: Array<[number, number]>;
  provenance: DataProvenance;
}

export interface LogisticsMapActorScope {
  userId: string;
  roles: CanonicalRoleCode[];
  facilityIds: string[];
  isAdmin: boolean;
  scenarioAsOf: string;
}

export type AdapterPreviewMode =
  "SIMULATED_FALLBACK" | "MOCK_PROVIDER_COMPARISON" | "PROVIDER_UNAVAILABLE";

export interface MapLayerVisibility {
  facilities: boolean;
  shortageRecipients: boolean;
  donorFacilities: boolean;
  selectedAndAlternativeRoutes: boolean;
  activeTransfers: boolean;
  straightLineReference: boolean;
}

export interface LogisticsMapFilters {
  severity: UrgencyTier | "ALL";
  coldChainOnly: boolean;
  feasibleDonorsOnly: boolean;
  searchQuery: string;
}

export type NetworkViewportScope = "metro" | "full";
export type LogisticsViewMode = "map" | "list";
export type InspectorTab = "facility" | "donors" | "alternatives";

export interface LogisticsNetworkPayload {
  asOf: string;
  currency: string;
  facilities: MapFacilityNode[];
  shortages: ShortageRecommendationCase[];
  corridors: RouteGeometryCorridor[];
  activeTransfers: ActiveTransferCorridor[];
  transportProfiles: TransportProfileOption[];
  routingHealth: "OSRM_LIVE" | "SIMULATED_FALLBACK" | "UNAVAILABLE";
  dataSource: "api" | "simulated_fallback";
  unavailable?: Array<{
    facilityId: string;
    medicineId: string;
    reasonCodes: string[];
  }>;
  endpointStatusNote?: string;
}

export interface RouteAlternativeComparisonRow {
  id: string;
  donorFacility: FacilityDTO;
  donorCode: string;
  donorName: string;
  transportProfileKey: string;
  transportProfileName: string;
  feasible: boolean;
  rejectionCodes: string[];
  transferableQuantity: number;
  route: RouteDTO;
  transport: TransportEstimateDTO;
  cost: CostEstimateDTO;
  rankScore: number | null;
  detourRatio: number | null;
  isFastestOnTime: boolean;
  isLowestCost: boolean;
  isTopRanked: boolean;
  provenance: DataProvenance;
}
