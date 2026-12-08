"use client";

import { ArrowRight, FileCheck2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function CitizenHome() {
  const { t } = useI18n();
  const { profile } = useAuth();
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

      <section>
        <h2 className="text-xl font-semibold">{t("home.recent")}</h2>
        <div className="mt-4 rounded-2xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">
          {t("home.none")}
        </div>
      </section>

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        {t("home.privacy")}
      </p>
    </div>
  );
}
