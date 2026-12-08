import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";
import type {
  ActiveTransferCorridor,
  EnrichedDonorCandidate,
  FacilityMarkerShape,
  LogisticsMapActorScope,
  LogisticsNetworkPayload,
  MapFacilityNode,
  RouteGeometryCorridor,
  ShortageRecommendationCase,
  TransportProfileOption,
} from "./types";

/**
 * ISOLATED DETERMINISTIC SYNTHETIC FIXTURES FOR PHASE 3E LOGISTICS NETWORK MAP
 *
 * Strictly pre-computed synthetic outputs aligned to:
 * - scripts/seed/ids.ts & scripts/seed/catalog.ts
 * - scripts/seed/scenarios.ts
 * - tests/fixtures/EXPECTED_OUTPUTS.md
 * - docs/DEMO_SCENARIO.md
 *
 * Used ONLY when backend 3A-3D / Phase 4 endpoints are not yet available.
 * Never claims live OSRM traffic, clinical validity, or real-world carrier quotes.
 */

export const LOGISTICS_SCENARIO_AS_OF = "2026-12-06T00:00:00.000Z";
export const LOGISTICS_ROUTE_RETRIEVED_AT = "2026-12-05T23:00:00.000Z";

export const SEEDED_LOGISTICS_FACILITY_IDS = {
  "DEMO-A": "8d90f3dc-a984-433a-a433-154939c46d37",
  "DEMO-B": "fb0d1190-6c1c-436c-afb1-bbeb3c5b3011",
  "DEMO-C": "325bf7e7-0e00-4cb1-af54-344e07ee9202",
  "DEMO-D": "d674e4e5-37cb-49c0-a86e-a80d28e4bf12",
  "DEMO-E": "c6442afb-e511-4abd-a88a-5592825ca6a1",
  "DEMO-F": "04e194ab-15b8-4de3-aff0-b9f548715518",
  "DEMO-G": "57df50bc-2ab8-4362-ac69-1375dd1cbaae",
  "DEMO-H": "b9d77fcd-4901-4462-a3d5-19dcc3326def",
  "DEMO-I": "fcf52933-f71f-4204-ae2f-e95f58334ecb",
  "DEMO-J": "e093a353-2596-49eb-a6c8-1e75660c366a",
} as const;

export const SEEDED_LOGISTICS_MEDICINE_IDS = {
  "DEMO-X": "3bf53b67-8158-48dd-a43e-758f5762df3a",
  "SYN-MED-02": "6d7d030f-7737-4ca4-aaeb-139c23b4930a",
  "SYN-MED-03": "a9629602-4286-41b8-a980-823b9f15473d",
  "SYN-MED-04": "bbf0f112-68c8-43cb-a28e-967968bcc5cd",
  "SYN-MED-05": "40dce081-0907-48ff-abef-56cab48e7330",
  "SYN-MED-06": "3cbe3ca3-47d2-40a7-afa2-8dc101a16c50",
  "SYN-MED-07": "e7c90cfd-7f60-461c-a32c-9d11566df6f3",
  "SYN-MED-09": "352f9cfa-06d3-485e-a8ef-abd79c4dc445",
  "SYN-MED-10": "b2dc3fe5-821f-41fa-ae35-24c5f865eb3c",
} as const;

export function areValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Pure geometric Haversine straight-line calculation (R = 6371.0088 km).
 * Strictly distinct from road distance; never used as a substitute for road distance.
 */
export function computeHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371.0088;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(3));
}

export function resolveFacilityMarkerShape(type: string): FacilityMarkerShape {
  const upper = type.toUpperCase();
  if (upper.includes("DEPOT") || upper.includes("WAREHOUSE")) return "depot";
  if (upper.includes("CARE_CENTRE") || upper.includes("SPECIALTY")) return "care_centre";
  if (upper.includes("CLINIC") || upper.includes("HEALTH_CENTRE") || upper.includes("PRIMARY")) {
    return "clinic";
  }
  return "hospital";
}

export function isMetroClusterCoordinate(
  lat: number | null,
  lng: number | null,
): boolean {
  if (!areValidCoordinates(lat, lng) || typeof lng !== "number") return false;
  return lat >= 23.0 && lat <= 23.6 && lng >= 77.0 && lng <= 78.0;
}

export const FALLBACK_LOGISTICS_FACILITIES: FacilityDTO[] = [
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    status: "ACTIVE",
    latitude: 23.2599,
    longitude: 77.4126,
    address: "Synthetic Metro Sector 1 (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    latitude: 23.28,
    longitude: 77.39,
    address: "Synthetic Metro North Corridor (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "CONTROLLED"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-C"],
    code: "DEMO-C",
    name: "Synthetic East Care Centre",
    type: "CARE_CENTRE",
    status: "ACTIVE",
    latitude: 23.25,
    longitude: 77.45,
    address: "Synthetic Metro East Avenue (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"],
    code: "DEMO-D",
    name: "Synthetic West Regional Depot",
    type: "REGIONAL_DEPOT",
    status: "ACTIVE",
    latitude: 23.225,
    longitude: 77.31,
    address: "Synthetic Regional Logistics Park West (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "FROZEN", "CONTROLLED"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-E"],
    code: "DEMO-E",
    name: "Synthetic South Care Hospital",
    type: "DISTRICT_HOSPITAL",
    status: "ACTIVE",
    latitude: 23.195,
    longitude: 77.435,
    address: "Synthetic Metro South Sector 4 (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
    code: "DEMO-F",
    name: "Synthetic Central Polyclinic",
    type: "CLINIC",
    status: "ACTIVE",
    latitude: 23.245,
    longitude: 77.402,
    address: "Synthetic Old Market Lane (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-G"],
    code: "DEMO-G",
    name: "Synthetic Outer Ring Health Centre",
    type: "PRIMARY_HEALTH_CENTRE",
    status: "ACTIVE",
    latitude: 23.35,
    longitude: 77.52,
    address: "Synthetic Outer Ring Block B (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-H"],
    code: "DEMO-H",
    name: "Synthetic North-West Specialty Clinic",
    type: "SPECIALTY_CLINIC",
    status: "ACTIVE",
    latitude: 23.31,
    longitude: 77.34,
    address: "Synthetic Science Campus West (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-I"],
    code: "DEMO-I",
    name: "Synthetic Far Horizon General Hospital",
    type: "REGIONAL_HOSPITAL",
    status: "ACTIVE",
    latitude: 25.4358,
    longitude: 81.8463,
    address: "Synthetic Inter-District Highway Zone (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
    timezone: "Asia/Kolkata",
  },
  {
    id: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-J"],
    code: "DEMO-J",
    name: "Synthetic Lakeside Primary Unit",
    type: "PRIMARY_HEALTH_CENTRE",
    status: "ACTIVE",
    latitude: 23.21,
    longitude: 77.375,
    address: "Synthetic Lakeside Perimeter Road (Simulated Coordinates)",
    storageCapabilities: ["AMBIENT"],
    timezone: "Asia/Kolkata",
  },
];

export const MOCK_MEDICINES_MAP: Record<string, MedicineDTO> = {
  "DEMO-X": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["DEMO-X"],
    canonicalCode: "DEMO-X",
    genericName: "Synthetic Medicine X",
    displayName: "Medicine X (Synthetic)",
    strength: "10 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "DEMO",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    active: true,
  },
  "SYN-MED-02": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-02"],
    canonicalCode: "SYN-MED-02",
    genericName: "Synthetic Ceftriaxone Sodium",
    displayName: "Ceftriaxone Sodium 1g Vial (Synthetic)",
    strength: "1 g",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "ANTIBIOTIC",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    active: true,
  },
  "SYN-MED-03": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-03"],
    canonicalCode: "SYN-MED-03",
    genericName: "Synthetic Azithromycin",
    displayName: "Azithromycin 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    active: true,
  },
  "SYN-MED-04": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-04"],
    canonicalCode: "SYN-MED-04",
    genericName: "Synthetic Insulin Glargine",
    displayName: "Insulin Glargine 100 IU/mL Pen (Synthetic)",
    strength: "100 IU/mL",
    dosageForm: "PEN",
    unitOfMeasure: "PEN",
    category: "COLD_CHAIN_BIOLOGIC",
    criticality: "CRITICAL",
    storageRequirements: ["COLD_CHAIN"],
    active: true,
  },
  "SYN-MED-05": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-05"],
    canonicalCode: "SYN-MED-05",
    genericName: "Synthetic Epinephrine",
    displayName: "Epinephrine 1mg/mL Ampoule (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "EMERGENCY_CARE",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    active: true,
  },
  "SYN-MED-07": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-07"],
    canonicalCode: "SYN-MED-07",
    genericName: "Synthetic Norepinephrine Bitartrate",
    displayName: "Norepinephrine 4mg/4mL Vial (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "EMERGENCY_CARE",
    criticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    active: true,
  },
  "SYN-MED-10": {
    id: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-10"],
    canonicalCode: "SYN-MED-10",
    genericName: "Synthetic Salbutamol Sulfate",
    displayName: "Salbutamol 100mcg Inhaler (Synthetic)",
    strength: "100 mcg/puff",
    dosageForm: "INHALER",
    unitOfMeasure: "CANISTER",
    category: "RESPIRATORY",
    criticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    active: true,
  },
};

export const MOCK_TRANSPORT_PROFILES: TransportProfileOption[] = [
  {
    id: "profile-ambient-van",
    key: "ambient-van",
    name: "Synthetic Ambient Light Van",
    currency: "INR",
    fixedVehicleMinor: 15000,
    ratePerKmMinor: 1800,
    handlingCostMinor: 5000,
    specialHandlingMinor: 0,
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 500,
    maxColdChainTransitMinutes: null,
    speedMultiplier: 1.0,
    source: "CONFIGURED_SIMULATION",
  },
  {
    id: "profile-cold-chain-van",
    key: "cold-chain-van",
    name: "Synthetic Cold-Chain Refrigerated Van",
    currency: "INR",
    fixedVehicleMinor: 35000,
    ratePerKmMinor: 3000,
    handlingCostMinor: 8000,
    specialHandlingMinor: 2500,
    coldChainCostMinor: 20000,
    supportsColdChain: true,
    maxUnitsPerTrip: 200,
    maxColdChainTransitMinutes: 240,
    speedMultiplier: 1.0,
    source: "CONFIGURED_SIMULATION",
  },
  {
    id: "profile-express-cold-courier",
    key: "express-cold-courier",
    name: "Synthetic Cold-Chain Express Courier",
    currency: "INR",
    fixedVehicleMinor: 25000,
    ratePerKmMinor: 4000,
    handlingCostMinor: 6000,
    specialHandlingMinor: 5000,
    coldChainCostMinor: 15000,
    supportsColdChain: true,
    maxUnitsPerTrip: 120,
    maxColdChainTransitMinutes: 180,
    speedMultiplier: 0.78,
    source: "CONFIGURED_SIMULATION",
  },
  {
    id: "profile-regional-truck",
    key: "regional-truck",
    name: "Synthetic Regional Heavy Ambient Truck",
    currency: "INR",
    fixedVehicleMinor: 50000,
    ratePerKmMinor: 2500,
    handlingCostMinor: 12000,
    specialHandlingMinor: 0,
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 2000,
    maxColdChainTransitMinutes: null,
    speedMultiplier: 1.18,
    source: "CONFIGURED_SIMULATION",
  },
];

const FACILITY_REGIONS: Record<string, string> = {
  "DEMO-A": "Metro Central",
  "DEMO-B": "Metro North",
  "DEMO-C": "Metro East",
  "DEMO-D": "Regional West",
  "DEMO-E": "Metro South",
  "DEMO-F": "Metro Central",
  "DEMO-G": "Outer Ring",
  "DEMO-H": "Metro North-West",
  "DEMO-I": "Inter-District Corridor",
  "DEMO-J": "Metro South-West",
};

/**
 * Deterministic road corridor waypoints (`[lat, lng]`) so simulated road corridors
 * visibly follow plausible corridor paths distinct from straight Haversine lines.
 */
function buildCorridorWaypoints(
  origin: FacilityDTO,
  destination: FacilityDTO,
): Array<[number, number]> {
  const oLat = origin.latitude;
  const oLng = origin.longitude;
  const dLatCoord = destination.latitude;
  const dLngCoord = destination.longitude;
  if (
    !areValidCoordinates(oLat, oLng) ||
    !areValidCoordinates(dLatCoord, dLngCoord) ||
    typeof oLng !== "number" ||
    typeof dLngCoord !== "number"
  ) {
    return [];
  }
  const key = `${origin.code}->${destination.code}`;
  const customWaypoints: Record<string, Array<[number, number]>> = {
    "DEMO-B->DEMO-A": [
      [23.28, 77.39],
      [23.274, 77.402],
      [23.266, 77.406],
      [23.2599, 77.4126],
    ],
    "DEMO-C->DEMO-A": [
      [23.25, 77.45],
      [23.249, 77.434],
      [23.255, 77.421],
      [23.2599, 77.4126],
    ],
    "DEMO-D->DEMO-A": [
      [23.225, 77.31],
      [23.235, 77.345],
      [23.248, 77.382],
      [23.2599, 77.4126],
    ],
    "DEMO-H->DEMO-A": [
      [23.31, 77.34],
      [23.296, 77.368],
      [23.278, 77.392],
      [23.2599, 77.4126],
    ],
    "DEMO-I->DEMO-A": [
      [25.4358, 81.8463],
      [24.92, 80.54],
      [24.18, 79.15],
      [23.58, 78.18],
      [23.2599, 77.4126],
    ],
    "DEMO-J->DEMO-A": [
      [23.21, 77.375],
      [23.227, 77.389],
      [23.244, 77.401],
      [23.2599, 77.4126],
    ],
    "DEMO-E->DEMO-F": [
      [23.195, 77.435],
      [23.214, 77.424],
      [23.232, 77.411],
      [23.245, 77.402],
    ],
    "DEMO-G->DEMO-F": [
      [23.35, 77.52],
      [23.318, 77.479],
      [23.281, 77.436],
      [23.245, 77.402],
    ],
    "DEMO-D->DEMO-F": [
      [23.225, 77.31],
      [23.231, 77.352],
      [23.239, 77.381],
      [23.245, 77.402],
    ],
    "DEMO-B->DEMO-F": [
      [23.28, 77.39],
      [23.266, 77.396],
      [23.254, 77.399],
      [23.245, 77.402],
    ],
    "DEMO-D->DEMO-H": [
      [23.225, 77.31],
      [23.262, 77.318],
      [23.291, 77.329],
      [23.31, 77.34],
    ],
    "DEMO-E->DEMO-J": [
      [23.195, 77.435],
      [23.199, 77.409],
      [23.205, 77.389],
      [23.21, 77.375],
    ],
    "DEMO-B->DEMO-G": [
      [23.28, 77.39],
      [23.306, 77.438],
      [23.331, 77.482],
      [23.35, 77.52],
    ],
  };

  if (customWaypoints[key]) return customWaypoints[key];

  const midLat = (oLat + dLatCoord) / 2;
  const midLng = (oLng + dLngCoord) / 2;
  const dLat = dLatCoord - oLat;
  const dLng = dLngCoord - oLng;
  return [
    [oLat, oLng],
    [Number((midLat - dLng * 0.09).toFixed(5)), Number((midLng + dLat * 0.09).toFixed(5))],
    [dLatCoord, dLngCoord],
  ];
}

const FACILITY_BY_CODE = new Map(
  FALLBACK_LOGISTICS_FACILITIES.map((f) => [f.code, f]),
);

function getFac(code: keyof typeof SEEDED_LOGISTICS_FACILITY_IDS): FacilityDTO {
  const f = FACILITY_BY_CODE.get(code);
  if (!f) throw new Error(`Missing fallback facility ${code}`);
  return f;
}

export const MOCK_ROUTE_CORRIDORS: RouteGeometryCorridor[] = [
  {
    id: "route-b-a",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    originCode: "DEMO-B",
    destinationCode: "DEMO-A",
    straightLineDistanceKm: 3.213,
    roadDistanceKm: 4.5,
    travelDurationMinutes: 14,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "Flagship metro corridor B -> A (simulated road route)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-B"), getFac("DEMO-A")),
  },
  {
    id: "route-c-a",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-C"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    originCode: "DEMO-C",
    destinationCode: "DEMO-A",
    straightLineDistanceKm: 3.976,
    roadDistanceKm: 5.6,
    travelDurationMinutes: 18,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "Flagship alternative metro corridor C -> A (simulated road route)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-C"), getFac("DEMO-A")),
  },
  {
    id: "route-d-a",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    originCode: "DEMO-D",
    destinationCode: "DEMO-A",
    straightLineDistanceKm: 11.178,
    roadDistanceKm: 15.2,
    travelDurationMinutes: 35,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "West Regional Depot to Central Community Hospital (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-D"), getFac("DEMO-A")),
  },
  {
    id: "route-h-a",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-H"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    originCode: "DEMO-H",
    destinationCode: "DEMO-A",
    straightLineDistanceKm: 9.275,
    roadDistanceKm: 12.8,
    travelDurationMinutes: 28,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "North-West Specialty Clinic to Central Community Hospital (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-H"), getFac("DEMO-A")),
  },
  {
    id: "route-i-a",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-I"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    originCode: "DEMO-I",
    destinationCode: "DEMO-A",
    straightLineDistanceKm: 510.123,
    roadDistanceKm: 640.0,
    travelDurationMinutes: 1140,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "Long-haul inter-district highway I -> A (19h transit; deadline failure fixture)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-I"), getFac("DEMO-A")),
  },
  {
    id: "route-j-a",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-J"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
    originCode: "DEMO-J",
    destinationCode: "DEMO-A",
    straightLineDistanceKm: 6.749,
    roadDistanceKm: 9.4,
    travelDurationMinutes: 24,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "Lakeside Primary Unit to Central Community Hospital (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-J"), getFac("DEMO-A")),
  },
  {
    id: "route-e-f",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-E"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
    originCode: "DEMO-E",
    destinationCode: "DEMO-F",
    straightLineDistanceKm: 6.503,
    roadDistanceKm: 9.1,
    travelDurationMinutes: 25,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "South Care Hospital to Central Polyclinic (near-expiry rescue corridor)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-E"), getFac("DEMO-F")),
  },
  {
    id: "route-g-f",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-G"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
    originCode: "DEMO-G",
    destinationCode: "DEMO-F",
    straightLineDistanceKm: 16.779,
    roadDistanceKm: 23.4,
    travelDurationMinutes: 52,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "Outer Ring Health Centre to Central Polyclinic (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-G"), getFac("DEMO-F")),
  },
  {
    id: "route-d-f",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
    originCode: "DEMO-D",
    destinationCode: "DEMO-F",
    straightLineDistanceKm: 9.66,
    roadDistanceKm: 13.4,
    travelDurationMinutes: 32,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "West Regional Depot to Central Polyclinic (emergency surge rescue)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-D"), getFac("DEMO-F")),
  },
  {
    id: "route-b-f",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
    originCode: "DEMO-B",
    destinationCode: "DEMO-F",
    straightLineDistanceKm: 4.08,
    roadDistanceKm: 5.8,
    travelDurationMinutes: 17,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "North District Hospital to Central Polyclinic (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-B"), getFac("DEMO-F")),
  },
  {
    id: "route-d-h",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-H"],
    originCode: "DEMO-D",
    destinationCode: "DEMO-H",
    straightLineDistanceKm: 9.936,
    roadDistanceKm: 14.5,
    travelDurationMinutes: 33,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "West Regional Depot to North-West Specialty Clinic (in-transit pipeline corridor)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-D"), getFac("DEMO-H")),
  },
  {
    id: "route-e-j",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-E"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-J"],
    originCode: "DEMO-E",
    destinationCode: "DEMO-J",
    straightLineDistanceKm: 6.355,
    roadDistanceKm: 8.7,
    travelDurationMinutes: 22,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "South Care Hospital to Lakeside Primary Unit (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-E"), getFac("DEMO-J")),
  },
  {
    id: "route-b-g",
    originFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
    destinationFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-G"],
    originCode: "DEMO-B",
    destinationCode: "DEMO-G",
    straightLineDistanceKm: 15.389,
    roadDistanceKm: 21.0,
    travelDurationMinutes: 48,
    source: "SIMULATED",
    retrievedAt: LOGISTICS_ROUTE_RETRIEVED_AT,
    notes: "North District Hospital to Outer Ring Health Centre (simulated)",
    waypoints: buildCorridorWaypoints(getFac("DEMO-B"), getFac("DEMO-G")),
  },
];

function findCorridor(originCode: string, destinationCode: string): RouteGeometryCorridor {
  const match = MOCK_ROUTE_CORRIDORS.find(
    (c) => c.originCode === originCode && c.destinationCode === destinationCode,
  );
  if (match) return match;
  const origin = FACILITY_BY_CODE.get(originCode);
  const destination = FACILITY_BY_CODE.get(destinationCode);
  return {
    id: `route-${originCode.toLowerCase()}-${destinationCode.toLowerCase()}`,
    originFacilityId: origin?.id ?? originCode,
    destinationFacilityId: destination?.id ?? destinationCode,
    originCode,
    destinationCode,
    straightLineDistanceKm:
      origin &&
      destination &&
      areValidCoordinates(origin.latitude, origin.longitude) &&
      areValidCoordinates(destination.latitude, destination.longitude) &&
      typeof origin.longitude === "number" &&
      typeof destination.longitude === "number"
        ? computeHaversineKm(
            origin.latitude,
            origin.longitude,
            destination.latitude,
            destination.longitude,
          )
        : null,
    roadDistanceKm: null,
    travelDurationMinutes: null,
    source: "UNAVAILABLE",
    retrievedAt: null,
    notes: "No deterministic corridor fixture or live routing response available.",
    waypoints: origin && destination ? buildCorridorWaypoints(origin, destination) : [],
  };
}

function makeCandidate(params: {
  donorCode: keyof typeof SEEDED_LOGISTICS_FACILITY_IDS;
  recipientCode: keyof typeof SEEDED_LOGISTICS_FACILITY_IDS;
  feasible: boolean;
  rejectionCodes: string[];
  transferableQuantity: number;
  batchAllocations: Array<{ batchId: string; batchNumber: string; quantity: number; expiryDate: string }>;
  preparationMinutes: number;
  handlingMinutes: number;
  receivingMinutes: number;
  expectedArrivalAt: string | null;
  deliveryDeadlineAt: string | null;
  deadlineMarginMinutes: number | null;
  feasibility: "ON_TIME" | "LATE" | "UNKNOWN";
  fixedVehicleMinor: number;
  distanceCostMinor: number;
  handlingCostMinor: number;
  specialHandlingMinor: number;
  coldChainCostMinor: number;
  totalCostMinor: number | null;
  costPerUnitMinor: number | null;
  costSource?: "CONFIGURED_SIMULATION" | "QUOTE" | "INCOMPLETE";
  rankScore: number | null;
  rankFactors: Record<string, number | string>;
  donorPostTransferUsable: number;
  donorSafetyStock: number;
  donorDaysOfSupplyAfter: number | null;
  coldChainCompatible: boolean;
  capacityCapped?: boolean;
  transportProfileKey: string;
  transportProfileName: string;
  maxUnitsPerTrip: number;
  reasonSummary: string;
}): EnrichedDonorCandidate {
  const donorFacility = getFac(params.donorCode);
  const corridor = findCorridor(params.donorCode, params.recipientCode);
  const travelMinutes = corridor.travelDurationMinutes ?? 0;
  const totalEtaMinutes =
    corridor.travelDurationMinutes !== null
      ? params.preparationMinutes +
        params.handlingMinutes +
        corridor.travelDurationMinutes +
        params.receivingMinutes
      : null;

  const batchNumbers: Record<string, string> = {};
  for (const alloc of params.batchAllocations) {
    batchNumbers[alloc.batchId] = alloc.batchNumber;
  }

  return {
    candidate: {
      donorFacility,
      feasible: params.feasible,
      rejectionCodes: params.rejectionCodes,
      transferableQuantity: params.transferableQuantity,
      batchAllocations: params.batchAllocations.map(({ batchId, quantity, expiryDate }) => ({
        batchId,
        quantity,
        expiryDate,
      })),
      route: {
        originFacilityId: corridor.originFacilityId,
        destinationFacilityId: corridor.destinationFacilityId,
        straightLineDistanceKm: corridor.straightLineDistanceKm,
        roadDistanceKm: corridor.roadDistanceKm,
        travelDurationMinutes: corridor.travelDurationMinutes,
        source: corridor.source,
        retrievedAt: corridor.retrievedAt,
      },
      transport: {
        preparationMinutes: params.preparationMinutes,
        handlingMinutes: params.handlingMinutes,
        travelMinutes,
        receivingMinutes: params.receivingMinutes,
        totalEtaMinutes,
        expectedArrivalAt: params.expectedArrivalAt,
        deliveryDeadlineAt: params.deliveryDeadlineAt,
        deadlineMarginMinutes: params.deadlineMarginMinutes,
        feasibility: params.feasibility,
      },
      cost: {
        currency: "INR",
        fixedVehicleMinor: params.fixedVehicleMinor,
        distanceCostMinor: params.distanceCostMinor,
        handlingCostMinor: params.handlingCostMinor,
        specialHandlingMinor: params.specialHandlingMinor,
        coldChainCostMinor: params.coldChainCostMinor,
        totalCostMinor: params.totalCostMinor,
        costPerUnitMinor: params.costPerUnitMinor,
        source: params.costSource ?? "CONFIGURED_SIMULATION",
      },
      rankScore: params.rankScore,
      rankFactors: params.rankFactors,
    },
    donorCode: params.donorCode,
    donorName: donorFacility.name,
    donorRegion: FACILITY_REGIONS[params.donorCode] ?? "Synthetic Metro",
    donorPostTransferUsable: params.donorPostTransferUsable,
    donorSafetyStock: params.donorSafetyStock,
    donorDaysOfSupplyAfter: params.donorDaysOfSupplyAfter,
    coldChainCompatible: params.coldChainCompatible,
    capacityCapped: Boolean(params.capacityCapped),
    maxUnitsPerTrip: params.maxUnitsPerTrip,
    transportProfileKey: params.transportProfileKey,
    transportProfileName: params.transportProfileName,
    waypoints: corridor.waypoints,
    batchNumbers,
    reasonSummary: params.reasonSummary,
    provenance: "SIMULATED",
  };
}

export const MOCK_SHORTAGE_RECOMMENDATIONS: ShortageRecommendationCase[] = [
  {
    recommendation: {
      id: "rec-flagship-demo-a-x",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["DEMO-X"],
      requiredQuantity: 25,
      predictedStockoutAt: "2026-12-10T00:00:00.000Z",
      priority: "HIGH",
      reasonCodes: [
        "FLAGSHIP_STOCKOUT_PROJECTION",
        "BELOW_7_DAY_COVERAGE",
        "DONOR_SAFETY_STOCK_PROTECTED",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-FLAGSHIP-DEMO",
    recipientCode: "DEMO-A",
    recipientName: "Synthetic Central Community Hospital",
    recipientRegion: "Metro Central",
    medicine: MOCK_MEDICINES_MAP["DEMO-X"],
    usableAvailableQuantity: 20,
    safetyStockQuantity: 10,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 0,
    averageDailyUsage: 5.0,
    daysOfSupply: 4.0,
    deliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
    deliverySafetyBufferMinutes: 60,
    minRemainingShelfLifeDays: 7,
    summaryNote:
      "Flagship 3-facility demo: DEMO-A holds 20 usable units (4.0 days cover at 5.0/day). DEMO-B and DEMO-C provide feasible metro corridors.",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-B",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 25,
        batchAllocations: [
          {
            batchId: "batch-demo-1-0",
            batchNumber: "DEMO-1-0",
            quantity: 25,
            expiryDate: "2026-12-16",
          },
        ],
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
        expectedArrivalAt: "2026-12-06T01:14:00.000Z",
        deliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
        deadlineMarginMinutes: 5626,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 8100,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 28100,
        costPerUnitMinor: 1124,
        rankScore: 0.92,
        rankFactors: {
          deadlineMargin: 0.98,
          eta: 0.94,
          costPerUnit: 0.89,
          donorResidualBuffer: 0.86,
        },
        donorPostTransferUsable: 55,
        donorSafetyStock: 30,
        donorDaysOfSupplyAfter: 55.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Rank #1: Full 25-unit deficit covered FEFO via DEMO-1-0 (10d shelf life at arrival), lowest cost and fastest corridor.",
      }),
      makeCandidate({
        donorCode: "DEMO-C",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 13,
        batchAllocations: [
          {
            batchId: "batch-demo-2-0",
            batchNumber: "DEMO-2-0",
            quantity: 13,
            expiryDate: "2027-01-25",
          },
        ],
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
        expectedArrivalAt: "2026-12-06T01:18:00.000Z",
        deliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
        deadlineMarginMinutes: 5622,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 10080,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 30080,
        costPerUnitMinor: 2314,
        rankScore: 0.78,
        rankFactors: {
          deadlineMargin: 0.97,
          eta: 0.9,
          costPerUnit: 0.64,
          donorResidualBuffer: 0.62,
        },
        donorPostTransferUsable: 32,
        donorSafetyStock: 25,
        donorDaysOfSupplyAfter: 32.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Rank #2 alternative: Covers 13 units safely above DEMO-C 25-unit safety stock + 7d reserve (45 -> 32 usable).",
      }),
      makeCandidate({
        donorCode: "DEMO-D",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 25,
        batchAllocations: [
          {
            batchId: "batch-d-x-01",
            batchNumber: "B-D-X-01",
            quantity: 25,
            expiryDate: "2027-05-15",
          },
        ],
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
        expectedArrivalAt: "2026-12-06T01:35:00.000Z",
        deliveryDeadlineAt: "2026-12-09T23:00:00.000Z",
        deadlineMarginMinutes: 5605,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 27360,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 47360,
        costPerUnitMinor: 1894,
        rankScore: 0.71,
        rankFactors: {
          deadlineMargin: 0.96,
          eta: 0.81,
          costPerUnit: 0.68,
          donorResidualBuffer: 0.94,
        },
        donorPostTransferUsable: 155,
        donorSafetyStock: 40,
        donorDaysOfSupplyAfter: 77.5,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Regional Depot backup corridor: 15.2 km simulated road haul with abundant residual stock.",
      }),
    ],
  },
  {
    recommendation: {
      id: "rec-scn05-demo-a-epinephrine",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-05"],
      requiredQuantity: 64,
      predictedStockoutAt: "2026-12-07T00:00:00.000Z",
      priority: "CRITICAL_IMMINENT",
      reasonCodes: [
        "CRITICAL_MEDICINE_IMMINENT_STOCKOUT",
        "DEADLINE_GATE_ACTIVE",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-05-DEADLINE-FAILURE",
    recipientCode: "DEMO-A",
    recipientName: "Synthetic Central Community Hospital",
    recipientRegion: "Metro Central",
    medicine: MOCK_MEDICINES_MAP["SYN-MED-05"],
    usableAvailableQuantity: 8,
    safetyStockQuantity: 16,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 0,
    averageDailyUsage: 8.0,
    daysOfSupply: 1.0,
    deliveryDeadlineAt: "2026-12-06T21:00:00.000Z",
    deliverySafetyBufferMinutes: 180,
    minRemainingShelfLifeDays: 14,
    summaryNote:
      "Hard deadline failure contrast: DEMO-A stocks out in 24h (deadline 21:00 UTC). Nearby DEMO-B arrives ON_TIME (+1161m); distant DEMO-I fails DEADLINE_MISSED (-90m).",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-B",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 64,
        batchAllocations: [
          {
            batchId: "batch-b-m05-01",
            batchNumber: "B-B-M05-01",
            quantity: 64,
            expiryDate: "2027-04-20",
          },
        ],
        preparationMinutes: 45,
        handlingMinutes: 20,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:39:00.000Z",
        deliveryDeadlineAt: "2026-12-06T21:00:00.000Z",
        deadlineMarginMinutes: 1161,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 8100,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 28100,
        costPerUnitMinor: 439,
        rankScore: 0.95,
        rankFactors: {
          deadlineMargin: 0.97,
          eta: 0.96,
          costPerUnit: 0.95,
        },
        donorPostTransferUsable: 37,
        donorSafetyStock: 20,
        donorDaysOfSupplyAfter: 18.5,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Feasible ON_TIME corridor: 4.5 km road haul, 99 min total ETA beats 21:00 UTC hard deadline by +1,161 min.",
      }),
      makeCandidate({
        donorCode: "DEMO-I",
        recipientCode: "DEMO-A",
        feasible: false,
        rejectionCodes: ["DEADLINE_MISSED"],
        transferableQuantity: 0,
        batchAllocations: [],
        preparationMinutes: 120,
        handlingMinutes: 45,
        receivingMinutes: 45,
        expectedArrivalAt: "2026-12-06T22:30:00.000Z",
        deliveryDeadlineAt: "2026-12-06T21:00:00.000Z",
        deadlineMarginMinutes: -90,
        feasibility: "LATE",
        fixedVehicleMinor: 50000,
        distanceCostMinor: 1600000,
        handlingCostMinor: 12000,
        specialHandlingMinor: 8000,
        coldChainCostMinor: 0,
        totalCostMinor: 1670000,
        costPerUnitMinor: null,
        rankScore: null,
        rankFactors: {
          rejection: "DEADLINE_MISSED",
        },
        donorPostTransferUsable: 230,
        donorSafetyStock: 30,
        donorDaysOfSupplyAfter: 230.0,
        coldChainCompatible: true,
        transportProfileKey: "regional-truck",
        transportProfileName: "Synthetic Regional Heavy Ambient Truck",
        maxUnitsPerTrip: 2000,
        reasonSummary:
          "Rejected (DEADLINE_MISSED): Despite 200-unit surplus, 640.0 km inter-district road transit takes 19h (ETA 22:30 UTC, -90 min late).",
      }),
    ],
  },
  {
    recommendation: {
      id: "rec-scn04-demo-a-insulin",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-04"],
      requiredQuantity: 40,
      predictedStockoutAt: "2026-12-08T00:00:00.000Z",
      priority: "CRITICAL_IMMINENT",
      reasonCodes: [
        "COLD_CHAIN_2_8C_REQUIRED",
        "SAFETY_STOCK_CONSTRAINED_DONORS",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-04-SAFETY-STOCK-CONSTRAINED",
    recipientCode: "DEMO-A",
    recipientName: "Synthetic Central Community Hospital",
    recipientRegion: "Metro Central",
    medicine: MOCK_MEDICINES_MAP["SYN-MED-04"],
    usableAvailableQuantity: 10,
    safetyStockQuantity: 15,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 0,
    averageDailyUsage: 5.0,
    daysOfSupply: 2.0,
    deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
    deliverySafetyBufferMinutes: 120,
    minRemainingShelfLifeDays: 14,
    summaryNote:
      "Cold-chain 2–8°C corridor evaluation: DEMO-D fulfills 40 pens safely inside 240-min cold-chain limit; DEMO-C and DEMO-H blocked by donor safety-stock floor.",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-D",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 40,
        batchAllocations: [
          {
            batchId: "batch-d-m04-01",
            batchNumber: "B-D-M04-01",
            quantity: 40,
            expiryDate: "2027-03-10",
          },
        ],
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:55:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
        deadlineMarginMinutes: 2675,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 35000,
        distanceCostMinor: 45600,
        handlingCostMinor: 8000,
        specialHandlingMinor: 2500,
        coldChainCostMinor: 20000,
        totalCostMinor: 111100,
        costPerUnitMinor: 2778,
        rankScore: 0.91,
        rankFactors: {
          coldChainCheck: "PASS (115m <= 240m limit)",
          deadlineMargin: 0.94,
          costPerUnit: 0.85,
        },
        donorPostTransferUsable: 100,
        donorSafetyStock: 30,
        donorDaysOfSupplyAfter: 33.3,
        coldChainCompatible: true,
        transportProfileKey: "cold-chain-van",
        transportProfileName: "Synthetic Cold-Chain Refrigerated Van",
        maxUnitsPerTrip: 200,
        reasonSummary:
          "Feasible cold-chain corridor: 115 min total ETA well within 240 min max cold-chain transit limit; includes ₹200 cold-chain surcharge.",
      }),
      makeCandidate({
        donorCode: "DEMO-C",
        recipientCode: "DEMO-A",
        feasible: false,
        rejectionCodes: ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"],
        transferableQuantity: 0,
        batchAllocations: [],
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:38:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
        deadlineMarginMinutes: 2692,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 35000,
        distanceCostMinor: 16800,
        handlingCostMinor: 8000,
        specialHandlingMinor: 2500,
        coldChainCostMinor: 20000,
        totalCostMinor: 82300,
        costPerUnitMinor: null,
        rankScore: null,
        rankFactors: {
          rejection: "INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK",
        },
        donorPostTransferUsable: 45,
        donorSafetyStock: 35,
        donorDaysOfSupplyAfter: 22.5,
        coldChainCompatible: true,
        transportProfileKey: "cold-chain-van",
        transportProfileName: "Synthetic Cold-Chain Refrigerated Van",
        maxUnitsPerTrip: 200,
        reasonSummary:
          "Rejected: 60 physical - 15 quarantined = 45 usable; after 7d local demand (14), projected stock (31) breaches 35-unit safety stock.",
      }),
      makeCandidate({
        donorCode: "DEMO-H",
        recipientCode: "DEMO-A",
        feasible: false,
        rejectionCodes: ["INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK"],
        transferableQuantity: 0,
        batchAllocations: [],
        preparationMinutes: 40,
        handlingMinutes: 20,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:48:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
        deadlineMarginMinutes: 2682,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 35000,
        distanceCostMinor: 38400,
        handlingCostMinor: 8000,
        specialHandlingMinor: 2500,
        coldChainCostMinor: 20000,
        totalCostMinor: 103900,
        costPerUnitMinor: null,
        rankScore: null,
        rankFactors: {
          rejection: "INSUFFICIENT_SURPLUS_ABOVE_SAFETY_STOCK",
        },
        donorPostTransferUsable: 40,
        donorSafetyStock: 40,
        donorDaysOfSupplyAfter: 40.0,
        coldChainCompatible: true,
        transportProfileKey: "cold-chain-van",
        transportProfileName: "Synthetic Cold-Chain Refrigerated Van",
        maxUnitsPerTrip: 200,
        reasonSummary:
          "Rejected boundary case: 40 usable == 40 safety stock -> zero transferable surplus.",
      }),
    ],
  },
  {
    recommendation: {
      id: "rec-scn01-demo-a-ceftriaxone",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-02"],
      requiredQuantity: 68,
      predictedStockoutAt: "2026-12-08T00:00:00.000Z",
      priority: "CRITICAL_IMMINENT",
      reasonCodes: [
        "IMMINENT_STOCKOUT_48H",
        "DRAFT_PO_EXCLUDED_FROM_INBOUND",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-01-IMMINENT-STOCKOUT",
    recipientCode: "DEMO-A",
    recipientName: "Synthetic Central Community Hospital",
    recipientRegion: "Metro Central",
    medicine: MOCK_MEDICINES_MAP["SYN-MED-02"],
    usableAvailableQuantity: 12,
    safetyStockQuantity: 24,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 0,
    averageDailyUsage: 8.0,
    daysOfSupply: 1.5,
    deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
    deliverySafetyBufferMinutes: 120,
    minRemainingShelfLifeDays: 14,
    summaryNote:
      "Imminent stockout (1.5d cover; draft PO-DRAFT-01 excluded). DEMO-D fulfills all 68 vials while keeping 112 usable >= 40 safety + 28 buffer.",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-D",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 68,
        batchAllocations: [
          {
            batchId: "batch-d-m02-01",
            batchNumber: "B-D-M02-01",
            quantity: 68,
            expiryDate: "2027-02-04",
          },
        ],
        preparationMinutes: 35,
        handlingMinutes: 15,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:45:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
        deadlineMarginMinutes: 2655,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 27360,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 47360,
        costPerUnitMinor: 696,
        rankScore: 0.94,
        rankFactors: {
          coverageFulfilled: "100% (68/68)",
          deadlineMargin: 0.96,
          costPerUnit: 0.91,
        },
        donorPostTransferUsable: 112,
        donorSafetyStock: 40,
        donorDaysOfSupplyAfter: 28.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Rank #1: Transfers 68 vials from B-D-M02-01 (10 units already reserved on TRF-RESERVED-01 protected).",
      }),
      makeCandidate({
        donorCode: "DEMO-J",
        recipientCode: "DEMO-A",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 22,
        batchAllocations: [
          {
            batchId: "batch-j-m02-01",
            batchNumber: "B-J-M02-01",
            quantity: 22,
            expiryDate: "2027-03-19",
          },
        ],
        preparationMinutes: 35,
        handlingMinutes: 15,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:34:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:00:00.000Z",
        deadlineMarginMinutes: 2666,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 16920,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 36920,
        costPerUnitMinor: 1678,
        rankScore: 0.72,
        rankFactors: {
          coverageFulfilled: "32% (22/68)",
          deadlineMargin: 0.96,
          costPerUnit: 0.58,
        },
        donorPostTransferUsable: 25,
        donorSafetyStock: 18,
        donorDaysOfSupplyAfter: 25.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Secondary partial donor: Shorter 9.4 km route but limited to 22 vials above safety floor.",
      }),
    ],
  },
  {
    recommendation: {
      id: "rec-scn06-demo-f-norepinephrine",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-07"],
      requiredQuantity: 110,
      predictedStockoutAt: "2026-12-08T00:00:00.000Z",
      priority: "CRITICAL_IMMINENT",
      reasonCodes: [
        "DEMAND_SURGE_4_0X",
        "SUBMITTED_PO_EXCLUDED",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-06-EMERGENCY-DEMAND-INCREASE",
    recipientCode: "DEMO-F",
    recipientName: "Synthetic Central Polyclinic",
    recipientRegion: "Metro Central",
    medicine: MOCK_MEDICINES_MAP["SYN-MED-07"],
    usableAvailableQuantity: 32,
    safetyStockQuantity: 30,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 0,
    averageDailyUsage: 16.0,
    daysOfSupply: 2.0,
    deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
    deliverySafetyBufferMinutes: 90,
    minRemainingShelfLifeDays: 14,
    summaryNote:
      "4.0x emergency demand surge (4/day -> 16/day) at DEMO-F drops cover to 2.0 days. DEMO-D covers 89 vials; DEMO-B can split-fill remaining 21 vials.",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-D",
        recipientCode: "DEMO-F",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 89,
        batchAllocations: [
          {
            batchId: "batch-d-m07-01",
            batchNumber: "B-D-M07-01",
            quantity: 89,
            expiryDate: "2027-04-01",
          },
        ],
        preparationMinutes: 35,
        handlingMinutes: 15,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:42:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
        deadlineMarginMinutes: 2688,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 24120,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 44120,
        costPerUnitMinor: 496,
        rankScore: 0.93,
        rankFactors: {
          coverageFulfilled: "81% (89/110)",
          deadlineMargin: 0.95,
          costPerUnit: 0.94,
        },
        donorPostTransferUsable: 49,
        donorSafetyStock: 28,
        donorDaysOfSupplyAfter: 16.3,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Primary surge rescue corridor: 13.4 km route delivers 89 vials at ₹4.96/vial; sequential split with DEMO-B covers full 110-vial gap.",
      }),
      makeCandidate({
        donorCode: "DEMO-B",
        recipientCode: "DEMO-F",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 21,
        batchAllocations: [
          {
            batchId: "batch-b-m07-01",
            batchNumber: "B-B-M07-01",
            quantity: 21,
            expiryDate: "2027-03-08",
          },
        ],
        preparationMinutes: 35,
        handlingMinutes: 15,
        receivingMinutes: 20,
        expectedArrivalAt: "2026-12-06T01:27:00.000Z",
        deliveryDeadlineAt: "2026-12-07T22:30:00.000Z",
        deadlineMarginMinutes: 2703,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 10440,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 30440,
        costPerUnitMinor: 1450,
        rankScore: 0.81,
        rankFactors: {
          coverageFulfilled: "19% (21/110)",
          deadlineMargin: 0.97,
          costPerUnit: 0.65,
        },
        donorPostTransferUsable: 27,
        donorSafetyStock: 20,
        donorDaysOfSupplyAfter: 27.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Fastest supplementary corridor (5.8 km, 87 min ETA) to top up remaining 21 vials after DEMO-D.",
      }),
    ],
  },
  {
    recommendation: {
      id: "rec-scn03-demo-f-azithromycin",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-F"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-03"],
      requiredQuantity: 35,
      predictedStockoutAt: "2026-12-09T00:00:00.000Z",
      priority: "HIGH",
      reasonCodes: [
        "EXPIRY_RESCUE_MATCH",
        "MIN_SHELF_LIFE_10_DAYS",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-03-APPROACHING-EXPIRY",
    recipientCode: "DEMO-F",
    recipientName: "Synthetic Central Polyclinic",
    recipientRegion: "Metro Central",
    medicine: MOCK_MEDICINES_MAP["SYN-MED-03"],
    usableAvailableQuantity: 15,
    safetyStockQuantity: 15,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 0,
    averageDailyUsage: 5.0,
    daysOfSupply: 3.0,
    deliveryDeadlineAt: "2026-12-08T22:30:00.000Z",
    deliverySafetyBufferMinutes: 90,
    minRemainingShelfLifeDays: 10,
    summaryNote:
      "FEFO near-expiry rescue: DEMO-E lot B-E-M03-01 (+12d >= 10d min) prevents expiry waste; DEMO-G lot B-G-M03-01 (+8d < 10d) is rejected.",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-E",
        recipientCode: "DEMO-F",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 35,
        batchAllocations: [
          {
            batchId: "batch-e-m03-01",
            batchNumber: "B-E-M03-01",
            quantity: 35,
            expiryDate: "2026-12-18",
          },
        ],
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
        expectedArrivalAt: "2026-12-06T01:25:00.000Z",
        deliveryDeadlineAt: "2026-12-08T22:30:00.000Z",
        deadlineMarginMinutes: 4145,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 16380,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 36380,
        costPerUnitMinor: 1039,
        rankScore: 0.96,
        rankFactors: {
          expiryWasteSaved: 35,
          deadlineMargin: 0.96,
          shelfLifeRemainingDays: 12,
        },
        donorPostTransferUsable: 165,
        donorSafetyStock: 20,
        donorDaysOfSupplyAfter: 82.5,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "FEFO expiry-waste rescue: Allocates 35 tablets from B-E-M03-01 (+12d remaining satisfies 10d policy; 66 units projected unused at DEMO-E).",
      }),
      makeCandidate({
        donorCode: "DEMO-G",
        recipientCode: "DEMO-F",
        feasible: false,
        rejectionCodes: ["INSUFFICIENT_SHELF_LIFE"],
        transferableQuantity: 0,
        batchAllocations: [],
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
        expectedArrivalAt: "2026-12-06T01:52:00.000Z",
        deliveryDeadlineAt: "2026-12-08T22:30:00.000Z",
        deadlineMarginMinutes: 4118,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 42120,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 62120,
        costPerUnitMinor: null,
        rankScore: null,
        rankFactors: {
          rejection: "INSUFFICIENT_SHELF_LIFE",
        },
        donorPostTransferUsable: 50,
        donorSafetyStock: 20,
        donorDaysOfSupplyAfter: 50.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Rejected (INSUFFICIENT_SHELF_LIFE): Only eligible lot B-G-M03-01 expires in +8d, below DEMO-F 10d minimum shelf-life policy.",
      }),
    ],
  },
  {
    recommendation: {
      id: "rec-demo-g-salbutamol",
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-G"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-10"],
      requiredQuantity: 18,
      predictedStockoutAt: "2026-12-13T00:00:00.000Z",
      priority: "HIGH",
      reasonCodes: [
        "LIMITED_CONSUMPTION_HISTORY",
        "OPEN_PROPOSED_NOT_CONFIRMED",
      ],
      candidates: [],
      createdAt: LOGISTICS_SCENARIO_AS_OF,
    },
    scenarioCode: "SCN-SPARSE-HISTORY-G",
    recipientCode: "DEMO-G",
    recipientName: "Synthetic Outer Ring Health Centre",
    recipientRegion: "Outer Ring",
    medicine: MOCK_MEDICINES_MAP["SYN-MED-10"],
    usableAvailableQuantity: 12,
    safetyStockQuantity: 12,
    confirmedInboundQuantity: 0,
    openProposedQuantity: 25,
    averageDailyUsage: 2.0,
    daysOfSupply: 6.0,
    deliveryDeadlineAt: "2026-12-12T22:30:00.000Z",
    deliverySafetyBufferMinutes: 90,
    minRemainingShelfLifeDays: 14,
    summaryNote:
      "Sparse consumption fixture (LIMITED data quality). Proposed transfer TRF-PROPOSED-01 (25 canisters) is informational only until approved.",
    provenance: "SIMULATED",
    candidates: [
      makeCandidate({
        donorCode: "DEMO-B",
        recipientCode: "DEMO-G",
        feasible: true,
        rejectionCodes: [],
        transferableQuantity: 18,
        batchAllocations: [
          {
            batchId: "batch-b-m10-01",
            batchNumber: "B-B-M10-01",
            quantity: 18,
            expiryDate: "2027-03-26",
          },
        ],
        preparationMinutes: 30,
        handlingMinutes: 15,
        receivingMinutes: 15,
        expectedArrivalAt: "2026-12-06T01:48:00.000Z",
        deliveryDeadlineAt: "2026-12-12T22:30:00.000Z",
        deadlineMarginMinutes: 9882,
        feasibility: "ON_TIME",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 37800,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 57800,
        costPerUnitMinor: 3211,
        rankScore: 0.88,
        rankFactors: {
          deadlineMargin: 0.99,
          eta: 0.85,
        },
        donorPostTransferUsable: 44,
        donorSafetyStock: 18,
        donorDaysOfSupplyAfter: 22.0,
        coldChainCompatible: true,
        transportProfileKey: "ambient-van",
        transportProfileName: "Synthetic Ambient Light Van",
        maxUnitsPerTrip: 500,
        reasonSummary:
          "Feasible outer-ring corridor (21.0 km, 108 min ETA) covering 18 canisters from B-B-M10-01.",
      }),
    ],
  },
];

export const MOCK_ACTIVE_TRANSFERS: ActiveTransferCorridor[] = [
  {
    transfer: {
      id: "trf-in-transit-01",
      code: "TRF-IN-TRANSIT-01",
      donorFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"],
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-H"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-09"],
      status: "IN_TRANSIT",
      proposedQuantity: 50,
      approvedQuantity: 50,
      dispatchedQuantity: 50,
      receivedQuantity: 0,
      requiredBy: "2026-12-08T00:00:00.000Z",
      estimatedArrivalAt: "2026-12-06T01:35:00.000Z",
    },
    donorCode: "DEMO-D",
    donorName: "Synthetic West Regional Depot",
    recipientCode: "DEMO-H",
    recipientName: "Synthetic North-West Specialty Clinic",
    medicineCode: "SYN-MED-09",
    medicineName: "Amoxicillin-Clavulanate 625mg Tablet",
    unitOfMeasure: "TABLET",
    priority: "MODERATE",
    roadDistanceKm: 14.5,
    straightLineDistanceKm: 9.936,
    etaMinutes: 95,
    routeSource: "SIMULATED",
    waypoints: findCorridor("DEMO-D", "DEMO-H").waypoints,
    provenance: "SIMULATED",
  },
  {
    transfer: {
      id: "trf-partial-01",
      code: "TRF-PARTIAL-01",
      donorFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-E"],
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-J"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-06"],
      status: "PARTIALLY_RECEIVED",
      proposedQuantity: 40,
      approvedQuantity: 40,
      dispatchedQuantity: 40,
      receivedQuantity: 25,
      requiredBy: "2026-12-07T00:00:00.000Z",
      estimatedArrivalAt: "2026-12-06T01:22:00.000Z",
    },
    donorCode: "DEMO-E",
    donorName: "Synthetic South Care Hospital",
    recipientCode: "DEMO-J",
    recipientName: "Synthetic Lakeside Primary Unit",
    medicineCode: "SYN-MED-06",
    medicineName: "Oral Rehydration Salts 20.5g Sachet",
    unitOfMeasure: "SACHET",
    priority: "HIGH",
    roadDistanceKm: 8.7,
    straightLineDistanceKm: 6.355,
    etaMinutes: 82,
    routeSource: "SIMULATED",
    waypoints: findCorridor("DEMO-E", "DEMO-J").waypoints,
    provenance: "SIMULATED",
  },
  {
    transfer: {
      id: "trf-reserved-01",
      code: "TRF-RESERVED-01",
      donorFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"],
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-02"],
      status: "RESERVED",
      proposedQuantity: 10,
      approvedQuantity: 10,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: "2026-12-07T18:00:00.000Z",
      estimatedArrivalAt: "2026-12-06T01:45:00.000Z",
    },
    donorCode: "DEMO-D",
    donorName: "Synthetic West Regional Depot",
    recipientCode: "DEMO-A",
    recipientName: "Synthetic Central Community Hospital",
    medicineCode: "SYN-MED-02",
    medicineName: "Ceftriaxone Sodium 1g Vial",
    unitOfMeasure: "VIAL",
    priority: "HIGH",
    roadDistanceKm: 15.2,
    straightLineDistanceKm: 11.178,
    etaMinutes: 105,
    routeSource: "SIMULATED",
    waypoints: findCorridor("DEMO-D", "DEMO-A").waypoints,
    provenance: "SIMULATED",
  },
  {
    transfer: {
      id: "trf-proposed-01",
      code: "TRF-PROPOSED-01",
      donorFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
      recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-G"],
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-10"],
      status: "PROPOSED",
      proposedQuantity: 25,
      approvedQuantity: null,
      dispatchedQuantity: null,
      receivedQuantity: 0,
      requiredBy: "2026-12-09T00:00:00.000Z",
      estimatedArrivalAt: "2026-12-06T01:48:00.000Z",
    },
    donorCode: "DEMO-B",
    donorName: "Synthetic North District Hospital",
    recipientCode: "DEMO-G",
    recipientName: "Synthetic Outer Ring Health Centre",
    medicineCode: "SYN-MED-10",
    medicineName: "Salbutamol 100mcg Inhaler",
    unitOfMeasure: "CANISTER",
    priority: "MODERATE",
    roadDistanceKm: 21.0,
    straightLineDistanceKm: 15.389,
    etaMinutes: 108,
    routeSource: "SIMULATED",
    waypoints: findCorridor("DEMO-B", "DEMO-G").waypoints,
    provenance: "SIMULATED",
  },
];

const FACILITY_SURPLUS_HIGHLIGHTS: Record<
  string,
  MapFacilityNode["surplusHighlights"]
> = {
  "DEMO-B": [
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["DEMO-X"],
      canonicalCode: "DEMO-X",
      displayName: "Medicine X 10mg Tablet",
      availableSurplus: 43,
      unitOfMeasure: "TABLET",
    },
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-05"],
      canonicalCode: "SYN-MED-05",
      displayName: "Epinephrine 1mg/mL Ampoule",
      availableSurplus: 71,
      unitOfMeasure: "AMPOULE",
    },
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-10"],
      canonicalCode: "SYN-MED-10",
      displayName: "Salbutamol 100mcg Inhaler",
      availableSurplus: 18,
      unitOfMeasure: "CANISTER",
    },
  ],
  "DEMO-C": [
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["DEMO-X"],
      canonicalCode: "DEMO-X",
      displayName: "Medicine X 10mg Tablet",
      availableSurplus: 13,
      unitOfMeasure: "TABLET",
    },
  ],
  "DEMO-D": [
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-02"],
      canonicalCode: "SYN-MED-02",
      displayName: "Ceftriaxone Sodium 1g Vial",
      availableSurplus: 112,
      unitOfMeasure: "VIAL",
    },
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-04"],
      canonicalCode: "SYN-MED-04",
      displayName: "Insulin Glargine 100 IU/mL Pen",
      availableSurplus: 89,
      unitOfMeasure: "PEN",
    },
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-07"],
      canonicalCode: "SYN-MED-07",
      displayName: "Norepinephrine 4mg/4mL Vial",
      availableSurplus: 89,
      unitOfMeasure: "VIAL",
    },
  ],
  "DEMO-E": [
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-03"],
      canonicalCode: "SYN-MED-03",
      displayName: "Azithromycin 500mg Tablet",
      availableSurplus: 166,
      unitOfMeasure: "TABLET",
    },
  ],
  "DEMO-I": [
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-05"],
      canonicalCode: "SYN-MED-05",
      displayName: "Epinephrine 1mg/mL Ampoule",
      availableSurplus: 200,
      unitOfMeasure: "AMPOULE",
    },
  ],
  "DEMO-J": [
    {
      medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-02"],
      canonicalCode: "SYN-MED-02",
      displayName: "Ceftriaxone Sodium 1g Vial",
      availableSurplus: 22,
      unitOfMeasure: "VIAL",
    },
  ],
};

const SEVERITY_ORDER: Record<MapFacilityNode["worstSeverity"], number> = {
  CRITICAL_IMMINENT: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
  NONE: 4,
};

export function buildMapFacilityNodes(
  baseFacilities: FacilityDTO[],
  scope: LogisticsMapActorScope,
  shortages: ShortageRecommendationCase[] = MOCK_SHORTAGE_RECOMMENDATIONS,
  activeTransfers: ActiveTransferCorridor[] = MOCK_ACTIVE_TRANSFERS,
): MapFacilityNode[] {
  const allowedIds = scope.isAdmin ? null : new Set(scope.facilityIds);

  return baseFacilities.map((facility) => {
    const facShortages = shortages.filter(
      (s) =>
        s.recommendation.recipientFacilityId === facility.id ||
        s.recipientCode === facility.code,
    );
    const worstSeverity = facShortages.reduce<MapFacilityNode["worstSeverity"]>(
      (best, item) =>
        SEVERITY_ORDER[item.recommendation.priority] < SEVERITY_ORDER[best]
          ? item.recommendation.priority
          : best,
      "NONE",
    );

    const surplusHighlights = FACILITY_SURPLUS_HIGHLIGHTS[facility.code] ?? [];
    const surplusTotalUnits = surplusHighlights.reduce(
      (sum, item) => sum + item.availableSurplus,
      0,
    );

    const pendingInboundCount = activeTransfers.filter(
      (t) =>
        (t.transfer.recipientFacilityId === facility.id ||
          t.recipientCode === facility.code) &&
        ["PROPOSED", "PENDING_APPROVAL", "RESERVED", "DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(
          t.transfer.status,
        ),
    ).length;

    const pendingOutboundCount = activeTransfers.filter(
      (t) =>
        (t.transfer.donorFacilityId === facility.id ||
          t.donorCode === facility.code) &&
        ["PROPOSED", "PENDING_APPROVAL", "RESERVED", "DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED"].includes(
          t.transfer.status,
        ),
    ).length;

    const hasColdChain = facility.storageCapabilities.some((cap) =>
      cap.toUpperCase().includes("COLD_CHAIN"),
    );

    return {
      facility,
      region: FACILITY_REGIONS[facility.code] ?? "Synthetic Metro",
      timezone: facility.timezone ?? "Asia/Kolkata",
      worstSeverity,
      shortageCount: facShortages.length,
      surplusMedicineCount: surplusHighlights.length,
      surplusTotalUnits,
      pendingInboundCount,
      pendingOutboundCount,
      hasColdChain,
      isInUserScope: allowedIds ? allowedIds.has(facility.id) : true,
      isMetroCluster: isMetroClusterCoordinate(
        facility.latitude,
        facility.longitude,
      ),
      coordinatesValid: areValidCoordinates(
        facility.latitude,
        facility.longitude,
      ),
      markerShape: resolveFacilityMarkerShape(facility.type),
      activeShortageIds: facShortages.map((s) => s.recommendation.id),
      surplusHighlights,
    };
  });
}

export function buildScopedLogisticsNetworkFallback(params: {
  scope: LogisticsMapActorScope;
  liveFacilities?: FacilityDTO[];
}): LogisticsNetworkPayload {
  const facilities =
    params.liveFacilities && params.liveFacilities.length > 0
      ? params.liveFacilities
      : FALLBACK_LOGISTICS_FACILITIES;

  // Align shortage recipient IDs and candidate donor IDs with any live facility UUIDs matched by code.
  const facilityByCode = new Map(facilities.map((f) => [f.code, f]));

  const alignedShortages = MOCK_SHORTAGE_RECOMMENDATIONS.map((item) => {
    const liveRecipient = facilityByCode.get(item.recipientCode);
    const alignedCandidates = item.candidates.map((cand) => {
      const liveDonor = facilityByCode.get(cand.donorCode);
      if (!liveDonor) return cand;
      return {
        ...cand,
        candidate: {
          ...cand.candidate,
          donorFacility: liveDonor,
          route: {
            ...cand.candidate.route,
            originFacilityId: liveDonor.id,
            destinationFacilityId:
              liveRecipient?.id ?? cand.candidate.route.destinationFacilityId,
          },
        },
        waypoints: buildCorridorWaypoints(
          liveDonor,
          liveRecipient ?? getFac(item.recipientCode as keyof typeof SEEDED_LOGISTICS_FACILITY_IDS),
        ),
      };
    });

    return {
      ...item,
      recommendation: {
        ...item.recommendation,
        recipientFacilityId:
          liveRecipient?.id ?? item.recommendation.recipientFacilityId,
        candidates: alignedCandidates.map((c) => c.candidate),
      },
      candidates: alignedCandidates,
    };
  });

  const alignedTransfers = MOCK_ACTIVE_TRANSFERS.map((t) => {
    const liveDonor = facilityByCode.get(t.donorCode);
    const liveRecipient = facilityByCode.get(t.recipientCode);
    return {
      ...t,
      transfer: {
        ...t.transfer,
        donorFacilityId: liveDonor?.id ?? t.transfer.donorFacilityId,
        recipientFacilityId:
          liveRecipient?.id ?? t.transfer.recipientFacilityId,
      },
      waypoints:
        liveDonor && liveRecipient
          ? buildCorridorWaypoints(liveDonor, liveRecipient)
          : t.waypoints,
    };
  });

  return {
    asOf: params.scope.scenarioAsOf || LOGISTICS_SCENARIO_AS_OF,
    currency: "INR",
    facilities: buildMapFacilityNodes(
      facilities,
      params.scope,
      alignedShortages,
      alignedTransfers,
    ),
    shortages: alignedShortages,
    corridors: MOCK_ROUTE_CORRIDORS,
    activeTransfers: alignedTransfers,
    transportProfiles: MOCK_TRANSPORT_PROFILES,
    routingHealth: "SIMULATED_FALLBACK",
    dataSource: "simulated_fallback",
    endpointStatusNote:
      "Logistics intelligence & redistribution APIs (Tasks 3A–3D) are running in parallel. Displaying deterministic synthetic corridor fixtures; road distances and ETAs are labelled SIMULATED.",
  };
}

/**
 * Evaluates a candidate donor under an alternative transport profile option
 * from `TRANSPORT_PROFILE_SPECS` so operators can compare route alternatives.
 * Clearly preserves hard cold-chain constraints and vehicle capacity caps.
 */
export function buildProfileVariantForCandidate(params: {
  shortage: ShortageRecommendationCase;
  donorCandidate: EnrichedDonorCandidate;
  profile: TransportProfileOption;
}): EnrichedDonorCandidate {
  const { shortage, donorCandidate, profile } = params;
  const requiresColdChain = shortage.medicine.storageRequirements.some((r) =>
    r.toUpperCase().includes("COLD_CHAIN"),
  );
  const route = donorCandidate.candidate.route;
  const baseTravelMin = route.travelDurationMinutes;
  const adjustedTravelMin =
    baseTravelMin !== null
      ? Math.max(1, Math.round(baseTravelMin * profile.speedMultiplier))
      : null;

  const prep = donorCandidate.candidate.transport.preparationMinutes;
  const handling = donorCandidate.candidate.transport.handlingMinutes;
  const recv = donorCandidate.candidate.transport.receivingMinutes;
  const totalEta =
    adjustedTravelMin !== null ? prep + handling + adjustedTravelMin + recv : null;

  const deadlineIso = donorCandidate.candidate.transport.deliveryDeadlineAt;
  const asOfMs = Date.parse(LOGISTICS_SCENARIO_AS_OF);
  const expectedArrivalAt =
    totalEta !== null
      ? new Date(asOfMs + totalEta * 60_000).toISOString()
      : null;

  let deadlineMarginMinutes = donorCandidate.candidate.transport.deadlineMarginMinutes;
  let feasibility = donorCandidate.candidate.transport.feasibility;
  if (expectedArrivalAt && deadlineIso) {
    deadlineMarginMinutes = Math.round(
      (Date.parse(deadlineIso) - Date.parse(expectedArrivalAt)) / 60_000,
    );
    feasibility = deadlineMarginMinutes >= 0 ? "ON_TIME" : "LATE";
  }

  const rejectionCodes = [...donorCandidate.candidate.rejectionCodes];
  if (requiresColdChain && !profile.supportsColdChain) {
    if (!rejectionCodes.includes("COLD_CHAIN_VEHICLE_UNSUPPORTED")) {
      rejectionCodes.push("COLD_CHAIN_VEHICLE_UNSUPPORTED");
    }
  }
  if (
    requiresColdChain &&
    profile.maxColdChainTransitMinutes !== null &&
    totalEta !== null &&
    totalEta > profile.maxColdChainTransitMinutes &&
    !rejectionCodes.includes("COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED")
  ) {
    rejectionCodes.push("COLD_CHAIN_TRANSIT_LIMIT_EXCEEDED");
  }
  if (feasibility === "LATE" && !rejectionCodes.includes("DEADLINE_MISSED")) {
    rejectionCodes.push("DEADLINE_MISSED");
  }

  const rawQty = donorCandidate.candidate.transferableQuantity;
  const capacityCapped = rawQty > profile.maxUnitsPerTrip;
  const transferableQty = Math.min(rawQty, profile.maxUnitsPerTrip);

  const roadKm = route.roadDistanceKm;
  const distanceCostMinor =
    roadKm !== null ? Math.round(roadKm * profile.ratePerKmMinor) : 0;
  const coldChainCostMinor = requiresColdChain ? profile.coldChainCostMinor : 0;
  const totalCostMinor =
    roadKm !== null
      ? profile.fixedVehicleMinor +
        distanceCostMinor +
        profile.handlingCostMinor +
        profile.specialHandlingMinor +
        coldChainCostMinor
      : null;

  const costPerUnitMinor =
    totalCostMinor !== null && transferableQty > 0
      ? Math.round(totalCostMinor / transferableQty)
      : null;

  const feasible =
    donorCandidate.candidate.feasible &&
    (!requiresColdChain || profile.supportsColdChain) &&
    feasibility !== "LATE" &&
    rejectionCodes.length === 0 &&
    transferableQty > 0;

  return {
    ...donorCandidate,
    coldChainCompatible: !requiresColdChain || profile.supportsColdChain,
    capacityCapped,
    maxUnitsPerTrip: profile.maxUnitsPerTrip,
    transportProfileKey: profile.key,
    transportProfileName: profile.name,
    candidate: {
      ...donorCandidate.candidate,
      feasible,
      rejectionCodes,
      transferableQuantity: feasible ? transferableQty : 0,
      route: {
        ...route,
        travelDurationMinutes: adjustedTravelMin,
      },
      transport: {
        preparationMinutes: prep,
        handlingMinutes: handling,
        travelMinutes: adjustedTravelMin ?? 0,
        receivingMinutes: recv,
        totalEtaMinutes: totalEta,
        expectedArrivalAt,
        deliveryDeadlineAt: deadlineIso,
        deadlineMarginMinutes,
        feasibility,
      },
      cost: {
        currency: profile.currency,
        fixedVehicleMinor: profile.fixedVehicleMinor,
        distanceCostMinor,
        handlingCostMinor: profile.handlingCostMinor,
        specialHandlingMinor: profile.specialHandlingMinor,
        coldChainCostMinor,
        totalCostMinor,
        costPerUnitMinor,
        source: roadKm !== null ? "CONFIGURED_SIMULATION" : "INCOMPLETE",
      },
    },
  };
}
