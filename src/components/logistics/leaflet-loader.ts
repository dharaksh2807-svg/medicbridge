import type { LeafletGlobal } from "./leaflet-types";

export const LEAFLET_VERSION = "1.9.4";

export const LEAFLET_CDN_SOURCES = [
  {
    name: "unpkg",
    cssUrl: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`,
    jsUrl: `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`,
  },
  {
    name: "jsdelivr",
    cssUrl: `https://cdn.jsdelivr.net/npm/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`,
    jsUrl: `https://cdn.jsdelivr.net/npm/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`,
  },
] as const;

export const BASEMAP_TILE_PROVIDERS = [
  {
    id: "osm-standard",
    label: "OpenStreetMap Standard",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    subdomains: "abc",
  },
  {
    id: "carto-light",
    label: "CARTO Positron (Desaturated Light)",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: "abcd",
  },
] as const;

export class LeafletLoadError extends Error {
  constructor(
    message: string,
    public readonly source?: string,
  ) {
    super(message);
    this.name = "LeafletLoadError";
  }
}

let inFlightLeafletLoad: Promise<LeafletGlobal> | null = null;

function ensureStylesheet(cssUrl: string, sourceName: string): void {
  if (typeof document === "undefined") return;
  const existing = document.querySelector<HTMLLinkElement>(
    `link[data-medibridge-leaflet-css="${sourceName}"]`,
  );
  if (existing) return;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = cssUrl;
  link.crossOrigin = "anonymous";
  link.setAttribute("data-medibridge-leaflet-css", sourceName);
  document.head.appendChild(link);
}

function loadScriptFromUrl(
  jsUrl: string,
  sourceName: string,
  timeoutMs: number,
): Promise<LeafletGlobal> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      reject(new LeafletLoadError("Leaflet requires a browser DOM environment.", sourceName));
      return;
    }

    if (window.L && typeof window.L.map === "function") {
      resolve(window.L);
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[data-medibridge-leaflet-js="${sourceName}"]`,
    );

    const script = existingScript ?? document.createElement("script");
    if (!existingScript) {
      script.src = jsUrl;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.setAttribute("data-medibridge-leaflet-js", sourceName);
    }

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new LeafletLoadError(
          `Timed out loading Leaflet runtime from ${sourceName} after ${timeoutMs}ms.`,
          sourceName,
        ),
      );
    }, timeoutMs);

    const onLoad = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (window.L && typeof window.L.map === "function") {
        resolve(window.L);
      } else {
        reject(
          new LeafletLoadError(
            `Leaflet script loaded from ${sourceName}, but window.L was not initialized.`,
            sourceName,
          ),
        );
      }
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new LeafletLoadError(
          `Failed to load Leaflet runtime script from ${sourceName}.`,
          sourceName,
        ),
      );
    };

    function cleanup() {
      window.clearTimeout(timer);
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    }

    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);

    if (!existingScript) {
      document.head.appendChild(script);
    }
  });
}

export interface LoadLeafletOptions {
  timeoutMs?: number;
}

/**
 * Dynamically loads Leaflet 1.9.4 in browser clients without modifying package.json.
 * Falls back across redundant CDNs and throws LeafletLoadError if offline/blocked
 * so the UI transitions cleanly to the schematic coordinate fallback.
 */
export async function loadLeafletRuntime(
  options: LoadLeafletOptions = {},
): Promise<LeafletGlobal> {
  if (typeof window === "undefined") {
    throw new LeafletLoadError("Leaflet runtime cannot initialize during SSR.");
  }

  if (window.L && typeof window.L.map === "function") {
    return window.L;
  }

  if (inFlightLeafletLoad) {
    return inFlightLeafletLoad;
  }

  const timeoutMs = options.timeoutMs ?? 5000;

  inFlightLeafletLoad = (async () => {
    let lastError: unknown = null;
    for (const source of LEAFLET_CDN_SOURCES) {
      try {
        ensureStylesheet(source.cssUrl, source.name);
        const lib = await loadScriptFromUrl(source.jsUrl, source.name, timeoutMs);
        return lib;
      } catch (err) {
        lastError = err;
      }
    }

    inFlightLeafletLoad = null;
    if (lastError instanceof LeafletLoadError) {
      throw lastError;
    }
    throw new LeafletLoadError(
      "Unable to load Leaflet from configured CDN providers; using schematic map fallback.",
    );
  })();

  return inFlightLeafletLoad;
}

export function resetLeafletLoaderForTests(): void {
  inFlightLeafletLoad = null;
}
