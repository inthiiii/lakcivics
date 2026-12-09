"use client";

import { AlertOctagon, ArrowRight, Eye, GitCompareArrows, Info, MapPinned } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FeedbackPanel } from "@/components/officer/feedback-panel";
import { ImpactPanel } from "@/components/officer/impact-panel";
import { LoadForecast } from "@/components/officer/load-forecast";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { parseUtc, type AuditRow, type Summary } from "@/lib/officer";
import { cn } from "@/lib/utils";

const DistrictMap = dynamic(() => import("@/components/map/district-map").then((m) => m.DistrictMap), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-2xl bg-muted" />,
});

export default function OfficerDashboard() {
  const { t } = useI18n();
  const [data, setData] = useState<Summary | null>(null);
  const [activity, setActivity] = useState<AuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Summary>("/officer/summary")
      .then(setData)
      .catch((e: Error) => setError(e.message));
    api<AuditRow[]>("/officer/audit?limit=6")
      .then(setActivity)
      .catch(() => setActivity([]));
  }, []);

  const tiles = [
    { label: t("of.blockers7"), value: data?.blockers_7d, icon: AlertOctagon, tone: "bg-danger-container text-danger-on" },
    { label: t("of.reviews7"), value: data?.reviews_7d, icon: Eye, tone: "bg-review-container text-review-on" },
    { label: t("of.openConflicts"), value: data?.open_conflicts, icon: GitCompareArrows, tone: "bg-brand-container text-ink", href: "/officer/conflicts" },
    { label: t("of.districts"), value: data ? `${data.districts_reporting}/25` : undefined, icon: MapPinned, tone: "bg-success-container text-success-on" },
  ];
  const ruleTitles = Object.fromEntries((data?.top_rules ?? []).map((r) => [r.rule_id, r.title]));
  const topMax = Math.max(1, ...(data?.top_rules ?? []).map((r) => r.total));

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div>
        <p className="text-sm text-muted-foreground">{t("of.allDistricts")}</p>
        <h1 className="mt-1 text-3xl font-semibold">{t("nav.dashboard")}</h1>
      </div>

      {error && <p className="rounded-2xl border bg-card p-6 text-danger">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(({ label, value, icon: Icon, tone, href }) => {
          const body = (
            <>
              <span className={cn("flex size-10 items-center justify-center rounded-xl", tone)}>
                <Icon className="size-5" aria-hidden />
              </span>
              <p className="mt-4 text-sm text-muted-foreground">{label}</p>
              <p className="mt-1 text-3xl font-semibold text-ink tabular-nums">{value ?? "—"}</p>
            </>
          );
          return href ? (
            <Link key={label} href={href} className="rounded-2xl border bg-card p-5 transition-colors hover:border-brand/40">
              {body}
            </Link>
          ) : (
            <div key={label} className="rounded-2xl border bg-card p-5">
              {body}
            </div>
          );
        })}
      </div>

      <ImpactPanel />

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <h2 className="text-lg font-semibold">{t("of.map")}</h2>
          <div className="mt-3 h-[30rem]">
            {data ? <DistrictMap districts={data.districts} ruleTitles={ruleTitles} className="h-full" /> : <div className="h-full animate-pulse rounded-2xl bg-muted" />}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t("of.mapNote")}</p>
        </section>

        <section className="lg:col-span-2">
          <h2 className="text-lg font-semibold">{t("of.topRules")}</h2>
          <ol className="mt-3 space-y-2">
            {(data?.top_rules ?? []).map((r) => (
              <li key={r.rule_id} className="rounded-2xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{r.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.rule_id} · v{r.version}
                    </p>
                  </div>
                  <span className="text-lg font-semibold tabular-nums">{r.total}</span>
                </div>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="bg-danger" style={{ width: `${((r.blockers ?? 0) / topMax) * 100}%` }} />
                  <span className="bg-review" style={{ width: `${((r.reviews ?? 0) / topMax) * 100}%` }} />
                </div>
                <p className="mt-1.5 flex gap-3 text-xs text-muted-foreground">
                  {r.blockers !== null && <span>{r.blockers} {t("rp.blockers").toLowerCase()}</span>}
                  {r.reviews !== null && <span>{r.reviews} {t("rp.reviews").toLowerCase()}</span>}
                </p>
              </li>
            ))}
            {!data && [0, 1, 2].map((i) => <li key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
          </ol>
          <Link
            href="/officer/conflicts"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t("of.investigate")} · {t("nav.mirror")}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>
      </div>

      <FeedbackPanel />

      <LoadForecast />

      {activity.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">{t("of.activity")}</h2>
          <ul className="mt-3 divide-y rounded-2xl border bg-card">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5 text-sm">
                <span className="text-xs text-muted-foreground tabular-nums">{parseUtc(a.at).toLocaleString()}</span>
                <span className="font-medium text-ink">{a.actor}</span>
                <span className="font-mono text-xs text-muted-foreground">{a.action}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{a.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {t("of.demoData")}
      </p>
    </div>
  );
}
