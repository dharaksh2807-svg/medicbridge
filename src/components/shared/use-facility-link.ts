"use client";

import { useCallback } from "react";
import { withFacilityScope } from "@/lib/facility-url";

export function useFacilityLink(facilityId: string | null | undefined) {
  return useCallback(
    (href: string) => withFacilityScope(href, facilityId),
    [facilityId],
  );
}
