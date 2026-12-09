"use client";

import { BadgeCheck, ChevronDown, FileClock } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ServiceIcon } from "@/components/preflight/service-icon";
import { useI18n } from "@/lib/i18n";
import { pick, useServices } from "@/lib/services";
import { parseUtc, type AuditRow, type RuleRow, type RuleVersionRow } from "@/lib/officer";
import { cn } from "@/lib/utils";

const DIFF_KEYS = ["title", "condition", "required_docs", "fields", "office_type", "excerpt", "action", "status"] as const;

export default function RulesPage() {
  const { t, lang } = useI18n();
  const { services } = useServices();
  const [rules, setRules] = useState<RuleRow[] | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);

  useEffect(() => {
    api<RuleRow[]>("/officer/rules")
      .then(setRules)
      .catch((e: Error) => toast.error(e.message));
    api<AuditRow[]>("/officer/audit?limit=100")
      .then(setAudit)
      .catch(() => setAudit([]));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold">{t("nav.rules")}</h1>
        <p className="mt-1 text-muted-foreground">{t("rv.sub")}</p>
      </div>

      <p className="rounded-2xl border border-dashed bg-card px-5 py-4 text-sm text-muted-foreground">{t("rv.publish")}</p>

      {rules === null && <div className="h-64 animate-pulse rounded-2xl bg-muted" />}
      {rules &&
        [...new Set(rules.map((r) => r.service))].map((sid) => {
          const svc = services?.find((s) => s.id === sid);
          const group = rules.filter((r) => r.service === sid);
          return (
            <section key={sid} aria-labelledby={`svc-${sid}`}>
              <h2 id={`svc-${sid}`} className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                <ServiceIcon name={svc?.icon ?? "file"} className="size-5 text-brand" />
                {svc ? pick(svc.name, lang) : sid}
                <span className="text-sm font-normal text-muted-foreground">
                  · {svc?.department ?? ""} · <span className="font-mono">data/rules/{sid}_rules.json</span> · {group.length}
                </span>
              </h2>
              <ul className="mt-3 space-y-2">
                {group.map((r) => (
                  <RuleItem key={r.id} rule={r} />
                ))}
              </ul>
            </section>
          );
        })}

      <section>
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <FileClock className="size-5 text-muted-foreground" aria-hidden />
          {t("rv.audit")}
        </h2>
        <div className="mt-3 overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <tbody>
              {audit.map((a) => (
                <tr key={a.id} className="border-b last:border-0 align-top">
                  <td className="px-4 py-2.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{parseUtc(a.at).toLocaleString()}</td>
                  <td className="px-2 py-2.5 font-medium whitespace-nowrap text-ink">{a.actor}</td>
                  <td className="px-2 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">{a.action}</td>
                  <td className="px-2 py-2.5 font-mono text-xs whitespace-nowrap">{a.target}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{a.detail}</td>
                </tr>
              ))}
              {audit.length === 0 && (
                <tr>
                  <td className="px-4 py-6 text-center text-muted-foreground">—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function RuleItem({ rule }: { rule: RuleRow }) {
  const { t } = useI18n();
  const [history, setHistory] = useState<RuleVersionRow[] | null>(null);

  function load() {
    if (history) return;
    api<RuleVersionRow[]>(`/officer/rules/${rule.id}/history`)
      .then(setHistory)
      .catch((e: Error) => toast.error(e.message));
  }

  return (
    <li>
      <details className="group rounded-2xl border bg-card" onToggle={(e) => (e.currentTarget.open ? load() : undefined)}>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
          <span className="w-24 font-mono text-xs text-muted-foreground">{rule.id}</span>
          <span className="min-w-0 flex-1 font-medium text-ink">{rule.title}</span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
              rule.status === "verified" ? "bg-success-container text-success-on" : "bg-review-container text-review-on",
            )}
          >
            {rule.status === "verified" && <BadgeCheck className="size-3.5" aria-hidden />}
            {rule.status === "verified" ? t("rv.verified") : t("rv.draft")}
          </span>
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums", rule.version > 1 ? "bg-brand text-white" : "bg-muted text-muted-foreground")}>
            v{rule.version}
          </span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 border-t p-4 text-sm">
          <dl className="grid gap-x-6 gap-y-2 md:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">condition</dt>
            <dd className="font-mono text-xs">{rule.condition}</dd>
            <dt className="text-muted-foreground">required_docs</dt>
            <dd>{rule.required_docs.join(", ") || "—"}</dd>
            <dt className="text-muted-foreground">excerpt</dt>
            <dd>{rule.excerpt}</dd>
            <dt className="text-muted-foreground">action</dt>
            <dd>{rule.action}</dd>
          </dl>
          <div>
            <p className="font-medium text-ink">{t("rv.history")}</p>
            {!history ? (
              <div className="mt-2 h-12 animate-pulse rounded-xl bg-muted" />
            ) : (
              <ol className="mt-2 space-y-2">
                {history.map((v, i) => {
                  const prev = history[i + 1];
                  const diffs = prev ? DIFF_KEYS.filter((k) => JSON.stringify(v.data[k]) !== JSON.stringify(prev.data[k])) : [];
                  return (
                    <li key={v.version} className="rounded-xl bg-surface p-3">
                      <p>
                        <span className="font-semibold text-ink">v{v.version}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {v.created_by} · {parseUtc(v.created_at).toLocaleString()}
                        </span>
                      </p>
                      <p className="mt-0.5 text-muted-foreground">{v.change_note}</p>
                      {diffs.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs">
                          {diffs.map((k) => (
                            <li key={k}>
                              <span className="font-mono text-muted-foreground">{k}: </span>
                              <span className="line-through decoration-danger/50">{String(prev!.data[k]) || "—"}</span>
                              {" → "}
                              <span className="rounded bg-success-container/60 px-1">{String(v.data[k]) || "—"}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
