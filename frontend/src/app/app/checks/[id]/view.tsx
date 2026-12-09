"use client";

import { ArrowLeft, ChevronDown, Cpu, Globe, MapPin, RotateCcw, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { modelLabel } from "@/components/preflight/run-progress";
import { OUTCOME_STYLE, ReadinessRing, StatusChip } from "@/components/preflight/status";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { CheckDetail, Outcome } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const JourneyMap = dynamic(() => import("@/components/map/journey-map").then((m) => m.JourneyMap), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-2xl bg-muted" />,
});

const ORDER: Record<Outcome, number> = { blocker: 0, review: 1, unknown: 2, ready: 3 };

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const router = useRouter();
  const [check, setCheck] = useState<CheckDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    api<CheckDetail>(`/checks/${id}`)
      .then(setCheck)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  async function remove() {
    try {
      await api<void>(`/checks/${id}`, { method: "DELETE" });
      toast.success(t("rp.deleted"));
      router.replace("/app/checks");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-lg font-medium">{t("rp.notFound")}</p>
        <Link href="/app/checks" className={cn(buttonVariants({ variant: "outline" }), "mt-6")}>
          <ArrowLeft aria-hidden />
          {t("cl.title")}
        </Link>
      </div>
    );
  }
  if (!check) return <div className="h-96 animate-pulse rounded-3xl bg-muted" aria-label={t("common.loading")} />;

  const { report, rules, stops, trace } = check;
  const ruleById = new Map(rules.map((r) => [r.id, r]));
  const checks = [...report.checks].sort((a, b) => ORDER[a.result] - ORDER[b.result]);
  const counts = { blocker: check.blockers, review: check.reviews };
  const stopByOrder = new Map(stops.map((s) => [s.order, s]));
  const hasPins = stops.some((s) => s.lat !== null);

  return (
    <div className="space-y-8">
      <Link href="/app/checks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {t("cl.title")}
      </Link>

      {/* Summary */}
      <section className="relative overflow-hidden rounded-3xl bg-ink p-6 text-white md:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[#1A66D9] opacity-40 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <ReadinessRing value={report.readiness} onDark />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-[#B9C8DE]">
              {t("rp.title")} · {check.district}
            </p>
            <p className="mt-2 text-lg leading-relaxed text-white md:text-xl">{report.summary}</p>
          </div>
        </div>
        <dl className="relative mt-6 grid grid-cols-3 gap-3">
          <Stat label={t("rp.blockers")} value={counts.blocker} tone={counts.blocker ? "danger" : "ok"} />
          <Stat label={t("rp.reviews")} value={counts.review} tone={counts.review ? "review" : "ok"} />
          <Stat label={t("rp.trips")} value={report.trips_needed} tone="neutral" />
        </dl>
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Checks */}
        <section>
          <h2 className="text-xl font-semibold">{t("rp.checks")}</h2>
          <ul className="mt-4 space-y-2.5">
            {checks.map((c) => {
              const rule = ruleById.get(c.rule_id);
              const Icon = OUTCOME_STYLE[c.result].icon;
              return (
                <li key={c.rule_id}>
                  <details className="group rounded-2xl border bg-card open:shadow-sm" open={c.result === "blocker"}>
                    <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
                      <Icon className={cn("mt-0.5 size-5 shrink-0", OUTCOME_STYLE[c.result].dot)} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink">{rule?.title ?? c.rule_id}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">{c.reason}</p>
                      </div>
                      <StatusChip outcome={c.result} className="shrink-0" />
                      <ChevronDown className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="space-y-3 border-t px-4 py-3 pl-12 text-sm">
                      {c.evidence.length > 0 && (
                        <div>
                          <p className="font-medium text-ink">{t("rp.evidence")}</p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                            {c.evidence.map((e, i) => (
                              <li key={i}>{e}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {rule && (
                        <div className="rounded-xl bg-surface p-3">
                          <p className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                            {t("rp.source")} · {rule.id} v{rule.version}
                          </p>
                          <blockquote className="mt-1 text-ink">{rule.excerpt.replace(/^DRAFT:\s*/, "")}</blockquote>
                          {rule.status === "draft" && <p className="mt-2 text-xs text-review-on">{t("rp.draft")}</p>}
                        </div>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>

          {report.unknowns.length > 0 && (
            <div className="mt-6 rounded-2xl border bg-unknown-container/50 p-4 text-sm">
              <p className="font-medium text-unknown-on">{t("rp.unknowns")}</p>
              <ul className="mt-1 list-disc pl-5 text-unknown-on">
                {report.unknowns.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Journey */}
        <section className="lg:sticky lg:top-24 lg:self-start">
          <h2 className="text-xl font-semibold">{t("rp.journey")}</h2>
          {report.journey.length === 0 ? (
            <p className="mt-4 rounded-2xl border bg-success-container/50 p-6 text-success-on">{t("rp.journeyNone")}</p>
          ) : (
            <>
              {hasPins && (
                <>
                  <JourneyMap stops={stops} active={active} onSelect={setActive} className="mt-4 h-72 md:h-80" />
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="size-3.5" aria-hidden />
                    {t("rp.mapNote")}
                  </p>
                </>
              )}
              <ol className="mt-4 space-y-2">
                {report.journey.map((step) => {
                  const stop = stopByOrder.get(step.order);
                  const online = step.office_type === "online";
                  return (
                    <li key={step.order}>
                      <button
                        type="button"
                        onClick={() => setActive(step.order)}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-2xl border bg-card p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                          active === step.order ? "border-brand bg-brand-container/40" : "hover:bg-muted/60",
                        )}
                      >
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white">
                          {step.order}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-ink">{step.action}</span>
                          <span className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                            {online ? <Globe className="size-3.5" aria-hidden /> : <MapPin className="size-3.5" aria-hidden />}
                            {online ? t("rp.online") : (stop?.name ?? t(`office.${step.office_type}`))}
                            {stop?.distance_km ? ` · ~${stop.distance_km} km` : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </section>
      </div>

      {/* Trace */}
      <details className="group rounded-2xl border bg-card">
        <summary className="flex cursor-pointer list-none items-center gap-3 p-5 [&::-webkit-details-marker]:hidden">
          <Cpu className="size-5 text-ai" aria-hidden />
          <span className="flex-1">
            <span className="block font-medium text-ink">{t("rp.how")}</span>
            <span className="block text-sm text-muted-foreground">{t("rp.howSub")}</span>
          </span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="overflow-x-auto border-t">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2 font-medium">Agent</th>
                <th className="px-3 py-2 font-medium">Model</th>
                <th className="px-3 py-2 text-right font-medium">Time</th>
                <th className="px-3 py-2 text-right font-medium">Tokens</th>
                <th className="px-5 py-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {trace.map((s) => (
                <tr key={s.agent} className="border-t">
                  <td className="px-5 py-2.5 font-mono text-xs">{s.agent}</td>
                  <td className="px-3 py-2.5">{modelLabel(s.model)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{(s.latency_ms / 1000).toFixed(1)} s</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {s.input_tokens + s.output_tokens > 0 ? (s.input_tokens + s.output_tokens).toLocaleString() : "—"}
                  </td>
                  <td className={cn("px-5 py-2.5", s.status === "error" ? "text-danger" : "text-muted-foreground")}>{s.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="text-sm text-muted-foreground">{report.disclaimer}</p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-6">
        <Link href="/app/preflight/new" className={buttonVariants({ size: "xl" })}>
          <RotateCcw aria-hidden />
          {t("rp.again")}
        </Link>
        {confirming ? (
          <div role="alertdialog" aria-label={t("rp.deleteConfirm")} className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{t("rp.deleteConfirm")}</span>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {t("rp.cancel")}
            </Button>
            <Button variant="destructive" onClick={remove}>
              <Trash2 aria-hidden />
              {t("rp.delete")}
            </Button>
          </div>
        ) : (
          <Button variant="ghost" className="text-danger" onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden />
            {t("rp.delete")}
          </Button>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "danger" | "review" | "ok" | "neutral" }) {
  return (
    <div className="rounded-2xl bg-white/8 px-4 py-3 ring-1 ring-white/10">
      <dt className="text-xs text-[#B9C8DE]">{label}</dt>
      <dd
        className={cn(
          "mt-0.5 text-2xl font-semibold tabular-nums",
          tone === "danger" ? "text-[#F6AEA9]" : tone === "review" ? "text-[#FDD663]" : tone === "ok" ? "text-[#81C995]" : "text-white",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
