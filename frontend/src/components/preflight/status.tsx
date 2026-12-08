"use client";

import { CircleCheck, CircleHelp, CircleX, TriangleAlert } from "lucide-react";
import type { Outcome } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const OUTCOME_STYLE = {
  ready: { icon: CircleCheck, chip: "bg-success-container text-success-on", dot: "text-success" },
  blocker: { icon: CircleX, chip: "bg-danger-container text-danger-on", dot: "text-danger" },
  review: { icon: TriangleAlert, chip: "bg-review-container text-review-on", dot: "text-review-on" },
  unknown: { icon: CircleHelp, chip: "bg-unknown-container text-unknown-on", dot: "text-unknown-on" },
} as const;

/** Status is always colour + icon + words, never colour alone. */
export function StatusChip({ outcome, className }: { outcome: Outcome; className?: string }) {
  const { t } = useI18n();
  const { icon: Icon, chip } = OUTCOME_STYLE[outcome];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", chip, className)}>
      <Icon className="size-3.5" aria-hidden />
      {t(`status.${outcome}`)}
    </span>
  );
}

export function ReadinessRing({ value, size = 112, onDark = false }: { value: number; size?: number; onDark?: boolean }) {
  const pct = Math.round(value * 100);
  const r = 44;
  const c = 2 * Math.PI * r;
  const color = pct >= 100 ? "var(--success)" : pct >= 60 ? "var(--review)" : "var(--danger)";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className={onDark ? "stroke-white/15" : "stroke-muted"} />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          stroke={color}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className={cn("absolute inset-0 flex items-center justify-center text-2xl font-semibold tabular-nums", onDark ? "text-white" : "text-ink")}>
        {pct}%
      </span>
    </div>
  );
}
