"use client";

import { ClipboardList, House } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { UserMenu } from "@/components/shell/user-menu";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function CitizenShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const pathname = usePathname();
  const nav = [
    { href: "/app", label: t("nav.home"), icon: House },
    { href: "/app/checks", label: t("nav.checks"), icon: ClipboardList },
  ];
  const isCurrent = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));

  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="glass sticky top-0 z-30 border-x-0 border-t-0 border-b border-border">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-6 px-4">
          <Link href="/app" className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Logo />
          </Link>
          <nav aria-label="Main" className="hidden gap-1 sm:flex">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={isCurrent(n.href) ? "page" : undefined}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm transition-colors",
                  isCurrent(n.href) ? "bg-brand-container font-medium text-ink" : "text-muted-foreground hover:text-ink",
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {profile?.is_demo && (
              <span className="hidden rounded-full bg-review-container px-2.5 py-1 text-xs font-medium text-review-on sm:inline">
                {t("demoSession")}
              </span>
            )}
            <LanguageSwitcher className="hidden md:inline-flex" />
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 md:py-12">{children}</main>
      <footer className="border-t py-6 pb-24 text-center text-xs text-muted-foreground sm:pb-6">
        <LanguageSwitcher className="mb-4 md:hidden" />
        <p>{t("prototype")}</p>
      </footer>

      {/* Phones: a bottom tab bar within thumb reach. */}
      <nav
        aria-label="Main"
        className="glass fixed inset-x-3 bottom-3 z-30 flex rounded-2xl p-1.5 shadow-lg sm:hidden"
      >
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={isCurrent(n.href) ? "page" : undefined}
            className={cn(
              "flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs transition-colors",
              isCurrent(n.href) ? "bg-brand-container font-medium text-ink" : "text-muted-foreground",
            )}
          >
            <n.icon className="size-5" aria-hidden />
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
