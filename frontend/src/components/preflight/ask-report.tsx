"use client";

import { Loader2, MessageCircleQuestion, Send, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Answer = { answer: string; answerable: boolean; rule_ids: string[]; model: string };
type Turn = { q: string; a?: Answer; error?: string };

/** Ask a question about one report. Answers come only from the report and its rules; nothing is saved. */
export function AskReport({ checkId, ruleTitles }: { checkId: string; ruleTitles: Map<string, string> }) {
  const { t, lang } = useI18n();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(q: string) {
    const text = q.trim();
    if (text.length < 2 || busy) return;
    setBusy(true);
    setQuestion("");
    setTurns((all) => [...all, { q: text }]);
    try {
      const a = await api<Answer>(`/checks/${checkId}/ask`, { method: "POST", body: JSON.stringify({ question: text, language: lang }) });
      setTurns((all) => all.map((turn, i) => (i === all.length - 1 ? { ...turn, a } : turn)));
    } catch (e) {
      setTurns((all) => all.map((turn, i) => (i === all.length - 1 ? { ...turn, error: (e as Error).message } : turn)));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void ask(question);
  }

  return (
    <section className="rounded-2xl border bg-card p-5 print:hidden" aria-labelledby="ask-title">
      <h2 id="ask-title" className="flex items-center gap-2 text-lg font-semibold">
        <MessageCircleQuestion className="size-5 text-ai" aria-hidden />
        {t("ask.title")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("ask.sub")}</p>

      {turns.length > 0 && (
        <ol className="mt-4 space-y-3" aria-live="polite">
          {turns.map((turn, i) => (
            <li key={i} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2 text-sm text-white">{turn.q}</p>
              {turn.a ? (
                <div className={cn("max-w-[90%] rounded-2xl rounded-bl-md px-4 py-3 text-sm", turn.a.answerable ? "bg-surface" : "bg-unknown-container/60")}>
                  {!turn.a.answerable && <p className="mb-1 font-medium text-unknown-on">{t("ask.cant")}</p>}
                  <p className="leading-relaxed text-ink">{turn.a.answer}</p>
                  {turn.a.rule_ids.length > 0 && (
                    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <Sparkles className="size-3.5 text-ai" aria-hidden />
                      {t("ask.sources")}:
                      {turn.a.rule_ids.map((id) => (
                        <span key={id} className="rounded-md bg-card px-1.5 py-0.5 ring-1 ring-border">
                          {ruleTitles.get(id) ?? id} · {id}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              ) : turn.error ? (
                <p role="alert" className="text-sm text-danger">{turn.error}</p>
              ) : (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {t("ask.thinking")}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      {turns.length === 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {(["ask.s1", "ask.s2", "ask.s3"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => void ask(t(k))}
              disabled={busy}
              className="rounded-full border bg-card px-3 py-1.5 text-sm transition-colors hover:border-brand/50 hover:bg-brand-container/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {t(k)}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="mt-4 flex gap-2">
        <label htmlFor="ask-input" className="sr-only">
          {t("ask.title")}
        </label>
        <input
          id="ask-input"
          value={question}
          maxLength={300}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t("ask.placeholder")}
          className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" disabled={busy || question.trim().length < 2} className="h-11">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          {t("ask.send")}
        </Button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">{t("ask.note")}</p>
    </section>
  );
}
