"use client";

import { ArrowRight, Camera, FileCheck2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { CheckList } from "@/components/preflight/check-list";
import { ExpiryReminders } from "@/components/preflight/expiry-reminders";
import { FamilyCard } from "@/components/preflight/family";
import { ServiceIcon } from "@/components/preflight/service-icon";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { pick, useServices } from "@/lib/services";
import { cn } from "@/lib/utils";

export default function CitizenHome() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const { services } = useServices();
  const firstName = profile?.display_name?.split(" ")[0];

  return (
    <div className="space-y-10">
      <div>
        <p className="text-muted-foreground">
          {t("home.hello")}
          {firstName ? `, ${firstName}` : ""}
        </p>
        <h1 className="mt-1 text-3xl font-semibold md:text-4xl">{t("tagline")}</h1>
      </div>

      <section className="relative overflow-hidden rounded-3xl bg-ink p-6 text-white md:p-10">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[#1A66D9] opacity-50 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 right-24 size-64 rounded-full bg-[#1E8E5A] opacity-40 blur-3xl" />
        <div className="relative max-w-xl">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-white/10">
            <FileCheck2 className="size-6 text-[#8AB4F8]" aria-hidden />
          </span>
          <h2 className="mt-5 text-2xl font-semibold text-white md:text-3xl">{t("home.startTitle")}</h2>
          <p className="mt-2 text-[#DCE6F5]">{t("home.startBody")}</p>
          <Link
            href="/app/preflight/new"
            className={cn(buttonVariants({ size: "xl" }), "mt-6 bg-white text-ink hover:bg-[#E8F0FE]")}
          >
            {t("home.startCta")}
            <ArrowRight aria-hidden />
          </Link>
        </div>
      </section>

      <section aria-labelledby="svc-title">
        <h2 id="svc-title" className="text-xl font-semibold">
          {t("home.services")}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{t("home.servicesSub")}</p>
        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          {(services ?? []).map((s) => (
            <li key={s.id}>
              <Link
                href={`/app/preflight/new?service=${s.id}`}
                className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-brand/40 hover:bg-brand-container/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <ServiceIcon name={s.icon} className="size-5 text-brand" />
                <span className="text-sm font-medium text-ink">{pick(s.name, lang)}</span>
                {s.status === "draft" && <span className="text-xs text-review-on">{t("svc.draft")}</span>}
              </Link>
            </li>
          ))}
          {!services && [0, 1, 2, 3, 4].map((i) => <li key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
        </ul>
      </section>

      <Link
        href="/app/photo"
        className="flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors hover:border-brand/40 hover:bg-brand-container/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-container text-brand">
          <Camera className="size-5" aria-hidden />
        </span>
        <span className="flex-1">
          <span className="block font-medium text-ink">{t("ph.homeCta")}</span>
          <span className="block text-sm text-muted-foreground">{t("ph.sub")}</span>
        </span>
        <ArrowRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>

      <div className="grid gap-6 lg:grid-cols-2">
        <ExpiryReminders />
        <FamilyCard />
      </div>

      <section>
        <h2 className="text-xl font-semibold">{t("home.recent")}</h2>
        <div className="mt-4">
          <CheckList limit={3} />
        </div>
      </section>

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        {t("home.privacy")}
      </p>
    </div>
  );
}
