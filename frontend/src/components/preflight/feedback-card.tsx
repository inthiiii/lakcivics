"use client";

import { CheckCircle2, MessageSquareWarning, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** After the visit: did the checklist match what the office asked for? Sent anonymously, once. */
export function FeedbackCard({
  checkId,
  given,
  items,
}: {
  checkId: string;
  given: "right" | "different" | null | undefined;
  items: { id: string; title: string }[];
}) {
  const { t } = useI18n();
  const [done, setDone] = useState(Boolean(given));
  const [different, setDifferent] = useState(false);
  const [rules, setRules] = useState<Set<string>>(new Set());
  const [missing, setMissing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(verdict: "right" | "different") {
    setBusy(true);
    try {
      await api(`/checks/${checkId}/feedback`, {
        method: "POST",
        body: JSON.stringify({ verdict, rule_ids: [...rules], missing, note: note.trim() || null }),
      });
      setDone(true);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-5 print:hidden" aria-labelledby="fb-title">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("fb.title")}</p>
      <h2 id="fb-title" className="mt-1 text-lg font-semibold">
        {t("fb.q")}
      </h2>
      {done ? (
        <p role="status" className="mt-3 flex items-start gap-2 text-sm text-success-on">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("fb.thanks")}
        </p>
      ) : !different ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void send("right")}>
            <ThumbsUp aria-hidden />
            {t("fb.right")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setDifferent(true)}>
            <MessageSquareWarning aria-hidden />
            {t("fb.different")}
          </Button>
        </div>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send("different");
          }}
        >
          <fieldset>
            <legend className="text-sm font-medium">{t("fb.which")}</legend>
            <div className="mt-2 space-y-1.5">
              {items.map((i) => (
                <label key={i.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-[var(--color-brand)]"
                    checked={rules.has(i.id)}
                    onChange={(e) =>
                      setRules((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.add(i.id);
                        else next.delete(i.id);
                        return next;
                      })
                    }
                  />
                  {i.title}
                </label>
              ))}
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 size-4" checked={missing} onChange={(e) => setMissing(e.target.checked)} />
                {t("fb.missing")}
              </label>
            </div>
          </fieldset>
          <div>
            <label htmlFor="fb-note" className="text-sm font-medium">
              {t("fb.note")}
            </label>
            <textarea
              id="fb-note"
              value={note}
              maxLength={300}
              rows={2}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <p className="text-xs text-muted-foreground">{t("fb.noteHint")}</p>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || (rules.size === 0 && !missing)}>
              {t("fb.send")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDifferent(false)}>
              {t("fam.cancel")}
            </Button>
          </div>
        </form>
      )}
      {!done && <p className="mt-3 text-xs text-muted-foreground">{t("fb.anon")}</p>}
    </section>
  );
}
