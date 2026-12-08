import type {
  Criticality,
  RoleCode,
  SeedFacility,
  SeedFacilityMembership,
  SeedMedicine,
  SeedRole,
  SeedRouteCache,
  SeedSupplier,
  SeedSupplierMedicine,
  SeedTransportPricingProfile,
  SeedUser,
  SeedUserRole,
} from "./types";
import {
  DEMO_CURRENCY,
  DEMO_TIMEZONE,
  SCENARIO_AS_OF,
  SYNTHETIC_LABEL,
  addMinutes,
  seedUuid,
  utcDay,
} from "./ids";

export type RouteCorridorSpec = {
  originCode: string;
  destinationCode: string;
  roadDistanceKm: number;
  travelDurationMinutes: number;
  provider: string;
  notes: string;
};

export const CANONICAL_ROLES: RoleCode[] = [
  "PLATFORM_ADMIN",
  "FACILITY_MANAGER",
  "INVENTORY_OFFICER",
  "LOGISTICS_COORDINATOR",
  "PROCUREMENT_OFFICER",
  "AUDITOR",
];

type FacilitySpec = {
  code: string;
  name: string;
  type: string;
  address: string;
  latitude: number;
  longitude: number;
  storageCapabilities: string[];
};

export const FACILITY_SPECS: readonly FacilitySpec[] = [
  {
    code: "DEMO-A",
    name: "Synthetic Central Community Hospital",
    type: "COMMUNITY_HOSPITAL",
    address: "Synthetic Metro Sector 1 (Simulated Coordinates)",
    latitude: 23.2599,
    longitude: 77.4126,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    code: "DEMO-B",
    name: "Synthetic North District Hospital",
    type: "DISTRICT_HOSPITAL",
    address: "Synthetic Metro North Corridor (Simulated Coordinates)",
    latitude: 23.28,
    longitude: 77.39,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "CONTROLLED"],
  },
  {
    code: "DEMO-C",
    name: "Synthetic East Care Centre",
    type: "CARE_CENTRE",
    address: "Synthetic Metro East Avenue (Simulated Coordinates)",
    latitude: 23.25,
    longitude: 77.45,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    code: "DEMO-D",
    name: "Synthetic West Regional Depot",
    type: "REGIONAL_DEPOT",
    address: "Synthetic Regional Logistics Park West (Simulated Coordinates)",
    latitude: 23.225,
    longitude: 77.31,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN", "FROZEN", "CONTROLLED"],
  },
  {
    code: "DEMO-E",
    name: "Synthetic South Care Hospital",
    type: "DISTRICT_HOSPITAL",
    address: "Synthetic Metro South Sector 4 (Simulated Coordinates)",
    latitude: 23.195,
    longitude: 77.435,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    code: "DEMO-F",
    name: "Synthetic Central Polyclinic",
    type: "CLINIC",
    address: "Synthetic Old Market Lane (Simulated Coordinates)",
    latitude: 23.245,
    longitude: 77.402,
    storageCapabilities: ["AMBIENT"],
  },
  {
    code: "DEMO-G",
    name: "Synthetic Outer Ring Health Centre",
    type: "PRIMARY_HEALTH_CENTRE",
    address: "Synthetic Outer Ring Block B (Simulated Coordinates)",
    latitude: 23.35,
    longitude: 77.52,
    storageCapabilities: ["AMBIENT"],
  },
  {
    code: "DEMO-H",
    name: "Synthetic North-West Specialty Clinic",
    type: "SPECIALTY_CLINIC",
    address: "Synthetic Science Campus West (Simulated Coordinates)",
    latitude: 23.31,
    longitude: 77.34,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    code: "DEMO-I",
    name: "Synthetic Far Horizon General Hospital",
    type: "REGIONAL_HOSPITAL",
    address: "Synthetic Inter-District Highway Zone (Simulated Coordinates)",
    latitude: 25.4358,
    longitude: 81.8463,
    storageCapabilities: ["AMBIENT", "COLD_CHAIN"],
  },
  {
    code: "DEMO-J",
    name: "Synthetic Lakeside Primary Unit",
    type: "PRIMARY_HEALTH_CENTRE",
    address: "Synthetic Lakeside Perimeter Road (Simulated Coordinates)",
    latitude: 23.21,
    longitude: 77.375,
    storageCapabilities: ["AMBIENT"],
  },
];

type MedicineSpec = {
  canonicalCode: string;
  genericName: string;
  displayName: string;
  strength: string;
  dosageForm: string;
  unitOfMeasure: string;
  category: string;
  configuredCriticality: Criticality;
  storageRequirements: string[];
  baseUnitCostMinor: number;
  supplierCode: string;
};

export const MEDICINE_SPECS: readonly MedicineSpec[] = [
  {
    canonicalCode: "DEMO-X",
    genericName: "Synthetic Medicine X",
    displayName: "Medicine X (Synthetic)",
    strength: "10 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "DEMO",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 100,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-02",
    genericName: "Synthetic Ceftriaxone Sodium",
    displayName: "Ceftriaxone Sodium 1g Vial (Synthetic)",
    strength: "1 g",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "ANTIBIOTIC",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 4200,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-03",
    genericName: "Synthetic Azithromycin",
    displayName: "Azithromycin 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 1850,
    supplierCode: "SYN-SUP-02",
  },
  {
    canonicalCode: "SYN-MED-04",
    genericName: "Synthetic Insulin Glargine",
    displayName: "Insulin Glargine 100 IU/mL Pen (Synthetic)",
    strength: "100 IU/mL",
    dosageForm: "PEN",
    unitOfMeasure: "PEN",
    category: "COLD_CHAIN_BIOLOGIC",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["COLD_CHAIN"],
    baseUnitCostMinor: 48500,
    supplierCode: "SYN-SUP-03",
  },
  {
    canonicalCode: "SYN-MED-05",
    genericName: "Synthetic Epinephrine",
    displayName: "Epinephrine 1mg/mL Ampoule (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "EMERGENCY_CARE",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 2400,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-06",
    genericName: "Synthetic Oral Rehydration Salts",
    displayName: "Oral Rehydration Salts 20.5g Sachet (Synthetic)",
    strength: "20.5 g",
    dosageForm: "SACHET",
    unitOfMeasure: "SACHET",
    category: "PEDIATRIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 650,
    supplierCode: "SYN-SUP-02",
  },
  {
    canonicalCode: "SYN-MED-07",
    genericName: "Synthetic Norepinephrine Bitartrate",
    displayName: "Norepinephrine 4mg/4mL Vial (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "EMERGENCY_CARE",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 9500,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-08",
    genericName: "Synthetic Oxytocin",
    displayName: "Oxytocin 10 IU/mL Ampoule (Synthetic)",
    strength: "10 IU/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "OBSTETRIC",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["COLD_CHAIN"],
    baseUnitCostMinor: 3100,
    supplierCode: "SYN-SUP-03",
  },
  {
    canonicalCode: "SYN-MED-09",
    genericName: "Synthetic Amoxicillin Clavulanate",
    displayName: "Amoxicillin-Clavulanate 625mg Tablet (Synthetic)",
    strength: "625 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 1400,
    supplierCode: "SYN-SUP-02",
  },
  {
    canonicalCode: "SYN-MED-10",
    genericName: "Synthetic Salbutamol Sulfate",
    displayName: "Salbutamol 100mcg Inhaler (Synthetic)",
    strength: "100 mcg/puff",
    dosageForm: "INHALER",
    unitOfMeasure: "CANISTER",
    category: "RESPIRATORY",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 12500,
    supplierCode: "SYN-SUP-04",
  },
  {
    canonicalCode: "SYN-MED-11",
    genericName: "Synthetic Heparin Sodium",
    displayName: "Heparin Sodium 5000 IU/mL Vial (Synthetic)",
    strength: "5000 IU/mL",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "CARDIOVASCULAR",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 11200,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-12",
    genericName: "Synthetic Vancomycin Hydrochloride",
    displayName: "Vancomycin 500mg Vial (Synthetic)",
    strength: "500 mg",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "ANTIBIOTIC",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 18500,
    supplierCode: "SYN-SUP-04",
  },
  {
    canonicalCode: "SYN-MED-13",
    genericName: "Synthetic Insulin Aspart",
    displayName: "Insulin Aspart 100 IU/mL Vial (Synthetic)",
    strength: "100 IU/mL",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "COLD_CHAIN_BIOLOGIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["COLD_CHAIN"],
    baseUnitCostMinor: 42000,
    supplierCode: "SYN-SUP-03",
  },
  {
    canonicalCode: "SYN-MED-14",
    genericName: "Synthetic Meropenem",
    displayName: "Meropenem 1g Vial (Synthetic)",
    strength: "1 g",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "ANTIBIOTIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 29000,
    supplierCode: "SYN-SUP-04",
  },
  {
    canonicalCode: "SYN-MED-15",
    genericName: "Synthetic Tranexamic Acid",
    displayName: "Tranexamic Acid 500mg/5mL Ampoule (Synthetic)",
    strength: "100 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "EMERGENCY_CARE",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 3900,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-16",
    genericName: "Synthetic Furosemide",
    displayName: "Furosemide 20mg/2mL Ampoule (Synthetic)",
    strength: "10 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "CARDIOVASCULAR",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 1100,
    supplierCode: "SYN-SUP-02",
  },
  {
    canonicalCode: "SYN-MED-17",
    genericName: "Synthetic Naloxone Hydrochloride",
    displayName: "Naloxone 0.4mg/mL Ampoule (Synthetic)",
    strength: "0.4 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "EMERGENCY_CARE",
    configuredCriticality: "CRITICAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 6800,
    supplierCode: "SYN-SUP-01",
  },
  {
    canonicalCode: "SYN-MED-18",
    genericName: "Synthetic Tetanus Toxoid Vaccine",
    displayName: "Tetanus Toxoid 0.5mL Vial (Synthetic)",
    strength: "5 Lf/0.5mL",
    dosageForm: "VIAL",
    unitOfMeasure: "VIAL",
    category: "COLD_CHAIN_BIOLOGIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["COLD_CHAIN"],
    baseUnitCostMinor: 2200,
    supplierCode: "SYN-SUP-03",
  },
  {
    canonicalCode: "SYN-MED-19",
    genericName: "Synthetic Erythropoietin Alfa",
    displayName: "Erythropoietin 4000 IU Syringe (Synthetic)",
    strength: "4000 IU/0.4mL",
    dosageForm: "SYRINGE",
    unitOfMeasure: "SYRINGE",
    category: "COLD_CHAIN_BIOLOGIC",
    configuredCriticality: "HIGH",
    storageRequirements: ["COLD_CHAIN", "LIGHT_SENSITIVE"],
    baseUnitCostMinor: 64000,
    supplierCode: "SYN-SUP-03",
  },
  {
    canonicalCode: "SYN-MED-20",
    genericName: "Synthetic Midazolam",
    displayName: "Midazolam 5mg/5mL Ampoule (Synthetic)",
    strength: "1 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "CONTROLLED_SEDATION",
    configuredCriticality: "HIGH",
    storageRequirements: ["AMBIENT", "CONTROLLED"],
    baseUnitCostMinor: 4900,
    supplierCode: "SYN-SUP-04",
  },
  {
    canonicalCode: "SYN-MED-21",
    genericName: "Synthetic Metformin Hydrochloride",
    displayName: "Metformin 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "CHRONIC_CARE",
    configuredCriticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 250,
    supplierCode: "SYN-SUP-05",
  },
  {
    canonicalCode: "SYN-MED-22",
    genericName: "Synthetic Amlodipine Besylate",
    displayName: "Amlodipine 5mg Tablet (Synthetic)",
    strength: "5 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "CARDIOVASCULAR",
    configuredCriticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 320,
    supplierCode: "SYN-SUP-05",
  },
  {
    canonicalCode: "SYN-MED-23",
    genericName: "Synthetic Paracetamol",
    displayName: "Paracetamol 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANALGESIC",
    configuredCriticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 180,
    supplierCode: "SYN-SUP-02",
  },
  {
    canonicalCode: "SYN-MED-24",
    genericName: "Synthetic Omeprazole",
    displayName: "Omeprazole 20mg Capsule (Synthetic)",
    strength: "20 mg",
    dosageForm: "CAPSULE",
    unitOfMeasure: "CAPSULE",
    category: "GASTROINTESTINAL",
    configuredCriticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 410,
    supplierCode: "SYN-SUP-05",
  },
  {
    canonicalCode: "SYN-MED-25",
    genericName: "Synthetic Ciprofloxacin",
    displayName: "Ciprofloxacin 500mg Tablet (Synthetic)",
    strength: "500 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ANTIBIOTIC",
    configuredCriticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 780,
    supplierCode: "SYN-SUP-02",
  },
  {
    canonicalCode: "SYN-MED-26",
    genericName: "Synthetic Ondansetron",
    displayName: "Ondansetron 4mg/2mL Ampoule (Synthetic)",
    strength: "2 mg/mL",
    dosageForm: "AMPOULE",
    unitOfMeasure: "AMPOULE",
    category: "GASTROINTESTINAL",
    configuredCriticality: "NORMAL",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 1900,
    supplierCode: "SYN-SUP-04",
  },
  {
    canonicalCode: "SYN-MED-27",
    genericName: "Synthetic Cetirizine Hydrochloride",
    displayName: "Cetirizine 10mg Tablet (Synthetic)",
    strength: "10 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "ALLERGY",
    configuredCriticality: "LOW",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 150,
    supplierCode: "SYN-SUP-05",
  },
  {
    canonicalCode: "SYN-MED-28",
    genericName: "Synthetic Cholecalciferol",
    displayName: "Vitamin D3 60000 IU Capsule (Synthetic)",
    strength: "60000 IU",
    dosageForm: "CAPSULE",
    unitOfMeasure: "CAPSULE",
    category: "SUPPLEMENT",
    configuredCriticality: "LOW",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 2100,
    supplierCode: "SYN-SUP-05",
  },
  {
    canonicalCode: "SYN-MED-29",
    genericName: "Synthetic Ferrous Sulfate",
    displayName: "Ferrous Sulfate 200mg Tablet (Synthetic)",
    strength: "200 mg",
    dosageForm: "TABLET",
    unitOfMeasure: "TABLET",
    category: "SUPPLEMENT",
    configuredCriticality: "LOW",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 120,
    supplierCode: "SYN-SUP-05",
  },
  {
    canonicalCode: "SYN-MED-30",
    genericName: "Synthetic Hydrocortisone Acetate",
    displayName: "Hydrocortisone 1% Cream 15g Tube (Synthetic)",
    strength: "1% w/w",
    dosageForm: "TUBE",
    unitOfMeasure: "TUBE",
    category: "TOPICAL",
    configuredCriticality: "LOW",
    storageRequirements: ["AMBIENT"],
    baseUnitCostMinor: 3400,
    supplierCode: "SYN-SUP-04",
  },
];

type SupplierSpec = {
  code: string;
  name: string;
  leadTimeDays: number;
  minimumOrderQuantity: number;
  packSize: number;
  status: string;
  tier: string;
};

export const SUPPLIER_SPECS: readonly SupplierSpec[] = [
  {
    code: "SYN-SUP-01",
    name: "Synthetic RapidCare Pharma Distributors",
    leadTimeDays: 2,
    minimumOrderQuantity: 10,
    packSize: 10,
    status: "ACTIVE",
    tier: "EXPRESS_REGIONAL",
  },
  {
    code: "SYN-SUP-02",
    name: "Synthetic Essential Generics Depot",
    leadTimeDays: 3,
    minimumOrderQuantity: 20,
    packSize: 10,
    status: "ACTIVE",
    tier: "STANDARD_REGIONAL",
  },
  {
    code: "SYN-SUP-03",
    name: "Synthetic CryoMed Biologics Logistics",
    leadTimeDays: 4,
    minimumOrderQuantity: 10,
    packSize: 5,
    status: "ACTIVE",
    tier: "COLD_CHAIN_SPECIALIST",
  },
  {
    code: "SYN-SUP-04",
    name: "Synthetic Central Hospital Formulations",
    leadTimeDays: 5,
    minimumOrderQuantity: 20,
    packSize: 10,
    status: "ACTIVE",
    tier: "SPECIALTY_WHOLESALER",
  },
  {
    code: "SYN-SUP-05",
    name: "Synthetic Bulk Chronic Supply Co",
    leadTimeDays: 7,
    minimumOrderQuantity: 50,
    packSize: 25,
    status: "ACTIVE",
    tier: "BULK_CONTRACT",
  },
];

export type TransportProfileSpec = {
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
};

export const TRANSPORT_PROFILE_SPECS: readonly TransportProfileSpec[] = [
  {
    key: "ambient-van",
    name: "Synthetic Ambient Light Van (Simulated)",
    currency: DEMO_CURRENCY,
    fixedVehicleMinor: 15000,
    ratePerKmMinor: 1800,
    handlingCostMinor: 5000,
    specialHandlingMinor: 0,
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 500,
    maxColdChainTransitMinutes: null,
  },
  {
    key: "cold-chain-van",
    name: "Synthetic Cold-Chain Refrigerated Van (Simulated)",
    currency: DEMO_CURRENCY,
    fixedVehicleMinor: 35000,
    ratePerKmMinor: 3000,
    handlingCostMinor: 8000,
    specialHandlingMinor: 2500,
    coldChainCostMinor: 20000,
    supportsColdChain: true,
    maxUnitsPerTrip: 200,
    maxColdChainTransitMinutes: 240,
  },
  {
    key: "regional-truck",
    name: "Synthetic Regional Heavy Ambient Truck (Simulated)",
    currency: DEMO_CURRENCY,
    fixedVehicleMinor: 50000,
    ratePerKmMinor: 2500,
    handlingCostMinor: 12000,
    specialHandlingMinor: 0,
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 2000,
    maxColdChainTransitMinutes: null,
  },
  {
    key: "express-cold-courier",
    name: "Synthetic Cold-Chain Express Courier (Simulated)",
    currency: DEMO_CURRENCY,
    fixedVehicleMinor: 25000,
    ratePerKmMinor: 4000,
    handlingCostMinor: 6000,
    specialHandlingMinor: 5000,
    coldChainCostMinor: 15000,
    supportsColdChain: true,
    maxUnitsPerTrip: 120,
    maxColdChainTransitMinutes: 180,
  },
];

export const ROUTE_CORRIDOR_SPECS: readonly RouteCorridorSpec[] = [
  {
    originCode: "DEMO-B",
    destinationCode: "DEMO-A",
    roadDistanceKm: 4.5,
    travelDurationMinutes: 14,
    provider: "SIMULATED",
    notes: "Flagship metro corridor B -> A (simulated road route)",
  },
  {
    originCode: "DEMO-A",
    destinationCode: "DEMO-B",
    roadDistanceKm: 4.5,
    travelDurationMinutes: 14,
    provider: "SIMULATED",
    notes: "Reverse metro corridor A -> B (simulated road route)",
  },
  {
    originCode: "DEMO-C",
    destinationCode: "DEMO-A",
    roadDistanceKm: 5.6,
    travelDurationMinutes: 18,
    provider: "SIMULATED",
    notes: "Flagship alternative metro corridor C -> A (simulated road route)",
  },
  {
    originCode: "DEMO-A",
    destinationCode: "DEMO-C",
    roadDistanceKm: 5.6,
    travelDurationMinutes: 18,
    provider: "SIMULATED",
    notes: "Reverse metro corridor A -> C (simulated road route)",
  },
  {
    originCode: "DEMO-D",
    destinationCode: "DEMO-A",
    roadDistanceKm: 15.2,
    travelDurationMinutes: 35,
    provider: "SIMULATED",
    notes: "West Regional Depot to Central Community Hospital (simulated)",
  },
  {
    originCode: "DEMO-H",
    destinationCode: "DEMO-A",
    roadDistanceKm: 12.8,
    travelDurationMinutes: 28,
    provider: "SIMULATED",
    notes: "North-West Specialty Clinic to Central Community Hospital (simulated)",
  },
  {
    originCode: "DEMO-I",
    destinationCode: "DEMO-A",
    roadDistanceKm: 640.0,
    travelDurationMinutes: 1140,
    provider: "SIMULATED",
    notes: "Long-haul inter-district highway I -> A (19h transit; deadline failure test)",
  },
  {
    originCode: "DEMO-J",
    destinationCode: "DEMO-A",
    roadDistanceKm: 9.4,
    travelDurationMinutes: 24,
    provider: "SIMULATED",
    notes: "Lakeside Primary Unit to Central Community Hospital (simulated)",
  },
  {
    originCode: "DEMO-E",
    destinationCode: "DEMO-F",
    roadDistanceKm: 9.1,
    travelDurationMinutes: 25,
    provider: "SIMULATED",
    notes: "South Care Hospital to Central Polyclinic (near-expiry rescue corridor)",
  },
  {
    originCode: "DEMO-G",
    destinationCode: "DEMO-F",
    roadDistanceKm: 23.4,
    travelDurationMinutes: 52,
    provider: "SIMULATED",
    notes: "Outer Ring Health Centre to Central Polyclinic (simulated)",
  },
  {
    originCode: "DEMO-D",
    destinationCode: "DEMO-F",
    roadDistanceKm: 13.4,
    travelDurationMinutes: 32,
    provider: "SIMULATED",
    notes: "West Regional Depot to Central Polyclinic (emergency surge rescue)",
  },
  {
    originCode: "DEMO-B",
    destinationCode: "DEMO-F",
    roadDistanceKm: 5.8,
    travelDurationMinutes: 17,
    provider: "SIMULATED",
    notes: "North District Hospital to Central Polyclinic (simulated)",
  },
  {
    originCode: "DEMO-D",
    destinationCode: "DEMO-E",
    roadDistanceKm: 18.6,
    travelDurationMinutes: 42,
    provider: "SIMULATED",
    notes: "West Regional Depot to South Care Hospital (simulated)",
  },
  {
    originCode: "DEMO-D",
    destinationCode: "DEMO-C",
    roadDistanceKm: 19.5,
    travelDurationMinutes: 44,
    provider: "SIMULATED",
    notes: "West Regional Depot to East Care Centre (simulated)",
  },
  {
    originCode: "DEMO-B",
    destinationCode: "DEMO-G",
    roadDistanceKm: 21.0,
    travelDurationMinutes: 48,
    provider: "SIMULATED",
    notes: "North District Hospital to Outer Ring Health Centre (simulated)",
  },
  {
    originCode: "DEMO-E",
    destinationCode: "DEMO-J",
    roadDistanceKm: 8.7,
    travelDurationMinutes: 22,
    provider: "SIMULATED",
    notes: "South Care Hospital to Lakeside Primary Unit (simulated)",
  },
];

export function buildRoles(): SeedRole[] {
  return CANONICAL_ROLES.map((code) => ({
    id: seedUuid(`role:${code}`),
    code,
    name: code.replaceAll("_", " "),
  }));
}

export function buildFacilities(asOf = new Date(SCENARIO_AS_OF)): SeedFacility[] {
  return FACILITY_SPECS.map((spec) => ({
    id: seedUuid(`facility:${spec.code}`),
    code: spec.code,
    name: spec.name,
    type: spec.type,
    address: spec.address,
    latitude: spec.latitude,
    longitude: spec.longitude,
    timezone: DEMO_TIMEZONE,
    status: "ACTIVE",
    storageCapabilities: [...spec.storageCapabilities],
    createdAt: asOf,
    updatedAt: asOf,
  }));
}

type UserAccountSpec = {
  key: string;
  name: string;
  email: string;
  roles: RoleCode[];
  facilityCodes: string[];
};

export const USER_ACCOUNT_SPECS: readonly UserAccountSpec[] = [
  // Primary 6 canonical role demo accounts matching Phase 1A foundation emails & scopes
  {
    key: "PLATFORM_ADMIN",
    name: "Demo PLATFORM ADMIN",
    email: "platform_admin@demo.medibridge.invalid",
    roles: ["PLATFORM_ADMIN"],
    facilityCodes: ["DEMO-A"],
  },
  {
    key: "FACILITY_MANAGER",
    name: "Demo FACILITY MANAGER (B)",
    email: "facility_manager@demo.medibridge.invalid",
    roles: ["FACILITY_MANAGER"],
    facilityCodes: ["DEMO-B"],
  },
  {
    key: "INVENTORY_OFFICER",
    name: "Demo INVENTORY OFFICER (A)",
    email: "inventory_officer@demo.medibridge.invalid",
    roles: ["INVENTORY_OFFICER"],
    facilityCodes: ["DEMO-A"],
  },
  {
    key: "LOGISTICS_COORDINATOR",
    name: "Demo LOGISTICS COORDINATOR (B)",
    email: "logistics_coordinator@demo.medibridge.invalid",
    roles: ["LOGISTICS_COORDINATOR"],
    facilityCodes: ["DEMO-B"],
  },
  {
    key: "PROCUREMENT_OFFICER",
    name: "Demo PROCUREMENT OFFICER (A)",
    email: "procurement_officer@demo.medibridge.invalid",
    roles: ["PROCUREMENT_OFFICER"],
    facilityCodes: ["DEMO-A"],
  },
  {
    key: "AUDITOR",
    name: "Demo AUDITOR (A)",
    email: "auditor@demo.medibridge.invalid",
    roles: ["AUDITOR"],
    facilityCodes: ["DEMO-A"],
  },
  // Additional multi-facility / separation-of-duties accounts across the 10-facility network
  {
    key: "MANAGER_AF",
    name: "Synthetic Facility Manager A & F",
    email: "manager.af@demo.medibridge.invalid",
    roles: ["FACILITY_MANAGER"],
    facilityCodes: ["DEMO-A", "DEMO-F"],
  },
  {
    key: "OPS_DE",
    name: "Synthetic Multi-Role Ops D & E",
    email: "ops.de@demo.medibridge.invalid",
    roles: ["FACILITY_MANAGER", "INVENTORY_OFFICER"],
    facilityCodes: ["DEMO-D", "DEMO-E"],
  },
  {
    key: "MANAGER_CH",
    name: "Synthetic Facility Manager C & H",
    email: "manager.ch@demo.medibridge.invalid",
    roles: ["FACILITY_MANAGER"],
    facilityCodes: ["DEMO-C", "DEMO-H"],
  },
  {
    key: "MANAGER_GIJ",
    name: "Synthetic Facility Manager G, I & J",
    email: "manager.gij@demo.medibridge.invalid",
    roles: ["FACILITY_MANAGER", "INVENTORY_OFFICER"],
    facilityCodes: ["DEMO-G", "DEMO-I", "DEMO-J"],
  },
  {
    key: "LOGISTICS_NET",
    name: "Synthetic Regional Logistics Coordinator",
    email: "logistics.regional@demo.medibridge.invalid",
    roles: ["LOGISTICS_COORDINATOR"],
    facilityCodes: ["DEMO-A", "DEMO-C", "DEMO-D", "DEMO-E", "DEMO-F", "DEMO-I", "DEMO-J"],
  },
  {
    key: "PROCUREMENT_APPROVER",
    name: "Synthetic Senior Procurement Officer",
    email: "procurement.approver@demo.medibridge.invalid",
    roles: ["PROCUREMENT_OFFICER"],
    facilityCodes: ["DEMO-A", "DEMO-D", "DEMO-H"],
  },
  {
    key: "AUDITOR_NETWORK",
    name: "Synthetic Network Read-Only Auditor",
    email: "auditor.network@demo.medibridge.invalid",
    roles: ["AUDITOR"],
    facilityCodes: FACILITY_SPECS.map((f) => f.code),
  },
];

export function buildUsersAndMemberships(
  asOf: Date,
  passwordHash: string,
  roles: SeedRole[],
  facilities: SeedFacility[],
): {
  users: SeedUser[];
  userRoles: SeedUserRole[];
  facilityMemberships: SeedFacilityMembership[];
} {
  const roleByCode = new Map(roles.map((r) => [r.code, r]));
  const facilityByCode = new Map(facilities.map((f) => [f.code, f]));

  const users: SeedUser[] = [];
  const userRoles: SeedUserRole[] = [];
  const facilityMemberships: SeedFacilityMembership[] = [];

  for (const spec of USER_ACCOUNT_SPECS) {
    const userId = seedUuid(`user:${spec.key}`);
    users.push({
      id: userId,
      name: spec.name,
      email: spec.email,
      passwordHash,
      active: true,
      createdAt: asOf,
      updatedAt: asOf,
    });

    for (const roleCode of spec.roles) {
      const role = roleByCode.get(roleCode);
      if (!role) throw new Error(`Missing role ${roleCode}`);
      userRoles.push({
        id: seedUuid(`user-role:${spec.key}:${roleCode}`),
        userId,
        roleId: role.id,
      });
    }

    for (const facCode of spec.facilityCodes) {
      const fac = facilityByCode.get(facCode);
      if (!fac) throw new Error(`Missing facility ${facCode}`);
      facilityMemberships.push({
        id: seedUuid(`membership:${spec.key}:${facCode}`),
        active: true,
        userId,
        facilityId: fac.id,
      });
    }
  }

  return { users, userRoles, facilityMemberships };
}

export function buildMedicines(asOf = new Date(SCENARIO_AS_OF)): SeedMedicine[] {
  return MEDICINE_SPECS.map((spec) => ({
    id: seedUuid(`medicine:${spec.canonicalCode}`),
    canonicalCode: spec.canonicalCode,
    genericName: spec.genericName,
    displayName: spec.displayName,
    strength: spec.strength,
    dosageForm: spec.dosageForm,
    unitOfMeasure: spec.unitOfMeasure,
    category: spec.category,
    configuredCriticality: spec.configuredCriticality,
    storageRequirements: [...spec.storageRequirements],
    active: true,
    createdAt: asOf,
    updatedAt: asOf,
  }));
}

export function buildSuppliersAndCatalogue(medicines: SeedMedicine[]): {
  suppliers: SeedSupplier[];
  supplierMedicines: SeedSupplierMedicine[];
} {
  const suppliers: SeedSupplier[] = SUPPLIER_SPECS.map((spec) => ({
    id: seedUuid(`supplier:${spec.code}`),
    code: spec.code,
    name: spec.name,
    leadTimeDays: spec.leadTimeDays,
    minimumOrderQuantity: spec.minimumOrderQuantity,
    packSize: spec.packSize,
    status: spec.status,
    contactMetadata: {
      syntheticLabel: SYNTHETIC_LABEL,
      tier: spec.tier,
      email: `${spec.code.toLowerCase()}@supplier.medibridge.invalid`,
    },
  }));

  const supplierByCode = new Map(SUPPLIER_SPECS.map((s) => [s.code, s]));
  const supplierIdByCode = new Map(suppliers.map((s) => [s.code, s.id]));
  const medicineSpecByCode = new Map(
    MEDICINE_SPECS.map((m) => [m.canonicalCode, m]),
  );

  const supplierMedicines: SeedSupplierMedicine[] = [];
  for (const med of medicines) {
    const spec = medicineSpecByCode.get(med.canonicalCode);
    if (!spec) throw new Error(`Missing medicine spec ${med.canonicalCode}`);
    const primarySupplier = supplierByCode.get(spec.supplierCode);
    const primarySupplierId = supplierIdByCode.get(spec.supplierCode);
    if (!primarySupplier || !primarySupplierId) {
      throw new Error(`Missing supplier ${spec.supplierCode}`);
    }

    // Primary supplier offering for every medicine
    supplierMedicines.push({
      id: seedUuid(`supplier-med:${primarySupplier.code}:${med.canonicalCode}`),
      supplierId: primarySupplierId,
      medicineId: med.id,
      leadTimeDays: primarySupplier.leadTimeDays,
      minimumOrderQuantity: primarySupplier.minimumOrderQuantity,
      packSize: primarySupplier.packSize,
      unitCostMinor: spec.baseUnitCostMinor,
      currency: DEMO_CURRENCY,
    });

    // Add secondary slower/bulk supplier option for key medicines to allow supplier comparison
    const secondaryCode =
      spec.storageRequirements.includes("COLD_CHAIN")
        ? "SYN-SUP-04"
        : primarySupplier.code === "SYN-SUP-01"
          ? "SYN-SUP-02"
          : "SYN-SUP-05";
    if (secondaryCode !== primarySupplier.code) {
      const sec = supplierByCode.get(secondaryCode)!;
      const secId = supplierIdByCode.get(secondaryCode)!;
      supplierMedicines.push({
        id: seedUuid(`supplier-med:${sec.code}:${med.canonicalCode}`),
        supplierId: secId,
        medicineId: med.id,
        leadTimeDays: sec.leadTimeDays + 1,
        minimumOrderQuantity: sec.minimumOrderQuantity,
        packSize: sec.packSize,
        unitCostMinor: Math.round(spec.baseUnitCostMinor * 0.92),
        currency: DEMO_CURRENCY,
      });
    }
  }

  return { suppliers, supplierMedicines };
}

export function buildTransportPricingProfiles(): SeedTransportPricingProfile[] {
  return TRANSPORT_PROFILE_SPECS.map((spec) => ({
    id: seedUuid(`transport-profile:${spec.key}`),
    name: spec.name,
    currency: spec.currency,
    fixedVehicleMinor: spec.fixedVehicleMinor,
    ratePerKmMinor: spec.ratePerKmMinor,
    handlingCostMinor: spec.handlingCostMinor,
    specialHandlingMinor: spec.specialHandlingMinor,
    coldChainCostMinor: spec.coldChainCostMinor,
    supportsColdChain: spec.supportsColdChain,
    maxUnitsPerTrip: spec.maxUnitsPerTrip,
    maxColdChainTransitMinutes: spec.maxColdChainTransitMinutes,
    source: "CONFIGURED_SIMULATION",
  }));
}

export function haversineDistanceKm(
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
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildRouteCache(
  asOf: Date,
  facilities: SeedFacility[],
): SeedRouteCache[] {
  const facByCode = new Map(facilities.map((f) => [f.code, f]));
  const expiresAt = utcDay(asOf, 30);

  return ROUTE_CORRIDOR_SPECS.map((spec) => {
    const origin = facByCode.get(spec.originCode);
    const dest = facByCode.get(spec.destinationCode);
    if (!origin || !dest) {
      throw new Error(
        `Invalid route corridor ${spec.originCode} -> ${spec.destinationCode}`,
      );
    }
    if (
      origin.latitude === null ||
      origin.longitude === null ||
      dest.latitude === null ||
      dest.longitude === null
    ) {
      throw new Error(
        `Missing coordinates for route ${spec.originCode} -> ${spec.destinationCode}`,
      );
    }
    const origLat = origin.latitude;
    const origLon = origin.longitude;
    const destLat = dest.latitude;
    const destLon = dest.longitude;
    const straightKm = haversineDistanceKm(origLat, origLon, destLat, destLon);
    if (spec.roadDistanceKm < straightKm) {
      throw new Error(
        `Simulated road distance ${spec.roadDistanceKm} < Haversine ${straightKm.toFixed(2)} for ${spec.originCode}->${spec.destinationCode}`,
      );
    }
    return {
      id: seedUuid(`route:${spec.originCode}:${spec.destinationCode}`),
      provider: spec.provider,
      distanceMeters: Math.round(spec.roadDistanceKm * 1000),
      durationSeconds: spec.travelDurationMinutes * 60,
      retrievedAt: addMinutes(asOf, -60),
      expiresAt,
      routeGeometry: {
        type: "LineString",
        syntheticLabel: SYNTHETIC_LABEL,
        notes: spec.notes,
        coordinates: [
          [origLon, origLat],
          [destLon, destLat],
        ],
      },
      originFacilityId: origin.id,
      destinationFacilityId: dest.id,
    };
  });
}
