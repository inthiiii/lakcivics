"use client";

import { Activity, GitCompareArrows, Gauge, History, LayoutDashboard, Mail } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/brand/logo";
import { AccessibilityMenu } from "@/components/shell/accessibility-menu";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { UserMenu } from "@/components/shell/user-menu";
import { useI18n, type StringKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const NAV: { href: string; key: StringKey; icon: typeof LayoutDashboard }[] = [
  { href: "/officer", key: "nav.dashboard", icon: LayoutDashboard },
  { href: "/officer/conflicts", key: "nav.mirror", icon: GitCompareArrows },
  { href: "/officer/rules", key: "nav.rules", icon: History },
  { href: "/officer/traces", key: "nav.traces", icon: Activity },
  { href: "/officer/digest", key: "dg.nav", icon: Mail },
  { href: "/accuracy", key: "acc.nav", icon: Gauge },
];

export function OfficerShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/officer" ? pathname === href : pathname.startsWith(href));

  return (
    <div className="flex min-h-dvh bg-surface">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-ink px-4 py-6 text-white lg:flex">
        <Link href="/officer" className="px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Logo inverted />
        </Link>
        <p className="mt-2 px-2 text-xs tracking-wide text-[#9FB3CF] uppercase">{t("officerPortal")}</p>
        <nav aria-label="Officer" className="mt-8 flex flex-col gap-1">
          {NAV.map(({ href, key, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-white/40",
                isActive(href) ? "bg-white/12 font-medium text-white" : "text-[#C9D6EA] hover:bg-white/6 hover:text-white",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t(key)}
            </Link>
          ))}
        </nav>
        <p className="mt-auto px-2 text-xs text-[#9FB3CF]">{t("prototype")}</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass sticky print:hidden top-0 z-30 border-x-0 border-t-0 border-b border-border">
          <div className="flex h-16 items-center gap-4 px-4 md:px-8">
            <Link href="/officer" className="lg:hidden">
              <Logo />
            </Link>
            <nav aria-label="Officer" className="flex gap-1 overflow-x-auto lg:hidden">
              {NAV.map(({ href, key }) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-sm whitespace-nowrap",
                    isActive(href) ? "bg-brand-container font-medium text-ink" : "text-muted-foreground",
                  )}
                >
                  {t(key)}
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
            <AccessibilityMenu />
              <UserMenu />
            </div>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="w-full flex-1 px-4 py-8 md:px-8 outline-none print:p-0">{children}</main>
      </div>
    </div>
  );
}
