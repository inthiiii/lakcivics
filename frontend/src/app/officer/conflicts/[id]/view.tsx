"use client";

import { ArrowLeft, ArrowRight, Check, Copy, CornerUpLeft, ExternalLink, Loader2, Megaphone, Pencil, Play, Sparkles, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConflictStatusChip } from "@/components/officer/conflict-status";
import { modelLabel } from "@/components/preflight/run-progress";
import { StatusChip } from "@/components/preflight/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { DOC_TYPES, OFFICE_TYPES, type ConflictDetail, type PublicNotice, type ProposedChange, type Replay, type RuleData } from "@/lib/officer";
import { cn } from "@/lib/utils";

const FIELDS: (keyof ProposedChange)[] = ["title", "condition", "required_docs", "fields", "office_type", "excerpt", "action"];

export default function ConflictPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const [c, setC] = useState<ConflictDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ConflictDetail>(`/officer/conflicts/${id}`)
      .then(setC)
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <p className="mx-auto max-w-xl py-16 text-center">{error}</p>;
  if (!c) return <div className="mx-auto h-96 max-w-6xl animate-pulse rounded-3xl bg-muted" />;

  const [a, b] = c.passages;
  const stale = c.current_version !== null && c.current_version !== c.rule_version && (c.status === "open" || c.status === "sent_back");

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <Link href="/officer/conflicts" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {t("nav.mirror")}
      </Link>

      <header>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">
            {c.rule_id} · v{c.rule_version}
          </p>
          <ConflictStatusChip status={c.status} />
        </div>
        <h1 className="mt-1 text-3xl font-semibold">{c.rule_title}</h1>
        <p className="mt-2 max-w-3xl text-lg text-muted-foreground">{c.analysis.headline}</p>
      </header>

      {stale && (
        <p className="flex items-center gap-2 rounded-2xl border border-review/40 bg-review-container/50 p-4 text-sm text-review-on">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {t("pm.stale")}
        </p>
      )}

      {/* Sources side by side */}
      <section>
        <h2 className="text-xl font-semibold">{t("pm.sources")}</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {a && <SourceCard tag={t("pm.older")} passage={a} quotes={c.analysis.quotes_a} tone="a" />}
          {b && <SourceCard tag={t("pm.newer")} passage={b} quotes={c.analysis.quotes_b} tone="b" />}
        </div>
      </section>

      {/* Gemini analysis */}
      <section className="rounded-3xl border border-ai/40 bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Sparkles className="size-5 text-ai" aria-hidden />
            {t("pm.analysis")}
          </h2>
          <span className="text-xs text-muted-foreground">
            {modelLabel(c.trace.model)} · {((c.trace.latency_ms ?? 0) / 1000).toFixed(1)} s · {c.analysis.confidence} confidence
          </span>
        </div>
        {c.analysis.differences.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-4 font-medium" />
                  <th className="py-2 pr-4 font-medium">{t("pm.older")}</th>
                  <th className="py-2 font-medium">{t("pm.newer")}</th>
                </tr>
              </thead>
              <tbody>
                {c.analysis.differences.map((d, i) => (
                  <tr key={i} className="border-t align-top">
                    <th className="py-2.5 pr-4 text-left font-medium text-ink">{d.aspect}</th>
                    <td className="py-2.5 pr-4 text-muted-foreground">{d.source_a}</td>
                    <td className="py-2.5 text-ink">{d.source_b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
          <div>
            <dt className="font-medium text-ink">{t("pm.dates")}</dt>
            <dd className="mt-0.5 text-muted-foreground">{c.analysis.date_note}</dd>
          </div>
          <div>
            <dt className="font-medium text-ink">{t("pm.scope")}</dt>
            <dd className="mt-0.5 text-muted-foreground">{c.analysis.scope_note}</dd>
          </div>
        </dl>
        <p className="mt-4 rounded-2xl bg-surface p-4 text-ink">{c.analysis.recommendation}</p>
        <p className="mt-3 text-xs text-muted-foreground">{t("pm.advisory")}</p>
      </section>

      {c.rule && <Decision conflict={c} rule={c.rule} onChange={setC} />}

      {c.status === "approved" && <NoticePanel conflict={c} onChange={setC} />}

      {c.cases.length > 0 && <Impact cases={c.cases} ruleId={c.rule_id} />}
    </div>
  );
}

function Highlighted({ text, quotes }: { text: string; quotes: string[] }) {
  const parts = useMemo(() => {
    const qs = quotes.filter(Boolean).sort((x, y) => y.length - x.length);
    if (qs.length === 0) return [text];
    const pattern = new RegExp(`(${qs.map((q) => q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
    return text.split(pattern);
  }, [text, quotes]);
  return (
    <>
      {parts.map((p, i) =>
        quotes.includes(p) ? (
          <mark key={i} className="rounded bg-review-container px-0.5 text-ink">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function SourceCard({ tag, passage, quotes, tone }: { tag: string; passage: ConflictDetail["passages"][number]; quotes: string[]; tone: "a" | "b" }) {
  return (
    <article className={cn("flex flex-col rounded-2xl border bg-card p-5", tone === "b" && "border-brand/40")}>
      <div className="flex items-center justify-between gap-2">
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", tone === "b" ? "bg-brand-container text-ink" : "bg-muted text-muted-foreground")}>
          {tag} · {passage.effective_date}
        </span>
        <span className="text-xs text-muted-foreground">{passage.source_id}</span>
      </div>
      <p className="mt-3 text-sm font-medium text-ink">{passage.source?.title ?? passage.source_id}</p>
      <p className="text-xs text-muted-foreground">
        {passage.source?.publisher} · {passage.scope}
      </p>
      <blockquote className="mt-3 flex-1 border-l-2 pl-3 leading-relaxed text-ink">
        <Highlighted text={passage.text} quotes={quotes} />
      </blockquote>
      {passage.source?.url && (
        <a href={passage.source.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs text-brand hover:underline">
          {new URL(passage.source.url).hostname}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      )}
    </article>
  );
}

function show(v: unknown): ReactNode {
  if (Array.isArray(v)) return v.length ? v.join(", ") : <em className="text-muted-foreground">none</em>;
  if (v === undefined || v === null || v === "") return <em className="text-muted-foreground">none</em>;
  return String(v);
}

function Decision({ conflict, rule, onChange }: { conflict: ConflictDetail; rule: RuleData; onChange: (c: ConflictDetail) => void }) {
  const { t } = useI18n();
  const suggested = conflict.analysis.proposed_change;
  const [draft, setDraft] = useState<ProposedChange>(() => (suggested ? { ...suggested } : {}));
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const changed = FIELDS.filter((f) => draft[f] !== undefined && draft[f] !== null && JSON.stringify(draft[f]) !== JSON.stringify(rule[f]));
  const decidable = conflict.status === "open" || conflict.status === "sent_back";
  const stale = conflict.current_version !== conflict.rule_version;

  async function decide(decision: "approve" | "reject" | "send_back") {
    setBusy(decision);
    try {
      const proposed = Object.fromEntries(changed.map((f) => [f, draft[f]]));
      const res = await api<ConflictDetail>(`/officer/conflicts/${conflict.id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, note, mark_verified: verified, proposed: decision === "approve" ? proposed : null }),
      });
      onChange(res);
      toast.success(t(`pm.status.${res.status}`));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-3xl border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{t("pm.change")}</h2>
        {decidable && (
          <Button variant="outline" size="sm" onClick={() => setEditing((e) => !e)}>
            <Pencil aria-hidden />
            {t("pm.edit")}
          </Button>
        )}
      </div>

      {!decidable ? null : changed.length === 0 && !editing ? (
        <p className="mt-3 text-muted-foreground">{t("pm.noChange")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium" />
                <th className="py-2 pr-4 font-medium">
                  {t("pm.current")} v{rule.version}
                </th>
                <th className="py-2 font-medium">
                  {t("pm.proposed")} v{rule.version + 1}
                </th>
              </tr>
            </thead>
            <tbody>
              {changed.map((f) => (
                <tr key={f} className="border-t align-top">
                  <th className="py-2.5 pr-4 text-left font-mono text-xs font-medium text-ink">{f}</th>
                  <td className="py-2.5 pr-4 text-muted-foreground line-through decoration-danger/50">{show(rule[f])}</td>
                  <td className="py-2.5 text-ink">
                    <span className="rounded bg-success-container/60 px-1">{show(draft[f])}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && decidable && <ChangeEditor rule={rule} draft={draft} setDraft={setDraft} />}

      {decidable ? (
        <div className="mt-6 space-y-4 border-t pt-5">
          <div>
            <Label htmlFor="note">{t("pm.note")}</Label>
            <textarea
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={1000}
              className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" />
            {t("pm.verified")}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="xl" onClick={() => decide("approve")} disabled={!!busy || changed.length === 0 || stale}>
              {busy === "approve" ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
              {t("pm.approve")}
              {rule.version + 1}
            </Button>
            <Button size="xl" variant="outline" onClick={() => decide("send_back")} disabled={!!busy || !note.trim()} title={!note.trim() ? t("pm.note") : undefined}>
              <CornerUpLeft aria-hidden />
              {t("pm.sendBack")}
            </Button>
            <Button size="xl" variant="ghost" onClick={() => decide("reject")} disabled={!!busy}>
              <X aria-hidden />
              {t("pm.reject")}
            </Button>
          </div>
        </div>
      ) : (
        conflict.reviewed_by && (
          <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">
            {t("pm.decided")}: <span className="font-medium text-ink">{t(`pm.status.${conflict.status}`)}</span>
            {conflict.applied_version ? ` → ${conflict.rule_id} v${conflict.applied_version}` : ""} · {conflict.reviewed_by}
            {conflict.review_note ? ` · “${conflict.review_note}”` : ""}
          </p>
        )
      )}
    </section>
  );
}

function ChangeEditor({ rule, draft, setDraft }: { rule: RuleData; draft: ProposedChange; setDraft: (d: ProposedChange) => void }) {
  const val = <K extends keyof ProposedChange>(k: K) => (draft[k] ?? rule[k]) as RuleData[K];
  const set = <K extends keyof ProposedChange>(k: K, v: ProposedChange[K]) => setDraft({ ...draft, [k]: v });
  const docs = val("required_docs");
  const area = "mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
  return (
    <div className="mt-5 grid gap-4 rounded-2xl bg-surface p-4 md:grid-cols-2">
      <div className="md:col-span-2">
        <Label htmlFor="e-title">title</Label>
        <Input id="e-title" value={val("title")} onChange={(e) => set("title", e.target.value)} className="mt-1.5 h-10 bg-background" />
      </div>
      <div>
        <Label htmlFor="e-cond">condition</Label>
        <Input id="e-cond" value={val("condition")} onChange={(e) => set("condition", e.target.value)} className="mt-1.5 h-10 bg-background font-mono" />
      </div>
      <div>
        <Label htmlFor="e-office">office_type</Label>
        <select id="e-office" value={val("office_type")} onChange={(e) => set("office_type", e.target.value as RuleData["office_type"])} className={cn(area, "h-10")}>
          {OFFICE_TYPES.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>
      <fieldset className="md:col-span-2">
        <legend className="text-sm font-medium">required_docs</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {DOC_TYPES.map((d) => {
            const on = docs.includes(d);
            return (
              <label key={d} className={cn("cursor-pointer rounded-full border px-3 py-1 text-xs has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50", on ? "border-brand bg-brand-container text-ink" : "bg-background")}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => set("required_docs", on ? docs.filter((x) => x !== d) : [...docs, d])} />
                {d}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="md:col-span-2">
        <Label htmlFor="e-fields">fields (comma separated)</Label>
        <Input
          id="e-fields"
          value={val("fields").join(", ")}
          onChange={(e) => set("fields", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))}
          className="mt-1.5 h-10 bg-background font-mono"
        />
      </div>
      <div>
        <Label htmlFor="e-excerpt">excerpt</Label>
        <textarea id="e-excerpt" rows={4} value={val("excerpt")} onChange={(e) => set("excerpt", e.target.value)} className={area} />
      </div>
      <div>
        <Label htmlFor="e-action">action</Label>
        <textarea id="e-action" rows={4} value={val("action")} onChange={(e) => set("action", e.target.value)} className={area} />
      </div>
    </div>
  );
}

function Impact({ cases, ruleId }: { cases: { id: string; label: string }[]; ruleId: string }) {
  const { t } = useI18n();
  const [results, setResults] = useState<Record<string, Replay>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function rerun(caseId: string) {
    setBusy(caseId);
    try {
      const r = await api<Replay>("/officer/replay", { method: "POST", body: JSON.stringify({ case_id: caseId }) });
      setResults((m) => ({ ...m, [caseId]: r }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section>
      <h2 className="text-xl font-semibold">{t("pm.impact")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("pm.impactSub")}</p>
      <div className="mt-4 space-y-4">
        {cases.map((c) => {
          const r = results[c.id];
          const beforeRule = r?.before.find((x) => x.rule_id === ruleId);
          const afterRule = r?.after.find((x) => x.rule_id === ruleId);
          const cleared = beforeRule?.result === "blocker" && afterRule?.result === "ready";
          return (
            <div key={c.id} className="rounded-2xl border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-ink">{c.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.id}
                    {r ? ` · ${r.district}` : ""}
                  </p>
                </div>
                <Button variant="outline" onClick={() => rerun(c.id)} disabled={busy === c.id}>
                  {busy === c.id ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
                  {t("pm.rerun")}
                </Button>
              </div>
              {r && beforeRule && afterRule && (
                <div className={cn("mt-4 flex flex-wrap items-center gap-3 rounded-xl p-3", cleared ? "bg-success-container/50" : "bg-surface")}>
                  <span className="text-sm text-muted-foreground">{t("pm.original")}</span>
                  <StatusChip outcome={beforeRule.result} />
                  <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                  <span className="text-sm text-muted-foreground">
                    {t("pm.now")} (v{afterRule.version})
                  </span>
                  <StatusChip outcome={afterRule.result} />
                  {cleared && <span className="text-sm font-medium text-success-on">· {t("pm.cleared")}</span>}
                  <p className="w-full text-sm text-muted-foreground">{afterRule.reason}</p>
                </div>
              )}
              {r && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">All {r.after.length} checks</summary>
                  <ul className="mt-2 divide-y rounded-xl border">
                    {r.after.map((x) => {
                      const prev = r.before.find((y) => y.rule_id === x.rule_id);
                      return (
                        <li key={x.rule_id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                          <span className="min-w-0 flex-1">
                            {x.title} <span className="text-xs text-muted-foreground">v{x.version}</span>
                          </span>
                          {prev && prev.result !== x.result && <StatusChip outcome={prev.result} className="opacity-60" />}
                          {prev && prev.result !== x.result && <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />}
                          <StatusChip outcome={x.result} />
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** After approval: Gemini drafts a citizen notice in all three languages for the officer to review and copy. */
function NoticePanel({ conflict, onChange }: { conflict: ConflictDetail; onChange: (c: ConflictDetail) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"en" | "si" | "ta">("en");
  const notice = conflict.notice;

  async function draft() {
    setBusy(true);
    try {
      const n = await api<PublicNotice>(`/officer/conflicts/${conflict.id}/notice`, { method: "POST" });
      onChange({ ...conflict, notice: n });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!notice) return;
    const n = notice[tab];
    await navigator.clipboard.writeText(`${n.title}\n\n${n.body}`);
    toast.success(t("pn.copied"));
  }

  return (
    <section className="rounded-3xl border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Megaphone className="size-5 text-brand" aria-hidden />
          {t("pn.title")}
        </h2>
        <Button variant={notice ? "outline" : "default"} onClick={draft} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          {notice ? t("pn.redraft") : t("pn.draft")}
        </Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("pn.sub")}</p>
      {notice && (
        <div className="mt-4">
          <div role="tablist" aria-label={t("pn.title")} className="inline-flex rounded-full bg-muted p-1">
            {(["en", "si", "ta"] as const).map((l) => (
              <button
                key={l}
                role="tab"
                aria-selected={tab === l}
                onClick={() => setTab(l)}
                className={cn("rounded-full px-4 py-1.5 text-sm", tab === l ? "bg-card font-medium text-ink shadow-sm" : "text-muted-foreground")}
              >
                {l === "en" ? "English" : l === "si" ? "සිංහල" : "தமிழ்"}
              </button>
            ))}
          </div>
          <article lang={tab} className="mt-4 rounded-2xl border bg-surface p-5">
            <h3 className="text-lg font-semibold text-ink">{notice[tab].title}</h3>
            <p className="mt-2 whitespace-pre-line text-ink">{notice[tab].body}</p>
          </article>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {t("pn.review")} · {modelLabel(notice.model ?? null)}
            </p>
            <Button variant="ghost" size="sm" onClick={copy}>
              <Copy aria-hidden />
              {t("pn.copy")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
