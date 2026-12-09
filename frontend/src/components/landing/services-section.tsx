"use client";

import { Accessibility, BellRing, Camera, CalendarRange, MessageSquareText, QrCode, Radar, Volume2 } from "lucide-react";
import { ServiceIcon } from "@/components/preflight/service-icon";
import { useI18n, type StringKey } from "@/lib/i18n";
import { pick, useServices } from "@/lib/services";

const SAMPLE_RULE = `{
  "id": "DL-DOC-02",
  "service": "driving_licence",
  "title": "Medical certificate",
  "condition": "always",
  "requirement_type": "document",
  "required_docs": ["medical_certificate"],
  "source_id": "SRC-DMT-01",
  "office_type": "medical_centre",
  "action": "Get a medical certificate before you apply."
}`;

/** One engine, many services: each department publishes rules and questions as data. */
export function ServicesSection() {
  const { t, lang } = useI18n();
  const { services } = useServices();
  return (
    <section id="services" className="scroll-mt-20 px-4 py-16 md:py-24">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold md:text-4xl">{t("ld.svcTitle")}</h2>
          <p className="mt-3 text-lg text-muted-foreground">{t("ld.svcSub")}</p>
        </div>
        <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <ul className="grid gap-3 sm:grid-cols-2">
            {(services ?? []).map((s) => (
              <li key={s.id} className="flex items-start gap-3 rounded-3xl border bg-card p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-container text-brand">
                  <ServiceIcon name={s.icon} className="size-5" />
                </span>
                <span>
                  <span className="block font-heading font-semibold text-ink">{pick(s.name, lang)}</span>
                  <span className="block text-sm text-muted-foreground">{s.department}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {s.rule_count} {t("svc.rules")}
                    {s.status === "draft" ? ` · ${t("svc.draft")}` : ""}
                  </span>
                </span>
              </li>
            ))}
            {!services && [0, 1, 2, 3].map((i) => <li key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />)}
          </ul>
          <figure className="overflow-hidden rounded-3xl bg-ink text-white">
            <figcaption className="border-b border-white/10 px-5 py-3 font-mono text-xs text-[#B9C8DE]">data/rules/driving_licence_rules.json</figcaption>
            <pre className="overflow-x-auto p-5 text-[0.8rem] leading-relaxed text-[#DCE6F5]">
              <code>{SAMPLE_RULE}</code>
            </pre>
            <p className="border-t border-white/10 px-5 py-3 text-sm text-[#DCE6F5]">{t("ld.svcCode")}</p>
          </figure>
        </div>
      </div>
    </section>
  );
}

/** What else ships today, and what comes next. */
export function MoreSection() {
  const { t } = useI18n();
  const now: [StringKey, StringKey, typeof Camera][] = [
    ["ld.moreExpiry", "ld.moreExpiryD", BellRing],
    ["ld.morePhoto", "ld.morePhotoD", Camera],
    ["ld.moreRead", "ld.moreReadD", Volume2],
    ["ld.moreA11y", "ld.moreA11yD", Accessibility],
    ["ld.moreForecast", "ld.moreForecastD", CalendarRange],
    ["ld.moreWatch", "ld.moreWatchD", Radar],
  ];
  const next: [StringKey, StringKey, typeof Camera][] = [
    ["ld.nextQr", "ld.nextQrD", QrCode],
    ["ld.nextSms", "ld.nextSmsD", MessageSquareText],
  ];
  return (
    <section className="px-4 py-16 md:py-24">
      <div className="mx-auto max-w-6xl">
        <h2 className="max-w-2xl text-3xl font-semibold md:text-4xl">{t("ld.moreTitle")}</h2>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {now.map(([title, body, Icon]) => (
            <li key={title} className="rounded-3xl border bg-card p-6">
              <Icon className="size-6 text-brand" aria-hidden />
              <h3 className="mt-4 font-heading text-lg font-semibold text-ink">{t(title)}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{t(body)}</p>
            </li>
          ))}
        </ul>
        <h3 className="mt-14 text-xl font-semibold">{t("ld.nextTitle")}</h3>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {next.map(([title, body, Icon]) => (
            <li key={title} className="rounded-3xl border border-dashed bg-card/60 p-6">
              <span className="flex items-center gap-2">
                <Icon className="size-6 text-muted-foreground" aria-hidden />
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{t("ld.roadmap")}</span>
              </span>
              <h4 className="mt-4 font-heading text-lg font-semibold text-ink">{t(title)}</h4>
              <p className="mt-1.5 text-sm text-muted-foreground">{t(body)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
