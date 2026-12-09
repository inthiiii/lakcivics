"use client";

import { ExternalLink, Loader2, Radar } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { parseUtc } from "@/lib/officer";
import { cn } from "@/lib/utils";

type Circular = { id: string; rule_id: string; title: string; url: string; published_at: string; seen_at: string; conflict_id: string | null; status: string };
type Page = { url: string; name: string; status: string; checked_at?: string | null; changed_at?: string | null };
type WatchStatus = { feed_items: number; pending: string[]; circulars: Circular[]; pages: Page[] };

const PAGE_TONE: Record<string, string> = {
  changed: "bg-review-container text-review-on",
  unreachable: "bg-danger-container text-danger-on",
  unchanged: "bg-success-container text-success-on",
  first_seen: "bg-brand-container text-ink",
  unchecked: "bg-muted text-muted-foreground",
};

/** Watches the circulars feed and department pages; a new circular starts a comparison by itself. */
export function SourceWatcher({ onNewConflicts }: { onNewConflicts: () => void }) {
  const { t } = useI18n();
  const [data, setData] = useState<WatchStatus | null>(null);
  const [busy, setBusy] = useState<"feed" | "live" | null>(null);

  const load = useCallback(() => {
    api<WatchStatus>("/officer/watch")
      .then(setData)
      .catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  async function run(live: boolean) {
    setBusy(live ? "live" : "feed");
    try {
      const r = await api<{ new_circulars: Circular[] }>(`/officer/watch/run?live=${live}`, { method: "POST" });
      const n = r.new_circulars.filter((c) => c.status !== "failed").length;
      const failed = r.new_circulars.length - n;
      if (failed) toast.error(t("sw.failed"));
      else toast.success(n ? t("sw.found").replace("{n}", String(n)) : t("sw.nothing"));
      load();
      if (n) onNewConflicts();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="sw-title" className="rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="sw-title" className="flex items-center gap-2 text-lg font-semibold">
            <Radar className="size-5 text-brand" aria-hidden />
            {t("sw.title")}
          </h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t("sw.sub")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => run(false)} disabled={busy !== null}>
            {busy === "feed" ? <Loader2 className="animate-spin" aria-hidden /> : <Radar aria-hidden />}
            {t("sw.run")}
          </Button>
          <Button variant="outline" onClick={() => run(true)} disabled={busy !== null}>
            {busy === "live" && <Loader2 className="animate-spin" aria-hidden />}
            {t("sw.runLive")}
          </Button>
        </div>
      </div>

      {data && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-ink">
              {t("sw.feed")} · {data.pending.length} {t("sw.pending")}
            </p>
            <ul className="mt-2 space-y-2">
              {data.circulars.length === 0 && <li className="rounded-xl bg-surface p-3 text-sm text-muted-foreground">{t("sw.none")}</li>}
              {data.circulars.map((c) => (
                <li key={c.id} className="rounded-xl bg-surface p-3 text-sm">
                  <p className="font-medium text-ink">{c.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.rule_id} · {c.published_at} · {t("sw.seen")} {parseUtc(c.seen_at).toLocaleString()}
                  </p>
                  {c.conflict_id && (
                    <Link href={`/officer/conflicts/${c.conflict_id}`} className="mt-1 inline-block text-sm font-medium text-brand hover:underline">
                      {t("sw.open")}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-sm font-medium text-ink">{t("sw.pages")}</p>
            <ul className="mt-2 divide-y rounded-xl border">
              {data.pages.map((p) => (
                <li key={p.url} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-ink hover:underline">
                    {p.name}
                    <ExternalLink className="ml-1 inline size-3" aria-hidden />
                  </a>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs", PAGE_TONE[p.status] ?? PAGE_TONE.unchecked)}>
                    {t(`sw.st.${p.status}` as "sw.st.unchecked")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
