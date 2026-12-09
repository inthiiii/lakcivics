"use client";

import { CalendarRange } from "lucide-react";
import { useEffect, useState } from "react";
import { api, DISTRICTS } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Day = { date: string; weekday: number; expected: number; level: "busy" | "normal" | "quiet" };
type Forecast = { district: string; suppressed: boolean; k_min: number; basis_events?: number; trend?: number; days: Day[] };

/** Next 7 days of expected check volume for one district, from anonymous check events. */
export function LoadForecast() {
  const { t, lang } = useI18n();
  const [district, setDistrict] = useState("Colombo");
  const [data, setData] = useState<Forecast | null>(null);

  useEffect(() => {
    let live = true;
    api<Forecast>(`/officer/forecast?district=${encodeURIComponent(district)}`)
      .then((d) => live && setData(d))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [district]);

  const max = Math.max(1, ...(data?.days ?? []).map((d) => d.expected));
  const dayName = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "si" ? "si-LK" : "ta-LK", { weekday: "short" });
  const dayNum = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "si" ? "si-LK" : "ta-LK", { day: "numeric", month: "short" });

  return (
    <section aria-labelledby="fc-title" className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="fc-title" className="flex items-center gap-2 text-lg font-semibold">
          <CalendarRange className="size-5 text-brand" aria-hidden />
          {t("fc.title")}
        </h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("fc.district")}</span>
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="h-9 rounded-lg border bg-card px-2 text-sm text-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {DISTRICTS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("fc.sub")}</p>

      {!data ? (
        <div className="mt-4 h-40 animate-pulse rounded-xl bg-muted" />
      ) : data.suppressed ? (
        <p className="mt-4 rounded-xl bg-surface p-4 text-sm text-muted-foreground">{t("fc.suppressed").replace("{k}", String(data.k_min))}</p>
      ) : (
        <>
          <ol className="mt-4 grid grid-cols-7 items-end gap-2" aria-label={t("fc.title")}>
            {data.days.map((d) => {
              const date = new Date(`${d.date}T00:00:00`);
              return (
                <li key={d.date} className="flex flex-col items-center gap-1.5">
                  <span className="text-xs font-semibold tabular-nums text-ink">{d.expected}</span>
                  <span className="flex h-28 w-full items-end rounded-lg bg-muted/60">
                    <span
                      className={cn(
                        "w-full rounded-lg",
                        d.level === "busy" ? "bg-danger" : d.level === "quiet" ? "bg-success/60" : "bg-brand/70",
                      )}
                      style={{ height: `${Math.max(4, (d.expected / max) * 100)}%` }}
                    />
                  </span>
                  <span className="text-xs font-medium text-ink">{dayName.format(date)}</span>
                  <span className="text-[0.7rem] text-muted-foreground">{dayNum.format(date)}</span>
                  <span className="sr-only">{t(`fc.${d.level}`)}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-danger" aria-hidden />
              {t("fc.busy")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-brand/70" aria-hidden />
              {t("fc.normal")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-success/60" aria-hidden />
              {t("fc.quiet")}
            </span>
            <span>
              · {t("fc.basis").replace("{n}", String(data.basis_events)).replace("{x}", String(data.trend))}
            </span>
          </p>
        </>
      )}
    </section>
  );
}
