"use client";

import { BellRing, CalendarClock, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Expiry } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Which service renews each kind of document. */
const RENEW_WITH: Record<string, string> = {
  old_passport: "passport",
  nic: "nic",
  old_driving_licence: "driving_licence",
  medical_certificate: "driving_licence",
};
const DAY = 86_400_000;
const SOON_DAYS = 183; // about six months: passports often need that much validity left for travel

/** Expiry dates read from the citizen's documents in past checks, soonest first. */
export function ExpiryReminders() {
  const { t, lang } = useI18n();
  const [items, setItems] = useState<Expiry[] | null>(null);

  useEffect(() => {
    api<Expiry[]>("/checks/expiries")
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  if (!items) return <div className="h-20 animate-pulse rounded-2xl bg-muted" aria-label={t("common.loading")} />;

  const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "si" ? "si-LK" : "ta-LK", { dateStyle: "medium" });
  const today = new Date(new Date().toDateString()).getTime();

  return (
    <section aria-labelledby="exp-title">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="exp-title" className="text-xl font-semibold">
            {t("exp.title")}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("exp.sub")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground">
          <MessageSquareText className="size-3.5" aria-hidden />
          {t("exp.sms")}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed bg-card px-5 py-6 text-sm text-muted-foreground">{t("exp.none")}</p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {items.map((e) => {
            const days = Math.round((new Date(e.expiry_date).getTime() - today) / DAY);
            const tone = days < 0 ? "danger" : days <= SOON_DAYS ? "soon" : "ok";
            const text =
              days < 0
                ? t("exp.expired").replace("{n}", String(-days))
                : days <= 60
                  ? t("exp.days").replace("{n}", String(days))
                  : days <= SOON_DAYS
                    ? t("exp.months").replace("{n}", String(Math.round(days / 30.4)))
                    : t("exp.ok").replace("{d}", fmt.format(new Date(e.expiry_date)));
            const docKey = `doc.${e.doc_type}` as "doc.nic";
            const renew = RENEW_WITH[e.doc_type];
            return (
              <li
                key={e.doc_type}
                className={cn(
                  "flex items-start gap-3 rounded-2xl border bg-card p-4",
                  tone === "danger" && "border-danger/40 bg-danger-container/40",
                  tone === "soon" && "border-ai/50 bg-review-container/40",
                )}
              >
                {tone === "ok" ? (
                  <CalendarClock className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                ) : (
                  <BellRing className={cn("mt-0.5 size-5 shrink-0", tone === "danger" ? "text-danger" : "text-review-on")} aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{docKey in STRINGS_GUARD ? t(docKey) : e.doc_type.replace(/_/g, " ")}</p>
                  <p className={cn("text-sm", tone === "danger" ? "text-danger-on" : tone === "soon" ? "text-review-on" : "text-muted-foreground")}>
                    {text}
                  </p>
                  {tone !== "ok" && renew && (
                    <Link href={`/app/preflight/new?service=${renew}`} className="mt-1 inline-block text-sm font-medium text-brand hover:underline">
                      {t("exp.renew")}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const STRINGS_GUARD = { "doc.old_passport": 1, "doc.nic": 1, "doc.old_driving_licence": 1, "doc.medical_certificate": 1 } as const;
