"use client";

import { CalendarX2 } from "lucide-react";
import type { Closure, Hours } from "@/lib/checks";
import type { Lang } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { pick } from "@/lib/services";

const LOCALE: Record<Lang, string> = { en: "en-GB", si: "si-LK", ta: "ta-LK" };

/** "Mon–Fri · 08:30–16:00", or the days listed when they aren't a run. Day 0 is Monday. */
export function formatHours(hours: Hours, lang: Lang): string {
  const name = (d: number) =>
    new Intl.DateTimeFormat(LOCALE[lang], { weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + d)));
  const days = [...hours.days].sort();
  const run = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  const label = run && days.length > 2 ? `${name(days[0])}–${name(days[days.length - 1])}` : days.map(name).join(", ");
  return `${label} · ${hours.open}–${hours.close}`;
}

export function formatDay(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

export function Closures({ closures }: { closures: Closure[] }) {
  const { t, lang } = useI18n();
  if (closures.length === 0) return null;
  return (
    <div className="rounded-2xl border border-ai/40 bg-review-container/40 p-4 text-sm">
      <p className="flex items-center gap-2 font-medium text-review-on">
        <CalendarX2 className="size-4" aria-hidden />
        {t("hrs.closures")}
      </p>
      <ul className="mt-1.5 space-y-0.5 text-ink">
        {closures.map((c) => (
          <li key={c.date}>
            {formatDay(c.date, lang)} · {pick(c.name, lang)}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{t("hrs.note")}</p>
    </div>
  );
}
