"use client";

import { ArrowLeft, ArrowRight, ChevronDown, Clock, Cpu, FileSignature, Globe, History, MapPin, Printer, RotateCcw, Trash2, UserRound } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AskReport } from "@/components/preflight/ask-report";
import { EstimateCard } from "@/components/preflight/estimate-card";
import { FeedbackCard } from "@/components/preflight/feedback-card";
import { Closures, formatDay, formatHours } from "@/components/preflight/office-hours";
import { ReadAloud } from "@/components/preflight/read-aloud";
import { modelLabel } from "@/components/preflight/run-progress";
import { ServiceIcon } from "@/components/preflight/service-icon";
import { OUTCOME_STYLE, ReadinessRing, StatusChip } from "@/components/preflight/status";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { loadForm, type CheckDetail, type Outcome } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { pick, useServices } from "@/lib/services";
import { cn } from "@/lib/utils";

const JourneyMap = dynamic(() => import("@/components/map/journey-map").then((m) => m.JourneyMap), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-2xl bg-muted" />,
});

/** Rules about studio photos: link to the photo pre-check. */
const PHOTO_RULES = new Set(["PP-DOC-04", "NIC-PHOTO-01"]);

const ORDER: Record<Outcome, number> = { blocker: 0, review: 1, unknown: 2, ready: 3 };

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useI18n();
  const { services } = useServices();
  const router = useRouter();
  const [check, setCheck] = useState<CheckDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [hasForm, setHasForm] = useState(false);

  useEffect(() => {
    api<CheckDetail>(`/checks/${id}`)
      .then((c) => {
        setCheck(c);
        setHasForm(loadForm(id) !== null);
      })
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
  const service = services?.find((s) => s.id === check.service);
  const serviceName = service ? pick(service.name, lang) : t("pf.title");
  const serviceById = new Map((services ?? []).map((s) => [s.id, s]));
  const visitByOrder = new Map((check.visit?.stops ?? []).map((v) => [v.order, v]));
  const officeName = (step: (typeof report.journey)[number]) =>
    step.office_type === "online" ? t("rp.online") : (stopByOrder.get(step.order)?.name ?? t(`office.${step.office_type}`));
  const spoken = [
    `${serviceName}. ${report.summary}`,
    ...checks.filter((c) => c.result !== "ready").map((c) => `${ruleById.get(c.rule_id)?.title ?? ""}. ${c.reason}`),
    ...report.journey.map((s) => `${s.order}. ${s.action}. ${officeName(s)}.`),
  ].join(" \n");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/app/checks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          {t("cl.title")}
        </Link>
        <div className="flex flex-wrap gap-2">
          {hasForm && (
            <Link href={`/app/checks/${id}/form`} className={buttonVariants({ variant: "outline" })}>
              <FileSignature aria-hidden />
              {t("form.cta")}
            </Link>
          )}
          <ReadAloud text={spoken} lang={check.language} />
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            {t("rp.print")}
          </Button>
        </div>
      </div>

      {check.changed_rules.length > 0 && (
        <section role="status" className="rounded-2xl border border-ai/40 bg-review-container/50 p-5 print:hidden">
          <p className="flex items-center gap-2 font-semibold text-review-on">
            <History className="size-5" aria-hidden />
            {t("rp.changedTitle")}
          </p>
          <p className="mt-1 text-sm text-review-on">{t("rp.changedBody")}</p>
          <ul className="mt-2 space-y-0.5 text-sm text-ink">
            {check.changed_rules.map((r) => (
              <li key={r.id}>
                {r.title} <span className="text-muted-foreground">({r.id} v{r.was} → v{r.now})</span>
              </li>
            ))}
          </ul>
          <Link href={`/app/preflight/new?service=${check.service}`} className={cn(buttonVariants({ size: "sm" }), "mt-3")}>
            <RotateCcw aria-hidden />
            {t("rp.again")}
          </Link>
        </section>
      )}

      <PrintChecklist
        title={`${serviceName} · ${t("rp.printTitle")}`}
        district={check.district}
        items={checks.map((c) => ({ id: c.rule_id, title: ruleById.get(c.rule_id)?.title ?? c.rule_id, outcome: c.result, action: ruleById.get(c.rule_id)?.action ?? "" }))}
        stops={report.journey.map((s) => ({ order: s.order, action: s.action, where: officeName(s) }))}
      />

      {/* Summary */}
      <section className="relative overflow-hidden rounded-3xl bg-ink p-6 text-white md:p-8 print:hidden">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[#1A66D9] opacity-40 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <ReadinessRing value={report.readiness} onDark />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm text-[#B9C8DE]">
              <ServiceIcon name={service?.icon ?? "file"} className="size-4" />
              {serviceName} · {check.district}
              {check.member_name && (
                <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs text-white">
                  <UserRound className="size-3" aria-hidden />
                  {t("fam.for")}: {check.member_name}
                </span>
              )}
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

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] print:hidden">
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
                          {PHOTO_RULES.has(rule.id) && (
                            <Link href="/app/photo" className="mt-2 mr-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
                              {t("ph.homeCta")}
                              <ArrowRight className="size-3.5" aria-hidden />
                            </Link>
                          )}
                          {rule.related_service && serviceById.get(rule.related_service) && (
                            <Link
                              href={`/app/preflight/new?service=${rule.related_service}`}
                              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
                            >
                              {t("svc.related")}: {pick(serviceById.get(rule.related_service)!.name, lang)}
                              <ArrowRight className="size-3.5" aria-hidden />
                            </Link>
                          )}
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
              {check.visit && <Closures closures={check.visit.closures} />}
              <ol className="mt-4 space-y-2">
                {report.journey.map((step) => {
                  const stop = stopByOrder.get(step.order);
                  const visit = visitByOrder.get(step.order);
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
                          {visit?.hours && (
                            <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                              <Clock className="size-3.5" aria-hidden />
                              {formatHours(visit.hours, lang)}
                              {visit.next_open && (
                                <span className="font-medium text-ink">
                                  · {t("hrs.next")}: {visit.next_open === check.visit?.today ? t("hrs.today") : formatDay(visit.next_open, lang)}
                                </span>
                              )}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
          {check.estimate && <EstimateCard estimate={check.estimate} className="mt-6" />}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] print:hidden">
        <AskReport checkId={check.id} ruleTitles={new Map(rules.map((r) => [r.id, r.title]))} />
        <FeedbackCard checkId={check.id} given={check.feedback} items={checks.map((c) => ({ id: c.rule_id, title: ruleById.get(c.rule_id)?.title ?? c.rule_id }))} />
      </div>

      {/* Trace */}
      <details className="group rounded-2xl border bg-card print:hidden">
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-6 print:hidden">
        <Link href={`/app/preflight/new?service=${check.service}`} className={buttonVariants({ size: "xl" })}>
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

/** Only shown when printing: a plain tick-list to take to the office. */
function PrintChecklist({
  title,
  district,
  items,
  stops,
}: {
  title: string;
  district: string;
  items: { id: string; title: string; outcome: Outcome; action: string }[];
  stops: { order: number; action: string; where: string }[];
}) {
  const { t } = useI18n();
  return (
    <section className="hidden text-black print:block">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-sm">
        {district} · {new Date().toLocaleDateString()}
      </p>
      <p className="mt-4 text-sm">{t("rp.printBring")}</p>
      <ul className="mt-2 space-y-2">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-3 break-inside-avoid">
            <span aria-hidden className="mt-0.5 inline-block size-4 shrink-0 border border-black" />
            <span>
              <span className="font-medium">{i.title}</span>
              {i.outcome !== "ready" && <span className="ml-2 text-sm font-semibold">[{t(`status.${i.outcome}`)}]</span>}
              {i.action && <span className="block text-sm">{i.action}</span>}
            </span>
          </li>
        ))}
      </ul>
      {stops.length > 0 && (
        <>
          <h2 className="mt-6 text-lg font-semibold">{t("rp.printStops")}</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-6">
            {stops.map((s) => (
              <li key={s.order}>
                {s.action} — {s.where}
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="mt-6 text-xs">LakCivics · Prototype · not an official government service</p>
    </section>
  );
}
