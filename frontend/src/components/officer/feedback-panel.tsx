"use client";

import { ArrowRight, MessageSquareQuote, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

type Feedback = {
  total: number | null;
  right: number | null;
  different: number | null;
  missing: number | null;
  flagged_rules: { rule_id: string; title: string; version: number | null; different: number }[];
  notes: { service: string; rule_ids: string[]; missing: boolean; note: string; synthetic: boolean }[];
};

const fmt = (n: number | null) => (n === null ? "<5" : n.toLocaleString());

/** What citizens said after their visit, and the rules where the office did something different. */
export function FeedbackPanel() {
  const { t } = useI18n();
  const [data, setData] = useState<Feedback | null>(null);
  useEffect(() => {
    api<Feedback>("/officer/feedback").then(setData).catch(() => setData(null));
  }, []);
  if (!data) return null;
  return (
    <section>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <MessageSquareQuote className="size-5 text-brand" aria-hidden />
        {t("ofb.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("ofb.sub")}</p>
      <div className="mt-3 grid gap-4 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          <div className="grid grid-cols-3 gap-2">
            <Stat icon={ThumbsUp} tone="text-success" label={t("ofb.right")} value={fmt(data.right)} />
            <Stat icon={ThumbsDown} tone="text-danger" label={t("ofb.different")} value={fmt(data.different)} />
            <Stat icon={MessageSquareQuote} tone="text-review-on" label={t("ofb.missing")} value={fmt(data.missing)} />
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <p className="font-medium text-ink">{t("ofb.flagged")}</p>
            <p className="text-xs text-muted-foreground">{t("ofb.flaggedSub")}</p>
            {data.flagged_rules.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t("ofb.none")}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {data.flagged_rules.map((r) => (
                  <li key={r.rule_id} className="flex items-start justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{r.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {r.rule_id}
                        {r.version ? ` · v${r.version}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-danger-container px-2 py-0.5 text-xs text-danger-on">
                      {r.different} {t("ofb.saidDifferent")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/officer/conflicts" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
              {t("of.investigate")} · {t("nav.mirror")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-4 lg:col-span-3">
          <p className="font-medium text-ink">{t("ofb.notes")}</p>
          <ul className="mt-2 space-y-3">
            {data.notes.map((n, i) => (
              <li key={i} className="border-l-2 border-brand/30 pl-3 text-sm">
                <p className="text-ink">“{n.note}”</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {n.service}
                  {n.rule_ids.length > 0 && ` · ${n.rule_ids.join(", ")}`}
                  {n.missing && ` · ${t("ofb.missing")}`}
                  {n.synthetic && ` · ${t("ofb.synthetic")}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Stat({ icon: Icon, tone, label, value }: { icon: typeof ThumbsUp; tone: string; label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-card p-3">
      <Icon className={`size-4 ${tone}`} aria-hidden />
      <p className="mt-2 text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
