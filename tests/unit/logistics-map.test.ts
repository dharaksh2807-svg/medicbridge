import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiFailure } from "@/server/api/errors";
import type { ShellFacilitySummary } from "@/components/shared/types";

const serverMocks = vi.hoisted(() => ({
  principal: vi.fn(),
  findMany: vi.fn(),
  redirect: vi.fn(),
}));

const navMocks = vi.hoisted(() => ({
  pathname: "/logistics/map",
  searchParams: "",
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({
  requirePrincipal: serverMocks.principal,
}));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({ facility: { findMany: serverMocks.findMany } }),
}));
vi.mock("next/navigation", () => ({
  redirect: serverMocks.redirect,
  useRouter: () => ({ push: navMocks.push, replace: navMocks.replace }),
  usePathname: () => navMocks.pathname,
  useSearchParams: () => new URLSearchParams(navMocks.searchParams),
}));

import LogisticsMapPage from "@/app/(dashboard)/logistics/map/page";
import { buildBreadcrumbs } from "@/components/navigation/breadcrumbs";
import { NAV_GROUPS } from "@/components/navigation/nav-config";
import { ShellProvider } from "@/components/navigation/shell-context";
import {
  FALLBACK_LOGISTICS_FACILITIES,
  LOGISTICS_SCENARIO_AS_OF,
  LogisticsApiError,
  LogisticsMapWorkspace,
  MapEntityInspectorDrawer,
  NetworkListView,
  SEEDED_LOGISTICS_FACILITY_IDS,
  SEEDED_LOGISTICS_MEDICINE_IDS,
  SchematicNetworkFallback,
  TransferRecommendationDialog,
  applyAdapterPreviewMode,
  areValidCoordinates,
  buildAlternativeComparisonRows,
  buildMapFacilityNodes,
  buildProfileVariantForCandidate,
  buildScopedLogisticsNetworkFallback,
  canActorDraftTransfer,
  computeDetourRatio,
  computeHaversineKm,
  computeTargetCoordinates,
  evaluateCorridorRoute,
  fetchLogisticsNetworkSnapshot,
  filterMapFacilities,
  getRoutePolylineVisualStyle,
  initializeLeafletMapController,
  loadLeafletRuntime,
  LeafletLoadError,
  resetLeafletLoaderForTests,
  syncLeafletMapLayers,
  type LeafletGlobal,
  type LogisticsMapActorScope,
  type MapLayerVisibility,
} from "@/components/logistics";

const ADMIN_SCOPE: LogisticsMapActorScope = {
  userId: "user-admin",
  roles: ["PLATFORM_ADMIN"],
  facilityIds: Object.values(SEEDED_LOGISTICS_FACILITY_IDS),
  isAdmin: true,
  scenarioAsOf: LOGISTICS_SCENARIO_AS_OF,
};

const SCOPED_SHELL_FACILITIES: ShellFacilitySummary[] =
  FALLBACK_LOGISTICS_FACILITIES.map((f) => ({
    id: f.id,
    code: f.code,
    name: f.name,
    type: f.type,
    status: f.status,
    storageCapabilities: f.storageCapabilities,
  }));

const DEFAULT_LAYERS: MapLayerVisibility = {
  facilities: true,
  shortageRecipients: true,
  donorFacilities: true,
  selectedAndAlternativeRoutes: true,
  activeTransfers: true,
  straightLineReference: false,
};

function renderWithShell(
  node: React.ReactElement,
  scope: LogisticsMapActorScope = ADMIN_SCOPE,
) {
  const providerProps: React.ComponentProps<typeof ShellProvider> = {
    initialUser: {
      id: scope.userId,
      name: "Test Operator",
      email: "operator@demo.medibridge.invalid",
      roles: scope.roles,
      facilityIds: scope.facilityIds,
      isMockPreview: false,
    },
    initialFacilities: SCOPED_SHELL_FACILITIES,
    children: node,
  };
  return renderToStaticMarkup(React.createElement(ShellProvider, providerProps));
}

/**
 * Lightweight spy implementation of LeafletGlobal so we can verify map init,
 * marker click callbacks, polyline provenance styles, tileerror fallback,
 * and fitBounds behavior without needing a live browser or npm leaflet binary.
 */
function createSpyLeafletRuntime() {
  const createdMarkers: Array<{
    latlng: [number, number];
    options: Record<string, unknown>;
    tooltip?: string;
    handlers: Record<string, Array<(evt?: unknown) => void>>;
  }> = [];

  const createdPolylines: Array<{
    latlngs: Array<[number, number]>;
    options: Record<string, unknown>;
    tooltip?: string;
    handlers: Record<string, Array<(evt?: unknown) => void>>;
    broughtToFront: boolean;
  }> = [];

  const tileLayerHandlers: Record<string, Array<(evt?: unknown) => void>> = {};
  const fitBoundsCalls: Array<{
    coords: Array<[number, number]>;
    options?: Record<string, unknown>;
  }> = [];

  let mapRemoved = false;

  const makeLayerGroup = () => {
    const items: unknown[] = [];
    const lg = {
      clearLayers: () => {
        items.length = 0;
        return lg;
      },
      addLayer: (layer: unknown) => {
        items.push(layer);
        return lg;
      },
      removeLayer: () => lg,
      addTo: () => lg,
      remove: () => lg,
      on: () => lg,
      off: () => lg,
    };
    return lg;
  };

  const mapInstance = {
    setView: () => mapInstance,
    fitBounds: (bounds: unknown, options?: Record<string, unknown>) => {
      const b = bounds as { _coords: Array<[number, number]> };
      fitBoundsCalls.push({ coords: b._coords, options });
      return mapInstance;
    },
    invalidateSize: () => mapInstance,
    remove: () => {
      mapRemoved = true;
    },
    getZoom: () => 12,
    getCenter: () => ({ lat: 23.2599, lng: 77.4126 }),
    on: () => mapInstance,
    off: () => mapInstance,
  };

  const L: LeafletGlobal = {
    version: "1.9.4-spy",
    map: () => mapInstance,
    tileLayer: () => {
      const tl = {
        on: (evt: string, handler: (e?: unknown) => void) => {
          tileLayerHandlers[evt] = tileLayerHandlers[evt] ?? [];
          tileLayerHandlers[evt].push(handler);
          return tl;
        },
        off: () => tl,
        addTo: () => tl,
        remove: () => tl,
        setUrl: () => tl,
      };
      return tl;
    },
    layerGroup: makeLayerGroup,
    divIcon: (options) => ({ options }),
    marker: (latlng, options = {}) => {
      const rec: (typeof createdMarkers)[number] = {
        latlng,
        options: options as Record<string, unknown>,
        handlers: {},
      };
      createdMarkers.push(rec);
      const m = {
        bindTooltip: (content: string | HTMLElement) => {
          rec.tooltip = typeof content === "string" ? content : "element";
          return m;
        },
        getLatLng: () => ({ lat: latlng[0], lng: latlng[1] }),
        setZIndexOffset: () => m,
        on: (evt: string, handler: (e?: unknown) => void) => {
          rec.handlers[evt] = rec.handlers[evt] ?? [];
          rec.handlers[evt].push(handler);
          return m;
        },
        off: () => m,
        addTo: () => m,
        remove: () => m,
      };
      return m;
    },
    polyline: (latlngs, options = {}) => {
      const rec: (typeof createdPolylines)[number] = {
        latlngs,
        options: options as Record<string, unknown>,
        handlers: {},
        broughtToFront: false,
      };
      createdPolylines.push(rec);
      const p = {
        bindTooltip: (content: string | HTMLElement) => {
          rec.tooltip = typeof content === "string" ? content : "element";
          return p;
        },
        getBounds: () => L.latLngBounds(latlngs),
        bringToFront: () => {
          rec.broughtToFront = true;
          return p;
        },
        on: (evt: string, handler: (e?: unknown) => void) => {
          rec.handlers[evt] = rec.handlers[evt] ?? [];
          rec.handlers[evt].push(handler);
          return p;
        },
        off: () => p,
        addTo: () => p,
        remove: () => p,
      };
      return p;
    },
    latLngBounds: (latlngs = []) => {
      const pts = [...latlngs];
      const b = {
        _coords: pts,
        extend: (pt: [number, number]) => {
          pts.push(pt);
          return b;
        },
        isValid: () => pts.length > 0,
        pad: () => b,
      };
      return b;
    },
    control: {
      zoom: () => {
        const c = { addTo: () => c, remove: () => c };
        return c;
      },
      scale: () => {
        const c = { addTo: () => c, remove: () => c };
        return c;
      },
    },
  };

  return {
    L,
    createdMarkers,
    createdPolylines,
    tileLayerHandlers,
    fitBoundsCalls,
    isMapRemoved: () => mapRemoved,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  resetLeafletLoaderForTests();
  navMocks.pathname = "/logistics/map";
  navMocks.searchParams = "";
});

describe("Phase 3E Server Page, Auth, Navigation & Facility Location Contract", () => {
  it("redirects unauthenticated users to /login before loading facilities", async () => {
    serverMocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    serverMocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });

    await expect(LogisticsMapPage({})).rejects.toThrow("redirect");
    expect(serverMocks.redirect).toHaveBeenCalledWith("/login");
    expect(serverMocks.findMany).not.toHaveBeenCalled();
  });

  it("loads active facility locations from Prisma and renders /logistics/map cleanly", async () => {
    serverMocks.principal.mockResolvedValue({
      id: "coord-1",
      roles: ["LOGISTICS_COORDINATOR"],
      facilityIds: [SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"]],
    });
    serverMocks.findMany.mockResolvedValue(FALLBACK_LOGISTICS_FACILITIES);

    const element = await LogisticsMapPage({
      searchParams: Promise.resolve({
        recipientFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-A"],
        medicineId: SEEDED_LOGISTICS_MEDICINE_IDS["SYN-MED-05"],
        donorFacilityId: SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"],
      }),
    });
    const html = renderWithShell(element, {
      userId: "coord-1",
      roles: ["LOGISTICS_COORDINATOR"],
      facilityIds: [SEEDED_LOGISTICS_FACILITY_IDS["DEMO-B"]],
      isAdmin: false,
      scenarioAsOf: LOGISTICS_SCENARIO_AS_OF,
    });

    expect(serverMocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "ACTIVE" } }),
    );
    expect(html).toContain("Logistics Network Map");
    expect(html).not.toContain("Epinephrine");
    expect(html).toContain("Loading database-backed logistics.");
    expect(html).toContain("Server routing provenance");
  });

  it("supports accessible list view via ?view=list search parameter and falls back if DB fails", async () => {
    serverMocks.principal.mockResolvedValue({
      id: "admin-1",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
    });
    serverMocks.findMany.mockRejectedValue(new Error("DB offline"));

    const element = await LogisticsMapPage({
      searchParams: Promise.resolve({ view: "list" }),
    });
    const html = renderWithShell(element);

    expect(html).toContain("logistics-accessible-list-view");
    expect(html).toContain("All Healthcare Facilities in Network");
    expect(html).not.toContain("DEMO-A");
    expect(html).not.toContain("DEMO-I");
  });

  it("aligns sidebar nav links and breadcrumbs for /logistics/map", () => {
    const allNavHrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
    expect(allNavHrefs).toContain("/logistics/map");

    expect(buildBreadcrumbs("/logistics/map")).toEqual([
      { label: "Logistics", href: undefined },
      { label: "Network Map", href: undefined },
    ]);
  });
});

describe("Leaflet Dynamic Loader & Fallback Resilience", () => {
  it("rejects with LeafletLoadError in SSR environments where window is undefined", async () => {
    await expect(loadLeafletRuntime()).rejects.toBeInstanceOf(LeafletLoadError);
  });

  it("returns pre-populated window.L immediately without network injection", async () => {
    const spy = createSpyLeafletRuntime();
    vi.stubGlobal("window", { L: spy.L });
    const lib = await loadLeafletRuntime();
    expect(lib).toBe(spy.L);
  });

  it("falls back to secondary CDN when primary script fails, and throws when both fail", async () => {
    const spy = createSpyLeafletRuntime();
    const appendedUrls: string[] = [];

    const mockHead = {
      appendChild: (node: {
        tagName: string;
        src?: string;
        listeners: Record<string, Array<() => void>>;
      }) => {
        if (node.tagName === "SCRIPT" && node.src) {
          appendedUrls.push(node.src);
          queueMicrotask(() => {
            if (node.src?.includes("unpkg")) {
              node.listeners.error?.forEach((fn) => fn());
            } else {
              (globalThis.window as unknown as Record<string, unknown>).L = spy.L;
              node.listeners.load?.forEach((fn) => fn());
            }
          });
        }
      },
    };

    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });
    vi.stubGlobal("document", {
      head: mockHead,
      querySelector: () => null,
      createElement: (tag: string) => {
        const el = {
          tagName: tag.toUpperCase(),
          listeners: {} as Record<string, Array<() => void>>,
          setAttribute: () => {},
          addEventListener: (evt: string, fn: () => void) => {
            el.listeners[evt] = el.listeners[evt] ?? [];
            el.listeners[evt].push(fn);
          },
          removeEventListener: () => {},
        };
        return el;
      },
    });

    const lib = await loadLeafletRuntime({ timeoutMs: 200 });
    expect(lib).toBe(spy.L);
    expect(appendedUrls).toHaveLength(2);
    expect(appendedUrls[0]).toContain("unpkg.com/leaflet@1.9.4");
    expect(appendedUrls[1]).toContain("cdn.jsdelivr.net/npm/leaflet@1.9.4");

    // Now test both CDNs failing
    resetLeafletLoaderForTests();
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });
    const failingHead = {
      appendChild: (node: {
        tagName: string;
        listeners: Record<string, Array<() => void>>;
      }) => {
        if (node.tagName === "SCRIPT") {
          queueMicrotask(() => {
            node.listeners.error?.forEach((fn) => fn());
          });
        }
      },
    };
    vi.stubGlobal("document", {
      head: failingHead,
      querySelector: () => null,
      createElement: (tag: string) => {
        const el = {
          tagName: tag.toUpperCase(),
          listeners: {} as Record<string, Array<() => void>>,
          setAttribute: () => {},
          addEventListener: (evt: string, fn: () => void) => {
            el.listeners[evt] = el.listeners[evt] ?? [];
            el.listeners[evt].push(fn);
          },
          removeEventListener: () => {},
        };
        return el;
      },
    });

    await expect(loadLeafletRuntime({ timeoutMs: 200 })).rejects.toBeInstanceOf(
      LeafletLoadError,
    );
  });
});

describe("Leaflet Map Controller, Markers, Polylines & Fallback Behavior", () => {
  it("initializes Leaflet controller and triggers tile fallback after repeated tileerror events", () => {
    const spy = createSpyLeafletRuntime();
    const fallbackStates: boolean[] = [];

    const controller = initializeLeafletMapController({
      L: spy.L,
      container: {} as HTMLElement,
      onTileFallback: (active) => fallbackStates.push(active),
    });

    expect(controller.map).toBeDefined();
    expect(spy.tileLayerHandlers.tileerror).toHaveLength(1);

    // 3 tile errors before any tile loads activates schematic grid fallback
    spy.tileLayerHandlers.tileerror[0]();
    spy.tileLayerHandlers.tileerror[0]();
    expect(fallbackStates).toEqual([]);
    spy.tileLayerHandlers.tileerror[0]();
    expect(fallbackStates).toEqual([true]);

    // Subsequent tileload clears fallback
    spy.tileLayerHandlers.tileload[0]();
    expect(fallbackStates).toEqual([true, false]);

    controller.map.remove();
    expect(spy.isMapRemoved()).toBe(true);
  });

  it("renders valid facility markers, skips invalid coordinates, and invokes marker & route click callbacks", () => {
    const spy = createSpyLeafletRuntime();
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const shortage = payload.shortages[0]; // DEMO-A / DEMO-X
    const selectedDonor = shortage.candidates[0]; // DEMO-B

    // Inject an invalid-coordinate facility to verify coordinate contract validation
    const facilitiesWithInvalid = [
      ...payload.facilities,
      ...buildMapFacilityNodes(
        [
          {
            id: "invalid-fac-1",
            code: "DEMO-BAD",
            name: "Facility With Null Coords",
            type: "CLINIC",
            status: "ACTIVE",
            latitude: null,
            longitude: null,
            address: null,
            storageCapabilities: ["AMBIENT"],
          },
        ],
        ADMIN_SCOPE,
      ),
    ];

    expect(areValidCoordinates(23.2599, 77.4126)).toBe(true);
    expect(areValidCoordinates(null, 77.4126)).toBe(false);
    expect(areValidCoordinates(95, 77.4126)).toBe(false);

    const clickedFacilities: string[] = [];
    const clickedDonors: string[] = [];

    const controller = initializeLeafletMapController({
      L: spy.L,
      container: {} as HTMLElement,
      onTileFallback: () => {},
    });

    syncLeafletMapLayers({
      L: spy.L,
      map: controller.map,
      routesLayer: controller.routesLayer,
      markersLayer: controller.markersLayer,
      facilities: facilitiesWithInvalid,
      selectedFacilityId: shortage.recommendation.recipientFacilityId,
      selectedShortage: shortage,
      selectedDonor,
      activeTransfers: payload.activeTransfers,
      layers: { ...DEFAULT_LAYERS, straightLineReference: true },
      onSelectFacility: (id) => clickedFacilities.push(id),
      onSelectDonor: (id) => clickedDonors.push(id),
    });

    // Only the 10 valid facilities become markers (DEMO-BAD excluded)
    expect(spy.createdMarkers).toHaveLength(10);

    // Click DEMO-D marker
    const demoDMarker = spy.createdMarkers.find((m) =>
      m.tooltip?.includes("DEMO-D"),
    )!;
    expect(demoDMarker).toBeDefined();
    demoDMarker.handlers.click[0]();
    expect(clickedFacilities).toEqual([SEEDED_LOGISTICS_FACILITY_IDS["DEMO-D"]]);

    // Polylines: 4 active transfers + 3 candidate routes (B, C, D) + 1 Haversine reference chord = 8
    expect(spy.createdPolylines).toHaveLength(8);

    // Selected route (DEMO-B -> DEMO-A) should be brought to front and use dashed indigo SIMULATED style
    const selectedLine = spy.createdPolylines.find(
      (p) => p.tooltip?.includes("DEMO-B → DEMO-A"),
    )!;
    expect(selectedLine).toBeDefined();
    expect(selectedLine.broughtToFront).toBe(true);
    expect(selectedLine.options.color).toBe("#4F46E5");
    expect(selectedLine.options.dashArray).toBe("10 8");

    // Click alternative route DEMO-C -> DEMO-A
    const altLine = spy.createdPolylines.find(
      (p) => p.tooltip?.includes("DEMO-C → DEMO-A"),
    )!;
    altLine.handlers.click[0]();
    expect(clickedDonors).toEqual([SEEDED_LOGISTICS_FACILITY_IDS["DEMO-C"]]);
  });

  it("distinctly styles routing-provider, simulated, late/infeasible, and unavailable routes", () => {
    const providerStyle = getRoutePolylineVisualStyle({
      source: "OSRM",
      feasible: true,
      feasibility: "ON_TIME",
      isSelected: true,
    });
    expect(providerStyle.color).toBe("#2563EB");
    expect(providerStyle.dashArray).toBeUndefined();
    expect(providerStyle.isRenderableRoad).toBe(true);

    const simulatedStyle = getRoutePolylineVisualStyle({
      source: "SIMULATED",
      feasible: true,
      feasibility: "ON_TIME",
      isSelected: true,
    });
    expect(simulatedStyle.color).toBe("#4F46E5");
    expect(simulatedStyle.dashArray).toBe("10 8");
    expect(simulatedStyle.isRenderableRoad).toBe(true);

    const lateStyle = getRoutePolylineVisualStyle({
      source: "SIMULATED",
      feasible: false,
      feasibility: "LATE",
      isSelected: true,
    });
    expect(lateStyle.color).toBe("#DC2626");
    expect(lateStyle.dashArray).toBe("6 6");

    const unavailableStyle = getRoutePolylineVisualStyle({
      source: "UNAVAILABLE",
      feasible: false,
      feasibility: "UNKNOWN",
      isSelected: true,
    });
    expect(unavailableStyle.isRenderableRoad).toBe(false);
  });

  it("computes metro vs full network target bounds and frames long-haul DEMO-I routes when selected", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const metroCoords = computeTargetCoordinates({
      facilities: payload.facilities,
      selectedShortage: null,
      selectedDonor: null,
      viewportScope: "metro",
    });
    expect(metroCoords).toHaveLength(9);

    const fullCoords = computeTargetCoordinates({
      facilities: payload.facilities,
      selectedShortage: null,
      selectedDonor: null,
      viewportScope: "full",
    });
    expect(fullCoords).toHaveLength(10);

    // Epinephrine shortage with failing distant donor DEMO-I selected
    const epiShortage = payload.shortages.find(
      (s) => s.scenarioCode === "SCN-05-DEADLINE-FAILURE",
    )!;
    const demoICandidate = epiShortage.candidates.find(
      (c) => c.donorCode === "DEMO-I",
    )!;
    const routeCoords = computeTargetCoordinates({
      facilities: payload.facilities,
      selectedShortage: epiShortage,
      selectedDonor: demoICandidate,
      viewportScope: "metro",
    });
    expect(routeCoords.some(([lat]) => lat > 25)).toBe(true);
    expect(routeCoords.some(([lat]) => lat < 24)).toBe(true);
  });

  it("renders SchematicNetworkFallback when Leaflet runtime is offline", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const shortage = payload.shortages[0];
    const html = renderToStaticMarkup(
      React.createElement(SchematicNetworkFallback, {
        facilities: payload.facilities,
        selectedFacilityId: shortage.recommendation.recipientFacilityId,
        selectedShortage: shortage,
        selectedDonor: shortage.candidates[0],
        activeTransfers: payload.activeTransfers,
        layers: DEFAULT_LAYERS,
        viewportScope: "metro",
        onSelectFacility: () => {},
        onSelectDonor: () => {},
        onSwitchToFullNetwork: () => {},
      }),
    );

    expect(html).toContain("schematic-network-fallback");
    expect(html).toContain("DEMO-A");
    expect(html).toContain("DEMO-B");
    expect(html).toContain("Include Inter-District Node (DEMO-I)");
    expect(html).toContain("4.5 km");
  });
});

describe("Inspector Drawer, Route Alternatives, Transport Modes & Transfer Recommendations", () => {
  it("renders Facility Details, Donors & Route Details, and Compare Alternatives panels accurately", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const demoA = payload.facilities.find((f) => f.facility.code === "DEMO-A")!;
    const epiShortage = payload.shortages.find(
      (s) => s.scenarioCode === "SCN-05-DEADLINE-FAILURE",
    )!;
    const demoB = epiShortage.candidates.find((c) => c.donorCode === "DEMO-B")!;

    // 1. Facility Details Tab
    const facHtml = renderToStaticMarkup(
      React.createElement(MapEntityInspectorDrawer, {
        activeTab: "facility",
        onTabChange: () => {},
        selectedFacility: demoA,
        shortagesForFacility: payload.shortages.filter(
          (s) => s.recipientCode === "DEMO-A",
        ),
        allShortages: payload.shortages,
        selectedShortage: epiShortage,
        selectedDonor: demoB,
        selectedTransportProfileKey: demoB.transportProfileKey,
        transportProfiles: payload.transportProfiles,
        activeTransfersForFacility: payload.activeTransfers.filter(
          (t) => t.recipientCode === "DEMO-A",
        ),
        adHocCorridor: null,
        scope: ADMIN_SCOPE,
        withShellParams: (href) => href,
        onSelectShortage: () => {},
        onSelectDonor: () => {},
        onChangeTransportProfile: () => {},
        onOpenRecommendation: () => {},
      }),
    );
    expect(facHtml).toContain("facility-details-panel");
    expect(facHtml).toContain("23.2599° N, 77.4126° E");
    expect(facHtml).toContain("Select Shortage Recipient &amp; Find Donors");
    expect(facHtml).toContain("TRF-RESERVED-01");

    // 2. Donors & Route Tab (including eligible DEMO-B and LATE DEMO-I)
    const donorsHtml = renderToStaticMarkup(
      React.createElement(MapEntityInspectorDrawer, {
        activeTab: "donors",
        onTabChange: () => {},
        selectedFacility: demoA,
        shortagesForFacility: [],
        allShortages: payload.shortages,
        selectedShortage: epiShortage,
        selectedDonor: demoB,
        selectedTransportProfileKey: demoB.transportProfileKey,
        transportProfiles: payload.transportProfiles,
        activeTransfersForFacility: [],
        adHocCorridor: null,
        scope: ADMIN_SCOPE,
        withShellParams: (href) => href,
        onSelectShortage: () => {},
        onSelectDonor: () => {},
        onChangeTransportProfile: () => {},
        onOpenRecommendation: () => {},
      }),
    );
    expect(donorsHtml).toContain("donors-and-route-panel");
    expect(donorsHtml).toContain("Eligible Donor Facilities (1)");
    expect(donorsHtml).toContain("DEADLINE_MISSED");
    expect(donorsHtml).toContain("4.5 km");
    expect(donorsHtml).toContain("1h 39m Total ETA");
    expect(donorsHtml).toContain("₹281.00");
    expect(donorsHtml).toContain("Open Transfer Recommendation");

    // 3. Compare Alternatives Tab
    const altHtml = renderToStaticMarkup(
      React.createElement(MapEntityInspectorDrawer, {
        activeTab: "alternatives",
        onTabChange: () => {},
        selectedFacility: demoA,
        shortagesForFacility: [],
        allShortages: payload.shortages,
        selectedShortage: epiShortage,
        selectedDonor: demoB,
        selectedTransportProfileKey: demoB.transportProfileKey,
        transportProfiles: payload.transportProfiles,
        activeTransfersForFacility: [],
        adHocCorridor: null,
        scope: ADMIN_SCOPE,
        withShellParams: (href) => href,
        onSelectShortage: () => {},
        onSelectDonor: () => {},
        onChangeTransportProfile: () => {},
        onOpenRecommendation: () => {},
      }),
    );
    expect(altHtml).toContain("compare-alternatives-panel");
    expect(altHtml).toContain("Top Ranked");
    expect(altHtml).toContain("Fastest On-Time");
    expect(altHtml).toContain("Lowest Cost");
    expect(altHtml).toContain("Synthetic Regional Heavy Ambient Truck");
  });

  it("enforces cold-chain hard constraints and builds alternative transport profile comparisons", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const insulinShortage = payload.shortages.find(
      (s) => s.scenarioCode === "SCN-04-SAFETY-STOCK-CONSTRAINED",
    )!;
    const coldDonor = insulinShortage.candidates.find(
      (c) => c.donorCode === "DEMO-D",
    )!;
    const ambientProfile = payload.transportProfiles.find(
      (p) => p.key === "ambient-van",
    )!;
    const expressColdProfile = payload.transportProfiles.find(
      (p) => p.key === "express-cold-courier",
    )!;

    const invalidAmbientVariant = buildProfileVariantForCandidate({
      shortage: insulinShortage,
      donorCandidate: coldDonor,
      profile: ambientProfile,
    });
    expect(invalidAmbientVariant.candidate.feasible).toBe(false);
    expect(invalidAmbientVariant.coldChainCompatible).toBe(false);
    expect(invalidAmbientVariant.candidate.rejectionCodes).toContain(
      "COLD_CHAIN_VEHICLE_UNSUPPORTED",
    );

    const validExpressVariant = buildProfileVariantForCandidate({
      shortage: insulinShortage,
      donorCandidate: coldDonor,
      profile: expressColdProfile,
    });
    expect(validExpressVariant.candidate.feasible).toBe(true);
    expect(validExpressVariant.coldChainCompatible).toBe(true);
    expect(validExpressVariant.candidate.transport.totalEtaMinutes).toBeLessThan(
      coldDonor.candidate.transport.totalEtaMinutes!,
    );

    const comparisonRows = buildAlternativeComparisonRows({
      shortage: insulinShortage,
      transportProfiles: payload.transportProfiles,
      selectedCandidate: coldDonor,
    });
    expect(comparisonRows.some((r) => r.isFastestOnTime)).toBe(true);
    expect(comparisonRows.some((r) => r.isLowestCost)).toBe(true);
  });

  it("renders TransferRecommendationDialog and enforces role/scope draft permission check", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const flagship = payload.shortages[0];
    const demoBCand = flagship.candidates[0];

    expect(
      canActorDraftTransfer(
        ADMIN_SCOPE,
        demoBCand.candidate.donorFacility.id,
        flagship.recommendation.recipientFacilityId,
      ),
    ).toBe(true);

    const auditorScope: LogisticsMapActorScope = {
      userId: "auditor-1",
      roles: ["AUDITOR"],
      facilityIds: [flagship.recommendation.recipientFacilityId],
      isAdmin: false,
      scenarioAsOf: LOGISTICS_SCENARIO_AS_OF,
    };
    expect(
      canActorDraftTransfer(
        auditorScope,
        demoBCand.candidate.donorFacility.id,
        flagship.recommendation.recipientFacilityId,
      ),
    ).toBe(false);

    const adminDialogHtml = renderToStaticMarkup(
      React.createElement(TransferRecommendationDialog, {
        shortage: flagship,
        donorCandidate: demoBCand,
        scope: ADMIN_SCOPE,
        withShellParams: (h) => h,
        onClose: () => {},
      }),
    );
    expect(adminDialogHtml).toContain("Transfer Recommendation Summary");
    expect(adminDialogHtml).toContain("DEMO-1-0");
    expect(adminDialogHtml).toContain("Open Redistribution Centre");
    expect(adminDialogHtml).toContain("Draft Transfer Request");
    expect(adminDialogHtml).toContain("/transfers/new");
    expect(adminDialogHtml).not.toContain("/logistics/transport");
    expect(adminDialogHtml).not.toContain("Transport Comparison");

    const auditorDialogHtml = renderToStaticMarkup(
      React.createElement(TransferRecommendationDialog, {
        shortage: flagship,
        donorCandidate: demoBCand,
        scope: auditorScope,
        withShellParams: (h) => h,
        onClose: () => {},
      }),
    );
    expect(auditorDialogHtml).toContain("does not authorize initiating transfer proposals");
  });

  it("filters facilities accurately by severity, cold-chain, and search query", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });

    const criticalOnly = filterMapFacilities(
      payload.facilities,
      {
        severity: "CRITICAL_IMMINENT",
        coldChainOnly: false,
        feasibleDonorsOnly: false,
        searchQuery: "",
      },
      null,
    );
    expect(criticalOnly.map((f) => f.facility.code).sort()).toEqual([
      "DEMO-A",
      "DEMO-F",
    ]);

    const coldChainOnly = filterMapFacilities(
      payload.facilities,
      {
        severity: "ALL",
        coldChainOnly: true,
        feasibleDonorsOnly: false,
        searchQuery: "",
      },
      null,
    );
    expect(coldChainOnly.every((f) => f.hasColdChain)).toBe(true);
    expect(coldChainOnly.some((f) => f.facility.code === "DEMO-F")).toBe(false);

    const searchEmpty = filterMapFacilities(
      payload.facilities,
      {
        severity: "ALL",
        coldChainOnly: false,
        feasibleDonorsOnly: false,
        searchQuery: "NON_EXISTENT_HOSPITAL",
      },
      null,
    );
    expect(searchEmpty).toHaveLength(0);
  });
});

describe("Logistics Backend Integration Adapter & Provenance Guarantees", () => {
  it("propagates 401/403 authorization failures without falling back to mock data", async () => {
    const fetch403 = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "FORBIDDEN",
            message: "Facility scope rejected.",
            requestId: "req-map-403",
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(
      fetchLogisticsNetworkSnapshot({ previewFixtures: true,
        scope: ADMIN_SCOPE,
        fetchImpl: fetch403 as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(LogisticsApiError);
  });

  it("falls back cleanly to deterministic simulated fixtures on 404/501 and merges 200 live recommendations", async () => {
    const fetch404 = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));

    const fallbackRes = await fetchLogisticsNetworkSnapshot({ previewFixtures: true,
      scope: ADMIN_SCOPE,
      fetchImpl: fetch404 as unknown as typeof fetch,
    });
    expect(fallbackRes.dataSource).toBe("simulated_fallback");
    expect(fallbackRes.routingHealth).toBe("SIMULATED_FALLBACK");

    const liveRec = {
      ...fallbackRes.shortages[0].recommendation,
      candidates: fallbackRes.shortages[0].candidates.map((c) => ({
        ...c.candidate,
        route: {
          ...c.candidate.route,
          source: "OSRM",
        },
      })),
    };

    const fetch200 = vi.fn().mockImplementation((url: string) => {
      if (url.includes("recommendations")) {
        return Promise.resolve(
          new Response(JSON.stringify({ data: [liveRec] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    const liveRes = await fetchLogisticsNetworkSnapshot({ previewFixtures: true,
      scope: ADMIN_SCOPE,
      fetchImpl: fetch200 as unknown as typeof fetch,
    });
    expect(liveRes.dataSource).toBe("api");
    expect(liveRes.routingHealth).toBe("OSRM_LIVE");
    expect(liveRes.shortages[0].provenance).toBe("ESTIMATED");
  });

  it("never substitutes straight-line Haversine distance for missing road distance", async () => {
    const origin = FALLBACK_LOGISTICS_FACILITIES.find(
      (f) => f.code === "DEMO-G",
    )!;
    const dest = FALLBACK_LOGISTICS_FACILITIES.find(
      (f) => f.code === "DEMO-I",
    )!;

    const fetch404 = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));

    const corridor = await evaluateCorridorRoute({ previewFixtures: true,
      origin,
      destination: dest,
      fetchImpl: fetch404 as unknown as typeof fetch,
    });

    expect(corridor.source).toBe("UNAVAILABLE");
    expect(corridor.roadDistanceKm).toBeNull();
    expect(corridor.travelDurationMinutes).toBeNull();
    expect(corridor.straightLineDistanceKm).toBeGreaterThan(400);
    expect(
      computeHaversineKm(
        origin.latitude!,
        origin.longitude!,
        dest.latitude!,
        dest.longitude!,
      ),
    ).toBe(corridor.straightLineDistanceKm);
    expect(computeDetourRatio(null, corridor.straightLineDistanceKm)).toBeNull();
  });

  it("applies adapter preview modes cleanly to distinguish provider, simulated, and unavailable routes", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const flagship = payload.shortages[0];

    const providerPreview = applyAdapterPreviewMode(
      flagship,
      "MOCK_PROVIDER_COMPARISON",
    );
    expect(providerPreview.provenance).toBe("ESTIMATED");
    expect(providerPreview.candidates[0].candidate.route.source).toBe("OSRM");

    const unavailablePreview = applyAdapterPreviewMode(
      flagship,
      "PROVIDER_UNAVAILABLE",
    );
    expect(unavailablePreview.candidates[0].candidate.route.source).toBe(
      "UNAVAILABLE",
    );
    expect(
      unavailablePreview.candidates[0].candidate.route.roadDistanceKm,
    ).toBeNull();
    expect(
      unavailablePreview.candidates[0].candidate.transport.feasibility,
    ).toBe("UNKNOWN");
    expect(
      unavailablePreview.candidates[0].candidate.cost.totalCostMinor,
    ).toBeNull();
  });

  it("renders NetworkListView with missing-coordinate warnings and LogisticsMapWorkspace end-to-end", () => {
    const payload = buildScopedLogisticsNetworkFallback({ scope: ADMIN_SCOPE });
    const facilitiesWithMissing = [
      ...payload.facilities,
      ...buildMapFacilityNodes(
        [
          {
            id: "missing-coord-1",
            code: "DEMO-Z",
            name: "Synthetic Unpinned Clinic",
            type: "CLINIC",
            status: "ACTIVE",
            latitude: null,
            longitude: null,
            address: null,
            storageCapabilities: ["AMBIENT"],
          },
        ],
        ADMIN_SCOPE,
      ),
    ];

    const listHtml = renderToStaticMarkup(
      React.createElement(NetworkListView, {
        facilities: facilitiesWithMissing,
        shortages: payload.shortages,
        activeTransfers: payload.activeTransfers,
        selectedFacilityId: payload.facilities[0].facility.id,
        selectedShortage: payload.shortages[0],
        selectedDonor: payload.shortages[0].candidates[0],
        onSelectFacility: () => {},
        onSelectShortage: () => {},
        onSelectDonor: () => {},
        onSwitchToMapView: () => {},
        onOpenRecommendation: () => {},
      }),
    );

    expect(listHtml).toContain("Coordinates Missing");
    expect(listHtml).toContain("DEMO-Z");
    expect(listHtml).toContain("TRF-IN-TRANSIT-01");
    expect(listHtml).toContain("Open Transfer Recommendation");

    const workspaceHtml = renderWithShell(
      React.createElement(LogisticsMapWorkspace, {
        initialFacilities: FALLBACK_LOGISTICS_FACILITIES,
        actorScope: ADMIN_SCOPE,
        testLeafletRuntime: createSpyLeafletRuntime().L,
      }),
    );
    expect(workspaceHtml).toContain("logistics-map-workspace");
    expect(workspaceHtml).toContain("Map Legend &amp; Provenance");
    expect(workspaceHtml).toContain("Layers &amp; Filters");
    expect(workspaceHtml).toContain("Point-to-Point Route Probe");
  });
});
