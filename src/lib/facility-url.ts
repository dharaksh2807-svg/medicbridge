/** Preserve explicit scope and fragments while adding the active facility to internal links. */
export function withFacilityScope(
  href: string,
  facilityId: string | null | undefined,
): string {
  if (!facilityId) return href;
  const hashIndex = href.indexOf("#");
  const fragment = hashIndex < 0 ? "" : href.slice(hashIndex);
  const link = hashIndex < 0 ? href : href.slice(0, hashIndex);
  const queryIndex = link.indexOf("?");
  const pathname = queryIndex < 0 ? link : link.slice(0, queryIndex);
  const params = new URLSearchParams(
    queryIndex < 0 ? "" : link.slice(queryIndex + 1),
  );
  if (params.has("facilityId")) return href;
  params.set("facilityId", facilityId);
  return `${pathname}?${params.toString()}${fragment}`;
}
