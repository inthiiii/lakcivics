"use client";

import { Check, CircleAlert, FileSearch, Loader2, Route, ScrollText, Sparkles } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import type { Stage, Trace } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const STAGES: Stage[] = ["document_intelligence", "policy_retrieval", "checks_and_journey", "report_writer"];
const ICONS = {
  document_intelligence: FileSearch,
  policy_retrieval: ScrollText,
  checks_and_journey: Route,
  report_writer: Sparkles,
} as const;

/** Which stages run now: the first two run in parallel, then one at a time. */
function running(done: Set<Stage>): Set<Stage> {
  if (!done.has("document_intelligence") || !done.has("policy_retrieval")) {
    return new Set(STAGES.slice(0, 2).filter((s) => !done.has(s)));
  }
  const next = STAGES.slice(2).find((s) => !done.has(s));
  return new Set(next ? [next] : []);
}

export function modelLabel(model: string | null | undefined): string {
  if (!model) return "Rules engine";
  if (model.endsWith(" · replay")) return `${modelLabel(model.slice(0, -9))} · replay`;
  if (model.startsWith("ollama:")) return `${model.slice(7).replace(/^gemma/, "Gemma ").split(":")[0]} (local)`;
  const gemma = model.match(/^gemma-(\d+)-(\d+b)/);
  if (gemma) return `Gemma ${gemma[1]} ${gemma[2].toUpperCase()}`;
  return model.replace(/^gemini-/, "Gemini ").replace(/-flash$/, " Flash").replace(/-pro$/, " Pro").replace(/-001$/, "");
}

export function RunProgress({ done, failed }: { done: Map<Stage, Trace[]>; failed: boolean }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const [elapsed, setElapsed] = useState(0);
  const active = failed ? new Set<Stage>() : running(new Set(done.keys()));

  useEffect(() => {
    if (failed) return;
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [failed]);

  return (
    <div>
      <ol className="space-y-3" aria-live="polite">
        {STAGES.map((stage, i) => {
          const traces = done.get(stage);
          const isDone = !!traces;
          const isActive = active.has(stage);
          const Icon = ICONS[stage];
          const ms = traces?.reduce((sum, tr) => sum + tr.latency_ms, 0) ?? 0;
          const model = traces?.find((tr) => tr.model)?.model;
          return (
            <motion.li
              key={stage}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
              className={cn(
                "flex items-center gap-4 rounded-2xl border bg-card p-4 transition-colors",
                isActive && "border-brand/40 shadow-[0_0_0_4px] shadow-brand/10",
                isDone && "border-success/30",
              )}
            >
              <span
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-xl",
                  isDone ? "bg-success-container text-success-on" : isActive ? "bg-brand-container text-brand" : "bg-muted text-muted-foreground",
                )}
              >
                {isDone ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("font-medium", !isDone && !isActive && "text-muted-foreground")}>{t(`stage.${stage}`)}</p>
                {isDone && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {modelLabel(model)} · {(ms / 1000).toFixed(1)} s
                  </p>
                )}
              </div>
              {isActive && <Loader2 className="size-5 animate-spin text-brand" aria-label={t("common.loading")} />}
              {failed && !isDone && <CircleAlert className="size-5 text-muted-foreground" aria-hidden />}
            </motion.li>
          );
        })}
      </ol>
      {!failed && <p className="mt-4 text-center text-sm tabular-nums text-muted-foreground">{elapsed} s</p>}
    </div>
  );
}
