"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import { useMemo } from "react";
import Map, { Layer, Marker, NavigationControl, Source } from "react-map-gl/maplibre";
import type { Stop } from "@/lib/checks";
import { cn } from "@/lib/utils";

// Bundlers can't resolve MapLibre's worker, so it's served as a static file (copied on npm install).
setWorkerUrl("/maplibre-gl-worker.mjs");

// OpenFreeMap: free vector tiles, no API key (Google Maps can replace this once there's a Cloud account).
const STYLE = "https://tiles.openfreemap.org/styles/positron";
const SRI_LANKA: [[number, number], [number, number]] = [
  [79.5, 5.85],
  [81.95, 9.9],
];

/** Numbered stops for the citizen's journey, joined in visiting order. */
export function JourneyMap({
  stops,
  active,
  onSelect,
  className,
}: {
  stops: Stop[];
  active?: number | null;
  onSelect?: (order: number) => void;
  className?: string;
}) {
  const placed = useMemo(() => stops.filter((s) => s.lat !== null && s.lng !== null), [stops]);

  // Offices that share a place get one pin listing every step there.
  const pins = useMemo(() => {
    const byPlace = new globalThis.Map<string, { stop: Stop; orders: number[] }>();
    for (const s of placed) {
      const key = `${s.lat},${s.lng}`;
      const pin = byPlace.get(key);
      if (pin) pin.orders.push(s.order);
      else byPlace.set(key, { stop: s, orders: [s.order] });
    }
    return [...byPlace.values()];
  }, [placed]);

  const bounds = useMemo((): [[number, number], [number, number]] => {
    if (placed.length === 0) return SRI_LANKA;
    const lngs = placed.map((s) => s.lng as number);
    const lats = placed.map((s) => s.lat as number);
    const pad = 0.08;
    return [
      [Math.min(...lngs) - pad, Math.min(...lats) - pad],
      [Math.max(...lngs) + pad, Math.max(...lats) + pad],
    ];
  }, [placed]);

  const line = useMemo(
    () => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: placed.map((s) => [s.lng as number, s.lat as number]) },
    }),
    [placed],
  );

  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-muted", className)}>
      <Map
        initialViewState={{ bounds, fitBoundsOptions: { padding: 48, maxZoom: 13 } }}
        mapStyle={STYLE}
        style={{ width: "100%", height: "100%" }}
        attributionControl={{ compact: true }}
        cooperativeGestures
      >
        <NavigationControl position="top-right" showCompass={false} />
        {placed.length > 1 && (
          <Source id="route" type="geojson" data={line}>
            <Layer
              id="route-line"
              type="line"
              paint={{ "line-color": "#1a66d9", "line-width": 3, "line-dasharray": [1.5, 1.5], "line-opacity": 0.8 }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
          </Source>
        )}
        {pins.map(({ stop, orders }) => {
          const isActive = active != null && orders.includes(active);
          return (
            <Marker key={`${stop.lat},${stop.lng}`} longitude={stop.lng as number} latitude={stop.lat as number} anchor="bottom">
              <button
                type="button"
                onClick={() => onSelect?.(orders[0])}
                aria-label={`Step ${orders.join(", ")}: ${stop.name}`}
                title={stop.name}
                className={cn(
                  "flex min-w-9 items-center justify-center rounded-full border-2 border-white px-2 py-1.5 text-sm font-semibold text-white shadow-lg transition-transform",
                  isActive ? "scale-115 bg-ink" : "bg-brand hover:scale-110",
                )}
              >
                {orders.join(" · ")}
              </button>
            </Marker>
          );
        })}
      </Map>
    </div>
  );
}
