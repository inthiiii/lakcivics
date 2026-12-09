"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { useI18n } from "@/lib/i18n";

/** Header and footer for public pages outside the landing page (accuracy, developers). */
export function PublicShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label={t("auth.backHome")} className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/" className="hidden items-center gap-1 text-sm text-muted-foreground hover:text-ink sm:inline-flex">
              <ArrowLeft className="size-4" aria-hidden />
              {t("auth.backHome")}
            </Link>
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        {children}
      </main>
      <footer className="border-t px-4 py-6 text-center text-sm text-muted-foreground">{t("prototype")}</footer>
    </div>
  );
}
