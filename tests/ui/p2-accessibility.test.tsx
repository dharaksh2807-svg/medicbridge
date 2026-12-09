// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/navigation/app-sidebar";
import { InventoryEventModal } from "@/components/inventory/inventory-event-modal";
import { ManualRequisitionModal } from "@/components/procurement/manual-requisition-modal";
import type { FacilityDTO, MedicineDTO } from "@/contracts/dto";

const navMocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  setSearchOpen: vi.fn(),
  setMobileNavOpen: vi.fn(),
  toggleSidebarCollapsed: vi.fn(),
  sidebarCollapsed: true,
  mobileNavOpen: false,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navMocks.push, replace: navMocks.replace }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/navigation/shell-context", () => ({
  useShell: () => ({
    user: {
      id: "user-1",
      name: "Admin User",
      email: "admin@demo.medibridge.invalid",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: ["11111111-1111-4111-8111-111111111111"],
      isGlobalScope: true,
    },
    activeRole: "PLATFORM_ADMIN",
    activeFacilityId: null,
    setActiveFacilityId: vi.fn(),
    accessibleFacilities: [],
    selectedFacility: null,
    forecastHorizon: 14,
    setForecastHorizon: vi.fn(),
    resetGlobalFilters: vi.fn(),
    withShellParams: (href: string) => href,
    sidebarCollapsed: navMocks.sidebarCollapsed,
    toggleSidebarCollapsed: navMocks.toggleSidebarCollapsed,
    mobileNavOpen: navMocks.mobileNavOpen,
    setMobileNavOpen: navMocks.setMobileNavOpen,
    searchOpen: false,
    setSearchOpen: navMocks.setSearchOpen,
    notifications: [],
    unreadCount: 0,
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    searchItems: [],
    navBadges: {
      activeTransfers: 3,
      criticalEmergencies: 2,
      stockoutRisks: 4,
      expiringBatches: 1,
    },
    routingHealth: "SIMULATED_FALLBACK",
    customBreadcrumbLabels: {},
    setCustomBreadcrumbLabel: vi.fn(),
  }),
}));

const FAC_ID = "11111111-1111-4111-8111-111111111111";
const MED_ID = "22222222-2222-4222-8222-222222222222";

const FACILITY: FacilityDTO = {
  id: FAC_ID,
  code: "DEMO-A",
  name: "Central Hospital",
  type: "HOSPITAL",
  status: "ACTIVE",
  latitude: 23.25,
  longitude: 77.41,
  address: "Sector 1",
  storageCapabilities: ["AMBIENT"],
};

const MEDICINE: MedicineDTO = {
  id: MED_ID,
  canonicalCode: "SYN-MED-01",
  genericName: "Amoxicillin",
  displayName: "Amoxicillin 500mg",
  strength: "500mg",
  dosageForm: "CAPSULE",
  unitOfMeasure: "CAPSULE",
  category: "ANTIBIOTIC",
  criticality: "HIGH",
  storageRequirements: ["AMBIENT"],
  active: true,
};

function getEnabledTabStops(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  );
}

describe("P2 accessibility — collapsed sidebar labels, dialog focus trap, Escape & focus return", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navMocks.sidebarCollapsed = true;
    navMocks.mobileNavOpen = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("retains meaningful accessible names on collapsed sidebar navigation links including badge counts", () => {
    render(<AppSidebar />);

    const dashboardLinks = screen.getAllByRole("link", {
      name: /Operational Dashboard/i,
    });
    expect(dashboardLinks.length).toBeGreaterThanOrEqual(1);

    const brandLinks = screen.getAllByRole("link", {
      name: /MediBridge Operational Command/i,
    });
    expect(brandLinks.length).toBeGreaterThanOrEqual(1);

    const transfersLinks = screen.getAllByRole("link", {
      name: /Transfers & Tracking/i,
    });
    expect(transfersLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of transfersLinks) {
      expect(link.textContent?.trim()).not.toBe("3 items");
    }
  });

  it("moves initial focus into InventoryEventModal, traps Tab/Shift+Tab, closes on Escape, and restores focus to trigger", () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Launch Event Modal
          </button>
          <InventoryEventModal
            open={open}
            onClose={() => setOpen(false)}
            onSuccess={() => {}}
            facilityId={FAC_ID}
            facilityLabel="DEMO-A — Central Hospital"
            medicines={[MEDICINE]}
            batches={[]}
            defaultMedicineId={MED_ID}
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Launch Event Modal" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const tabStops = getEnabledTabStops(dialog);
    expect(tabStops.length).toBeGreaterThanOrEqual(2);
    const first = tabStops[0];
    const last = tabStops[tabStops.length - 1];

    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("moves initial focus into ManualRequisitionModal, traps Tab, closes on Escape, and restores focus", () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open Requisition
          </button>
          <ManualRequisitionModal
            open={open}
            onClose={() => setOpen(false)}
            scope={{
              userId: "u1",
              roles: ["PLATFORM_ADMIN"],
              facilityIds: [FAC_ID],
              isAdmin: true,
              scenarioAsOf: "2026-12-06T00:00:00.000Z",
            }}
            facilities={[FACILITY]}
            medicines={[MEDICINE]}
            suppliers={[]}
            onCreated={() => {}}
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open Requisition" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const tabStops = getEnabledTabStops(dialog);
    const first = tabStops[0];
    const last = tabStops[tabStops.length - 1];
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
