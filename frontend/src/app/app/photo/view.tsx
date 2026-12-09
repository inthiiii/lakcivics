"use client";

import { Camera, CircleCheck, CircleHelp, CircleX, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { modelLabel } from "@/components/preflight/run-progress";
import { ReadAloud } from "@/components/preflight/read-aloud";
import { Button } from "@/components/ui/button";
import { api, API_URL } from "@/lib/api";
import { getFirebaseAuth } from "@/lib/firebase";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type PhotoRule = { id: string; title: string; text: string };
type Finding = { rule_id: string; result: "ok" | "fix" | "unclear"; note: string };
type Result = { is_portrait: boolean; findings: Finding[]; summary: string; model: string; latency_ms: number };

const ICON = { ok: CircleCheck, fix: CircleX, unclear: CircleHelp };
const TONE = { ok: "text-success", fix: "text-danger", unclear: "text-muted-foreground" };

export default function PhotoCheckPage() {
  const { t, lang } = useI18n();
  const [rules, setRules] = useState<PhotoRule[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<PhotoRule[]>("/checks/photo/rules").then(setRules).catch(() => setRules([]));
  }, []);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  function choose(f: File | null) {
    setFile(f);
    setResult(null);
    setError(null);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  async function run() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("language", lang);
      body.set("file", file, file.name);
      const token = await getFirebaseAuth().currentUser?.getIdToken();
      const res = await fetch(`${API_URL}/checks/photo`, {
        method: "POST",
        body,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof data?.detail === "string" ? data.detail : t("ph.error"));
      setResult(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map(rules.map((r) => [r.id, r]));

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-3xl font-semibold">{t("ph.title")}</h1>
        <p className="mt-1 text-muted-foreground">{t("ph.sub")}</p>
      </div>

      <div className="flex flex-col gap-5 rounded-3xl border bg-card p-5 sm:flex-row sm:items-center">
        <div className="flex size-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-muted">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL, never uploaded anywhere else
            <img src={preview} alt={t("ph.previewAlt")} className="size-full object-cover" />
          ) : (
            <Camera className="size-10 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="flex-1 space-y-3">
          <label className="block">
            <span className="text-sm font-medium text-ink">{t("ph.choose")}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="user"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-container file:px-4 file:py-2 file:font-medium file:text-ink"
            />
          </label>
          <Button size="lg" onClick={run} disabled={!file || busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Camera aria-hidden />}
            {busy ? t("ph.checking") : t("ph.run")}
          </Button>
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
            {t("ph.privacy")}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border border-danger/30 bg-danger-container/50 p-4 text-danger-on">
          {error}
        </p>
      )}

      {result && (
        <section aria-live="polite" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-lg text-ink">{result.is_portrait ? result.summary : t("ph.notPortrait")}</p>
            <ReadAloud text={result.summary} lang={lang} />
          </div>
          {result.is_portrait && (
            <ul className="space-y-2">
              {result.findings.map((f) => {
                const Icon = ICON[f.result];
                return (
                  <li key={f.rule_id} className="flex items-start gap-3 rounded-2xl border bg-card p-4">
                    <Icon className={cn("mt-0.5 size-5 shrink-0", TONE[f.result])} aria-hidden />
                    <div>
                      <p className="font-medium text-ink">{byId.get(f.rule_id)?.title ?? f.rule_id}</p>
                      <p className="text-sm text-muted-foreground">{f.note}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            {t("ph.advisory")} · {modelLabel(result.model)} · {(result.latency_ms / 1000).toFixed(1)} s
          </p>
        </section>
      )}

      {!result && rules.length > 0 && (
        <details className="rounded-2xl border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-medium text-ink">{t("ph.rules")}</summary>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
            {rules.map((r) => (
              <li key={r.id}>
                <span className="text-ink">{r.title}.</span> {r.text.replace(/^DRAFT:\s*/, "")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
