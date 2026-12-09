"use client";

import { CheckCircle2, CircleAlert, FlaskConical, Terminal, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/landing/public-shell";
import { API_URL } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { pick, type Text } from "@/lib/services";
import { cn } from "@/lib/utils";

type Score = {
  cases: number;
  failed_runs: number;
  blocker_precision: number | null;
  blocker_recall: number | null;
  exact_cases: number;
  latency_ms_median: number | null;
  per_case: { case: string; exact: boolean; missed_blockers: string[]; extra_blockers: string[]; missed_reviews: string[]; extra_reviews: string[]; error: string | null }[];
};
type Accuracy =
  | { available: false }
  | {
      available: true;
      summary: { generated: string; model: string; modes: Partial<Record<"pipeline" | "baseline", { all: Score }>> };
      cases: Record<string, { label: Text; service: string }>;
    };

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

/** Public benchmark results on the labelled synthetic cases, as measured. */
export default function AccuracyPage() {
  const { t, lang } = useI18n();
  const [data, setData] = useState<Accuracy | null>(null);
  useEffect(() => {
    fetch(`${API_URL}/accuracy`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ available: false }));
  }, []);

  const pipeline = data?.available ? data.summary.modes.pipeline?.all : undefined;
  const baseline = data?.available ? data.summary.modes.baseline?.all : undefined;

  return (
    <PublicShell>
      <h1 className="text-3xl font-semibold md:text-4xl">{t("acc.title")}</h1>
      <p className="mt-3 max-w-3xl text-lg text-muted-foreground">{t("acc.sub")}</p>
      <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
        <FlaskConical className="size-4 text-review-on" aria-hidden />
        {t("acc.synthetic")}
      </p>

      {!data && <div className="mt-8 h-64 animate-pulse rounded-3xl bg-muted" />}

      {data && !data.available && (
        <div className="mt-8 rounded-3xl border border-dashed bg-card p-6">
          <p className="font-medium">{t("acc.notRun")}</p>
          <HowTo />
        </div>
      )}

      {data?.available && pipeline && (
        <>
          <dl className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Big label={t("acc.recall")} value={pct(pipeline.blocker_recall)} />
            <Big label={t("acc.precision")} value={pct(pipeline.blocker_precision)} />
            <Big label={t("acc.exact")} value={`${pipeline.exact_cases}/${pipeline.cases}`} />
            <Big label={t("acc.median")} value={pipeline.latency_ms_median ? `${(pipeline.latency_ms_median / 1000).toFixed(0)} s` : "—"} />
          </dl>
          <p className="mt-3 text-sm text-muted-foreground">
            {t("acc.measured")}: {data.summary.generated} · {data.summary.model}
            {pipeline.failed_runs > 0 && ` · ${pipeline.failed_runs} ${t("acc.failed").toLowerCase()}`}
          </p>

          {baseline && (
            <section className="mt-10">
              <h2 className="text-xl font-semibold">{t("acc.compare")}</h2>
              <div className="mt-3 overflow-x-auto rounded-2xl border bg-card">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 font-medium" />
                      <th className="px-4 py-2 font-medium">{t("acc.pipeline")}</th>
                      <th className="px-4 py-2 font-medium">{t("acc.baseline")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        [t("acc.recall"), pct(pipeline.blocker_recall), pct(baseline.blocker_recall)],
                        [t("acc.precision"), pct(pipeline.blocker_precision), pct(baseline.blocker_precision)],
                        [t("acc.exact"), `${pipeline.exact_cases}/${pipeline.cases}`, `${baseline.exact_cases}/${baseline.cases}`],
                      ] as const
                    ).map(([label, a, b]) => (
                      <tr key={label} className="border-t">
                        <td className="px-4 py-2.5 text-muted-foreground">{label}</td>
                        <td className="px-4 py-2.5 font-semibold tabular-nums">{a}</td>
                        <td className="px-4 py-2.5 tabular-nums">{b}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="mt-10">
            <h2 className="text-xl font-semibold">{t("acc.cases")}</h2>
            <ul className="mt-3 space-y-2">
              {pipeline.per_case.map((c) => {
                const info = data.cases[c.case];
                const missed = [...c.missed_blockers, ...c.missed_reviews];
                const extra = [...c.extra_blockers, ...c.extra_reviews];
                const Icon = c.error ? CircleAlert : c.exact ? CheckCircle2 : XCircle;
                return (
                  <li key={c.case} className="flex items-start gap-3 rounded-2xl border bg-card p-4">
                    <Icon className={cn("mt-0.5 size-5 shrink-0", c.error ? "text-review-on" : c.exact ? "text-success" : "text-danger")} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{info ? pick(info.label, lang) : c.case}</p>
                      <p className="text-sm text-muted-foreground">
                        {c.case}
                        {info && ` · ${info.service}`} ·{" "}
                        {c.error
                          ? t("acc.failed")
                          : c.exact
                            ? t("acc.ok")
                            : [missed.length && `${t("acc.missed")}: ${missed.join(", ")}`, extra.length && `${t("acc.extra")}: ${extra.join(", ")}`]
                                .filter(Boolean)
                                .join(" · ")}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          <HowTo />
        </>
      )}
    </PublicShell>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl border bg-card p-5">
      <dd className="font-heading text-4xl font-semibold tabular-nums text-ink">{value}</dd>
      <dt className="mt-1 text-sm text-muted-foreground">{label}</dt>
    </div>
  );
}

function HowTo() {
  const { t } = useI18n();
  return (
    <div className="mt-8">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Terminal className="size-4" aria-hidden />
        {t("acc.howTo")}
      </p>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-ink p-4 text-sm text-white">
        <code>{"cd backend\nuv run python ../evaluation/benchmark.py"}</code>
      </pre>
    </div>
  );
}
