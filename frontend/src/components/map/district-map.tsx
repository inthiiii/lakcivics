"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import Map, { Marker, NavigationControl } from "react-map-gl/maplibre";
import { useI18n } from "@/lib/i18n";
import type { DistrictStat } from "@/lib/officer";
import { cn } from "@/lib/utils";

setWorkerUrl("/maplibre-gl-worker.mjs");
const STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Friction by district: circle area follows the number of failed checks. Small counts stay hidden. */
export function DistrictMap({
  districts,
  ruleTitles,
  className,
}: {
  districts: DistrictStat[];
  ruleTitles: Record<string, string>;
  className?: string;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<string | null>(null);
  const max = useMemo(() => Math.max(1, ...districts.map((d) => d.events ?? 0)), [districts]);
  const current = districts.find((d) => d.district === selected);

  return (
    <div className={cn("relative overflow-hidden rounded-2xl border bg-muted", className)}>
      <Map
        initialViewState={{ bounds: [[79.45, 5.85], [82.0, 9.9]], fitBoundsOptions: { padding: 24 } }}
        mapStyle={STYLE}
        style={{ width: "100%", height: "100%" }}
        attributionControl={{ compact: true }}
        cooperativeGestures
      >
        <NavigationControl position="top-right" showCompass={false} />
        {districts.map((d) => {
          const shown = d.events !== null;
          const size = shown ? 18 + 46 * Math.sqrt((d.events as number) / max) : 10;
          return (
            <Marker key={d.district} longitude={d.lng} latitude={d.lat} anchor="center">
              <button
                type="button"
                onClick={() => setSelected(d.district)}
                aria-label={`${d.district}: ${shown ? `${d.events} ${t("of.events")}` : t("of.fewer")}`}
                title={d.district}
                style={{ width: size, height: size }}
                className={cn(
                  "flex items-center justify-center rounded-full border-2 text-[11px] font-semibold text-white shadow-md transition-transform hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
                  !shown && "border-white bg-muted-foreground/50",
                  shown && "border-white/90 bg-brand/70",
                  selected === d.district && "ring-3 ring-ink",
                )}
              >
                {shown && size > 30 ? d.events : ""}
              </button>
            </Marker>
          );
        })}
      </Map>

      {current && (
        <div className="glass absolute bottom-3 left-3 w-64 rounded-2xl p-4 shadow-lg">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="absolute top-2 right-2 rounded-full p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close"
          >
            <X className="size-4" aria-hidden />
          </button>
          <p className="font-semibold text-ink">{current.district}</p>
          {current.events === null ? (
            <p className="mt-1 text-sm text-muted-foreground">{t("of.fewer")} {t("of.events")}</p>
          ) : (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("of.events")}</dt>
                <dd className="font-medium tabular-nums">{current.events}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("rp.blockers")}</dt>
                <dd className="font-medium tabular-nums">{current.blockers ?? t("of.fewer")}</dd>
              </div>
              {current.top_rule && (
                <div className="border-t pt-2">
                  <dt className="text-xs text-muted-foreground">{t("of.topRules")}</dt>
                  <dd className="mt-0.5 font-medium text-ink">{ruleTitles[current.top_rule] ?? current.top_rule}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
