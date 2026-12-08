"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import { useEffect, useState } from "react";
import Map, { Marker, NavigationControl } from "react-map-gl/maplibre";
import { API_URL } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

setWorkerUrl("/maplibre-gl-worker.mjs");

const STYLE = "https://tiles.openfreemap.org/styles/positron";

type Offices = {
  passport_offices: { name: string; lat: number; lng: number }[];
  district_offices: { district: string; lat: number; lng: number }[];
};

/** Public preview of passport offices and district secretariats (approximate locations). */
export function OfficesMap() {
  const { t } = useI18n();
  const [offices, setOffices] = useState<Offices | null>(null);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/offices`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Offices) => alive && setOffices(d))
      .catch(() => alive && setOffline(true));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="relative h-[420px] overflow-hidden rounded-3xl border bg-muted md:h-[520px]">
      <Map
        initialViewState={{ bounds: [[79.5, 5.85], [81.95, 9.9]], fitBoundsOptions: { padding: 24 } }}
        mapStyle={STYLE}
        scrollZoom={false}
        dragRotate={false}
        attributionControl={{ compact: true }}
        style={{ width: "100%", height: "100%" }}
      >
        <NavigationControl position="bottom-right" showCompass={false} />
        {offices?.district_offices.map((o) => (
          <Marker key={o.district} longitude={o.lng} latitude={o.lat} anchor="center">
            <button
              type="button"
              aria-label={`${t("ld.mapDistrict")}, ${o.district}`}
              onClick={() => setSelected(`${t("ld.mapDistrict")} · ${o.district}`)}
              className="block size-3 rounded-full border-2 border-white bg-ink/70 shadow outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
            />
          </Marker>
        ))}
        {offices?.passport_offices.map((o) => (
          <Marker key={o.name} longitude={o.lng} latitude={o.lat} anchor="center">
            <button
              type="button"
              aria-label={o.name}
              onClick={() => setSelected(o.name)}
              className="block size-5 rounded-full border-[3px] border-white bg-brand shadow-md outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
            />
          </Marker>
        ))}
      </Map>

      <div className="glass absolute top-3 left-3 max-w-[calc(100%-1.5rem)] rounded-2xl px-4 py-3 text-sm shadow-sm">
        <p className="flex items-center gap-2">
          <span className="inline-block size-3.5 rounded-full border-2 border-white bg-brand shadow" aria-hidden />
          {t("ld.mapPassport")}
        </p>
        <p className="mt-1 flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full border-2 border-white bg-ink/70 shadow" aria-hidden />
          {t("ld.mapDistrict")}
        </p>
        {selected && <p className="mt-2 border-t border-ink/10 pt-2 font-medium text-ink">{selected}</p>}
        {offline && <p className="mt-2 max-w-60 text-xs text-muted-foreground">{t("ld.mapOffline")}</p>}
      </div>
    </div>
  );
}
