"use client";

import { Clock, Route, ThumbsUp, Wallet, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { rupees } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";

type Impact = {
  window_days: number;
  trips_avoided: number;
  hours_saved: number;
  rupees_saved: number;
  assumptions: { hours_per_trip: number; rupees_per_trip: number };
  weekly_trips_avoided: number[];
  fixed_before_visit: number;
  by_service: { service: string; name: string; trips_avoided: number }[];
  feedback_right_share: number | null;
};

/** Problems caught before a visit, as trips, hours and rupees, with the assumptions shown. */
export function ImpactPanel() {
  const { t } = useI18n();
  const [data, setData] = useState<Impact | null>(null);
  useEffect(() => {
    api<Impact>("/officer/impact").then(setData).catch(() => setData(null));
  }, []);
  if (!data) return <div className="h-56 animate-pulse rounded-3xl bg-muted" />;

  const max = Math.max(1, ...data.weekly_trips_avoided);
  const serviceMax = Math.max(1, ...data.by_service.map((s) => s.trips_avoided));
  const tiles = [
    { icon: Route, label: t("imp.trips"), value: data.trips_avoided.toLocaleString() },
    { icon: Clock, label: t("imp.hours"), value: data.hours_saved.toLocaleString() },
    {
      icon: Wallet,
      label: t("imp.rupees"),
      value: `Rs ${new Intl.NumberFormat("en-LK", { notation: "compact", maximumFractionDigits: 2 }).format(data.rupees_saved)}`,
    },
    {
      icon: ThumbsUp,
      label: t("imp.right"),
      value: data.feedback_right_share === null ? "—" : `${Math.round(data.feedback_right_share * 100)}%`,
    },
  ];

  return (
    <section className="relative overflow-hidden rounded-3xl bg-ink p-6 text-white md:p-8">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[#1E8E5A] opacity-40 blur-3xl" />
      <div className="relative">
        <h2 className="text-xl font-semibold text-white">{t("imp.title")}</h2>
        <p className="mt-0.5 text-sm text-[#B9C8DE]">{t("imp.sub")}</p>
        <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(({ icon: Icon, label, value }) => (
            <div key={label} className="rounded-2xl bg-white/8 p-4 ring-1 ring-white/10">
              <Icon className="size-4 text-[#81C995]" aria-hidden />
              <dd className="mt-2 text-2xl font-semibold tabular-nums text-white md:text-3xl">{value}</dd>
              <dt className="text-xs text-[#B9C8DE]">{label}</dt>
            </div>
          ))}
        </dl>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-sm text-[#DCE6F5]">{t("imp.weekly")}</p>
            <div className="mt-3 flex h-28 items-end gap-3" role="img" aria-label={`${t("imp.weekly")}: ${data.weekly_trips_avoided.join(", ")}`}>
              {data.weekly_trips_avoided.map((n, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-xs tabular-nums text-[#DCE6F5]">{n}</span>
                  <span className="w-full rounded-t-md bg-[#81C995]" style={{ height: `${(n / max) * 80}px` }} />
                  <span className="text-[0.7rem] text-[#9FB3CF]">W{i + 1}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm text-[#DCE6F5]">{t("imp.byService")}</p>
            <ul className="mt-3 space-y-2">
              {data.by_service.map((s) => (
                <li key={s.service} className="text-sm">
                  <div className="flex justify-between text-[#DCE6F5]">
                    <span>{s.name}</span>
                    <span className="tabular-nums">{s.trips_avoided}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-[#8AB4F8]" style={{ width: `${(s.trips_avoided / serviceMax) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="mt-5 flex items-start gap-2 text-sm text-[#DCE6F5]">
          <Wrench className="mt-0.5 size-4 shrink-0 text-[#FDD663]" aria-hidden />
          <span>
            <span className="font-semibold text-white">{data.fixed_before_visit}</span> {t("imp.fixedSub")}
          </span>
        </p>
        <p className="mt-3 text-xs text-[#9FB3CF]">
          {t("imp.assume")} {data.assumptions.hours_per_trip} h, {rupees(data.assumptions.rupees_per_trip)} {t("imp.perTrip")}. {t("of.demoData")}
        </p>
      </div>
    </section>
  );
}
