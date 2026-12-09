"use client";

import { Clock, Receipt, Route, Wallet } from "lucide-react";
import { rupees, type Estimate } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { pick } from "@/lib/services";
import { cn } from "@/lib/utils";

/** Fees, travel and time for a service or a whole journey. Figures are DRAFT and say so. */
export function EstimateCard({ estimate, className, title }: { estimate: Estimate; className?: string; title?: string }) {
  const { t, lang } = useI18n();
  const journey = estimate.trips !== undefined;
  return (
    <section className={cn("rounded-2xl border bg-card p-5", className)}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Wallet className="size-5 text-brand" aria-hidden />
        {title ?? t("est.title")}
      </h2>
      {journey && (
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Tile icon={Route} label={t("est.trips")} value={String(estimate.trips)} />
          <Tile icon={Clock} label={t("est.hours")} value={`~${estimate.hours} h`} />
          <Tile icon={Wallet} label={t("est.total")} value={rupees(estimate.total_cost ?? estimate.fee_total)} />
        </dl>
      )}
      <ul className="mt-4 space-y-1.5 text-sm">
        {estimate.fees.map((f) => (
          <li key={f.label.en} className="flex items-baseline justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Receipt className="size-3.5" aria-hidden />
              {pick(f.label, lang)}
            </span>
            <span className="font-medium tabular-nums">{rupees(f.amount)}</span>
          </li>
        ))}
        {journey && (estimate.travel_cost ?? 0) > 0 && (
          <li className="flex items-baseline justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Route className="size-3.5" aria-hidden />
              {t("est.travel")} · {estimate.travel_km} km
            </span>
            <span className="font-medium tabular-nums">{rupees(estimate.travel_cost ?? 0)}</span>
          </li>
        )}
      </ul>
      {estimate.fee_note && <p className="mt-2 text-xs text-muted-foreground">{pick(estimate.fee_note, lang)}</p>}
      {estimate.processing && (
        <p className="mt-3 text-sm">
          <span className="text-muted-foreground">{t("est.processing")}: </span>
          {pick(estimate.processing, lang)}
        </p>
      )}
      <p className="mt-3 rounded-lg bg-review-container/40 px-3 py-2 text-xs text-review-on">
        {t("est.draft")}
        {journey && estimate.assumptions ? ` ${t("est.travelNote")} Rs ${estimate.assumptions.travel_rs_per_km}/km.` : ""}
      </p>
    </section>
  );
}

function Tile({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface px-2 py-3">
      <Icon className="mx-auto size-4 text-brand" aria-hidden />
      <dd className="mt-1 font-semibold tabular-nums text-ink">{value}</dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}
