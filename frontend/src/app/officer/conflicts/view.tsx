"use client";

import { ChevronRight, Loader2, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ConflictStatusChip } from "@/components/officer/conflict-status";
import { SourceWatcher } from "@/components/officer/source-watcher";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { ConflictSummary } from "@/lib/officer";
import { cn } from "@/lib/utils";

export default function PolicyMirrorPage() {
  const { t } = useI18n();
  const [items, setItems] = useState<ConflictSummary[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(() => {
    api<ConflictSummary[]>("/officer/conflicts")
      .then(setItems)
      .catch((e: Error) => toast.error(e.message));
  }, []);

  useEffect(load, [load]);

  async function scan() {
    setScanning(true);
    try {
      const r = await api<{ analysed: number; found: number }>("/officer/conflicts/scan", { method: "POST" });
      toast.success(`${t("pm.scanDone")}: ${r.found} / ${r.analysed}`);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setScanning(false);
    }
  }

  async function reset() {
    setConfirmReset(false);
    try {
      await api<void>("/officer/demo/reset", { method: "POST" });
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{t("nav.mirror")}</h1>
          <p className="mt-1 text-muted-foreground">{t("pm.sub")}</p>
        </div>
        <Button size="xl" onClick={scan} disabled={scanning}>
          {scanning ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          {scanning ? t("pm.scanning") : t("pm.scan")}
        </Button>
      </div>

      <SourceWatcher onNewConflicts={load} />

      {items === null ? (
        <div className="h-40 animate-pulse rounded-2xl bg-muted" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-muted-foreground">{t("pm.empty")}</div>
      ) : (
        <ul className="space-y-3">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={`/officer/conflicts/${c.id}`}
                className={cn(
                  "flex items-center gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-brand/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  c.status === "no_conflict" && "opacity-75",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {c.rule_id} · v{c.rule_version}
                    {c.applied_version ? ` → v${c.applied_version}` : ""}
                  </p>
                  <p className="mt-0.5 font-medium text-ink">{c.rule_title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{c.headline}</p>
                </div>
                <ConflictStatusChip status={c.status} />
                <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4 text-sm">
        {confirmReset ? (
          <>
            <span>{t("pm.resetConfirm")}</span>
            <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
              {t("rp.cancel")}
            </Button>
            <Button variant="destructive" size="sm" onClick={reset}>
              {t("pm.reset")}
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setConfirmReset(true)}>
            <RotateCcw aria-hidden />
            {t("pm.reset")}
          </Button>
        )}
      </div>
    </div>
  );
}
