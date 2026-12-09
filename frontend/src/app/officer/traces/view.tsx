"use client";

import { ChevronDown, CircleAlert, FileSearch, Scale } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { modelLabel } from "@/components/preflight/run-progress";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { parseUtc, type TraceRun } from "@/lib/officer";
import { cn } from "@/lib/utils";

const STAGE_COLOR: Record<string, string> = {
  document_intelligence: "bg-brand",
  policy_retrieval: "bg-success",
  deterministic_checks: "bg-ink",
  journey_planner: "bg-ink/60",
  report_writer: "bg-ai",
  policy_conflict: "bg-ai",
};

export default function TracesPage() {
  const { t } = useI18n();
  const [runs, setRuns] = useState<TraceRun[] | null>(null);

  useEffect(() => {
    api<TraceRun[]>("/officer/traces")
      .then(setRuns)
      .catch((e: Error) => toast.error(e.message));
  }, []);

  const maxMs = Math.max(1, ...(runs ?? []).map((r) => r.latency_ms));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">{t("nav.traces")}</h1>
        <p className="mt-1 text-muted-foreground">{t("tr.sub")}</p>
      </div>

      {runs === null ? (
        <div className="h-64 animate-pulse rounded-2xl bg-muted" />
      ) : runs.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-muted-foreground">{t("tr.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {runs.map((r) => {
            const Icon = r.kind === "policy" ? Scale : FileSearch;
            return (
              <li key={`${r.kind}-${r.id}`}>
                <details className="group rounded-2xl border bg-card">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 p-4 [&::-webkit-details-marker]:hidden">
                    <Icon className="size-5 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{r.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {parseUtc(r.created_at).toLocaleString()} · {r.id}
                      </span>
                    </span>
                    {r.errors > 0 && (
                      <span className="flex items-center gap-1 text-xs text-danger">
                        <CircleAlert className="size-3.5" aria-hidden />
                        {r.errors}
                      </span>
                    )}
                    <span className="hidden w-40 sm:block" aria-hidden>
                      <span className="flex h-2 overflow-hidden rounded-full bg-muted" style={{ width: `${(r.latency_ms / maxMs) * 100}%` }}>
                        {r.steps.map((s, i) => (
                          <span key={i} className={STAGE_COLOR[s.agent] ?? "bg-muted-foreground"} style={{ width: `${(s.latency_ms / Math.max(1, r.latency_ms)) * 100}%` }} />
                        ))}
                      </span>
                    </span>
                    <span className="w-16 text-right text-sm tabular-nums">{(r.latency_ms / 1000).toFixed(1)} s</span>
                    <span className="w-20 text-right text-xs text-muted-foreground tabular-nums">{r.tokens.toLocaleString()} tok</span>
                    <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="overflow-x-auto border-t">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2 font-medium">Agent</th>
                          <th className="px-3 py-2 font-medium">Model</th>
                          <th className="px-3 py-2 text-right font-medium">Time</th>
                          <th className="px-3 py-2 text-right font-medium">In / out tokens</th>
                          <th className="px-4 py-2 font-medium">Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.steps.map((s, i) => (
                          <tr key={i} className="border-t">
                            <td className="px-4 py-2.5">
                              <span className="flex items-center gap-2 font-mono text-xs">
                                <span className={cn("size-2 rounded-full", STAGE_COLOR[s.agent] ?? "bg-muted-foreground")} aria-hidden />
                                {s.agent}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">{modelLabel(s.model)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{(s.latency_ms / 1000).toFixed(2)} s</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              {s.input_tokens || s.output_tokens ? `${s.input_tokens.toLocaleString()} / ${s.output_tokens.toLocaleString()}` : "—"}
                            </td>
                            <td className={cn("px-4 py-2.5", s.status === "error" ? "text-danger" : "text-muted-foreground")}>{s.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
