"use client";

import { ChevronRight, CircleCheck, CircleX, TriangleAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ReadinessRing } from "@/components/preflight/status";
import { api } from "@/lib/api";
import type { CheckSummary } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { pick, useServices } from "@/lib/services";

/** The citizen's saved reports, newest first. */
export function CheckList({ limit, member = "" }: { limit?: number; member?: string }) {
  const { t, lang } = useI18n();
  const { services } = useServices();
  const [checks, setChecks] = useState<CheckSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<CheckSummary[]>(member ? `/checks?member=${encodeURIComponent(member)}` : "/checks")
      .then(setChecks)
      .catch((e: Error) => setError(e.message));
  }, [member]);

  if (error) return <p className="rounded-2xl border bg-card px-6 py-8 text-center text-danger">{error}</p>;
  if (!checks) return <div className="h-24 animate-pulse rounded-2xl bg-muted" aria-label={t("common.loading")} />;
  if (checks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">{t("home.none")}</div>
    );
  }

  const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "si" ? "si-LK" : "ta-LK", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <ul className="space-y-3">
      {checks.slice(0, limit).map((c) => (
        <li key={c.id}>
          <Link
            href={`/app/checks/${c.id}`}
            className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-brand/40 hover:bg-brand-container/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <ReadinessRing value={c.readiness} size={56} />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">
                {(() => {
                  const svc = services?.find((s) => s.id === c.service);
                  return svc ? pick(svc.name, lang) : t("pf.title");
                })()}{" "}
                · {c.district}
                {c.member_name && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-brand-container px-2 py-0.5 align-middle text-xs text-brand">
                    <UserRound className="size-3" aria-hidden />
                    {c.member_name}
                  </span>
                )}
              </p>
              <p className="text-sm text-muted-foreground">{fmt.format(new Date(c.created_at))}</p>
              <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {c.blockers === 0 && c.reviews === 0 ? (
                  <span className="flex items-center gap-1 text-success">
                    <CircleCheck className="size-4" aria-hidden />
                    {t("rp.allReady")}
                  </span>
                ) : (
                  <>
                    {c.blockers > 0 && (
                      <span className="flex items-center gap-1 text-danger">
                        <CircleX className="size-4" aria-hidden />
                        {c.blockers} {t("rp.blockers")}
                      </span>
                    )}
                    {c.reviews > 0 && (
                      <span className="flex items-center gap-1 text-review-on">
                        <TriangleAlert className="size-4" aria-hidden />
                        {c.reviews} {t("rp.reviews")}
                      </span>
                    )}
                  </>
                )}
              </p>
            </div>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
