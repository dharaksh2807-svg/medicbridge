/**
 * Typed minimal interface for the Leaflet 1.9.x runtime loaded dynamically in browser.
 * Keeps `package.json` and `package-lock.json` untouched while preserving strict TypeScript safety.
 */

export type LeafletLatLngTuple = [number, number];

export interface LeafletControlOptions {
  position?: "topleft" | "topright" | "bottomleft" | "bottomright";
}

export interface LeafletMapOptions {
  center?: LeafletLatLngTuple;
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  zoomControl?: boolean;
  attributionControl?: boolean;
  preferCanvas?: boolean;
}

export interface LeafletFitBoundsOptions {
  padding?: [number, number];
  paddingTopLeft?: [number, number];
  paddingBottomRight?: [number, number];
  maxZoom?: number;
  animate?: boolean;
}

export interface LeafletTileLayerOptions {
  attribution?: string;
  subdomains?: string | string[];
  maxZoom?: number;
  minZoom?: number;
  crossOrigin?: boolean | string;
}

export interface LeafletDivIconOptions {
  html?: string;
  className?: string;
  iconSize?: [number, number];
  iconAnchor?: [number, number];
  tooltipAnchor?: [number, number];
}

export interface LeafletMarkerOptions {
  icon?: LeafletDivIcon;
  title?: string;
  alt?: string;
  zIndexOffset?: number;
  riseOnHover?: boolean;
  keyboard?: boolean;
}

export interface LeafletPolylineOptions {
  color?: string;
  weight?: number;
  opacity?: number;
  dashArray?: string;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "miter" | "round" | "bevel";
  interactive?: boolean;
}

export interface LeafletTooltipOptions {
  direction?: "top" | "bottom" | "left" | "right" | "center" | "auto";
  offset?: [number, number];
  sticky?: boolean;
  opacity?: number;
  className?: string;
}

export interface LeafletDivIcon {
  options: LeafletDivIconOptions;
}

export interface LeafletEventTarget<T = unknown> {
  on(event: string, handler: (evt: T) => void): this;
  off(event: string, handler?: (evt: T) => void): this;
}

export interface LeafletLayer extends LeafletEventTarget {
  addTo(map: LeafletMap | LeafletLayerGroup): this;
  remove(): this;
}

export interface LeafletTileLayer extends LeafletLayer {
  setUrl?(url: string): this;
}

export interface LeafletLayerGroup extends LeafletLayer {
  clearLayers(): this;
  addLayer(layer: LeafletLayer): this;
  removeLayer(layer: LeafletLayer): this;
}

export interface LeafletMarker extends LeafletLayer {
  bindTooltip(content: string | HTMLElement, options?: LeafletTooltipOptions): this;
  getLatLng(): { lat: number; lng: number };
  setZIndexOffset(offset: number): this;
}

export interface LeafletPolyline extends LeafletLayer {
  bindTooltip(content: string | HTMLElement, options?: LeafletTooltipOptions): this;
  getBounds(): LeafletLatLngBounds;
  bringToFront(): this;
}

export interface LeafletLatLngBounds {
  extend(latlng: LeafletLatLngTuple): this;
  isValid(): boolean;
  pad(bufferRatio: number): LeafletLatLngBounds;
}

export interface LeafletControl {
  addTo(map: LeafletMap): this;
  remove(): this;
}

export interface LeafletMap extends LeafletEventTarget {
  setView(center: LeafletLatLngTuple, zoom: number, options?: { animate?: boolean }): this;
  fitBounds(bounds: LeafletLatLngBounds, options?: LeafletFitBoundsOptions): this;
  invalidateSize(animate?: boolean): this;
  remove(): void;
  getZoom(): number;
  getCenter(): { lat: number; lng: number };
}

export interface LeafletGlobal {
  version?: string;
  map(container: HTMLElement, options?: LeafletMapOptions): LeafletMap;
  tileLayer(urlTemplate: string, options?: LeafletTileLayerOptions): LeafletTileLayer;
  layerGroup(): LeafletLayerGroup;
  divIcon(options: LeafletDivIconOptions): LeafletDivIcon;
  marker(latlng: LeafletLatLngTuple, options?: LeafletMarkerOptions): LeafletMarker;
  polyline(
    latlngs: LeafletLatLngTuple[],
    options?: LeafletPolylineOptions,
  ): LeafletPolyline;
  latLngBounds(latlngs?: LeafletLatLngTuple[]): LeafletLatLngBounds;
  control: {
    zoom(options?: LeafletControlOptions): LeafletControl;
    scale?(options?: LeafletControlOptions & { imperial?: boolean; metric?: boolean }): LeafletControl;
  };
}

declare global {
  interface Window {
    L?: LeafletGlobal;
  }
}
