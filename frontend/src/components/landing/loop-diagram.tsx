"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { CircleX, FileSearch, GitCompareArrows, ShieldCheck, UserRoundCheck } from "lucide-react";
import { useI18n, type StringKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STEPS: { key: StringKey; icon: typeof FileSearch }[] = [
  { key: "ld.loop1", icon: FileSearch },
  { key: "ld.loop2", icon: CircleX },
  { key: "ld.loop3", icon: GitCompareArrows },
  { key: "ld.loop4", icon: UserRoundCheck },
  { key: "ld.loop5", icon: ShieldCheck },
];

const STEP_MS = 1800;

/** The closed loop: a pulse travels citizen → evidence → review → rule → citizen. */
export function LoopDiagram() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  // Count up forever so the pulse keeps moving clockwise instead of unwinding.
  const [turns, setTurns] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => {
      setActive((a) => (a + 1) % STEPS.length);
      setTurns((n) => n + 1);
    }, STEP_MS);
    return () => clearInterval(id);
  }, [reduce]);

  const n = STEPS.length;

  return (
    <>
      {/* Wide screens: a ring. */}
      <div className="relative mx-auto hidden aspect-square w-full max-w-[460px] md:block" aria-hidden>
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
          <circle cx="50" cy="50" r="36" fill="none" strokeWidth="0.6" className="stroke-brand/25" strokeDasharray="1.5 1.5" />
        </svg>
        {!reduce && (
          <motion.div
            className="absolute inset-0"
            animate={{ rotate: (turns * 360) / n }}
            transition={{ type: "spring", stiffness: 60, damping: 18 }}
          >
            <span className="absolute top-[14%] left-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ai shadow-[0_0_0_6px_rgb(242_169_0/0.2)]" />
          </motion.div>
        )}
        <div className="absolute inset-[30%] flex items-center justify-center rounded-full bg-card text-center shadow-[0_12px_40px_-16px_rgb(15_38_69/0.3)]">
          <p className="px-4 font-heading text-lg font-semibold text-ink">LakCivics</p>
        </div>
        {STEPS.map((s, i) => {
          const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
          const x = 50 + 36 * Math.cos(angle);
          const y = 50 + 36 * Math.sin(angle);
          const on = reduce || i === active;
          const Icon = s.icon;
          return (
            <div
              key={s.key}
              className="absolute w-36 -translate-x-1/2 -translate-y-1/2 text-center"
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              <span
                className={cn(
                  "mx-auto flex size-12 items-center justify-center rounded-2xl border-2 bg-card transition-all duration-500",
                  on ? "scale-110 border-brand text-brand shadow-lg" : "border-transparent text-muted-foreground shadow-sm",
                )}
              >
                <Icon className="size-5" />
              </span>
              <p className={cn("mt-2 text-sm font-medium transition-colors", on ? "text-ink" : "text-muted-foreground")}>
                {t(s.key)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Phones and the screen-reader version: an ordered list. */}
      <ol className="space-y-3 md:sr-only">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const on = reduce || i === active;
          return (
            <li
              key={s.key}
              className={cn(
                "flex items-center gap-3 rounded-2xl border bg-card p-3 transition-colors duration-500",
                on && "border-brand",
              )}
            >
              <span className={cn("flex size-10 items-center justify-center rounded-xl", on ? "bg-brand text-white" : "bg-muted text-muted-foreground")}>
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="font-medium text-ink">
                {i + 1}. {t(s.key)}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}
