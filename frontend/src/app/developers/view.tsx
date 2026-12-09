"use client";

import { ExternalLink, Info, Loader2, Play } from "lucide-react";
import { useState } from "react";
import { PublicShell } from "@/components/landing/public-shell";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/api";
import { useI18n, type StringKey } from "@/lib/i18n";

const ENDPOINTS: { path: string; example: string; key: StringKey }[] = [
  { path: "/api/v1/services", example: "/api/v1/services", key: "dev.e1" },
  { path: "/api/v1/services/{service_id}", example: "/api/v1/services/nic", key: "dev.e2" },
  { path: "/api/v1/services/{service_id}/rules", example: "/api/v1/services/passport/rules", key: "dev.e3" },
  { path: "/api/v1/services/{service_id}/estimate", example: "/api/v1/services/driving_licence/estimate", key: "dev.e4" },
  { path: "/api/v1/holidays?days=30", example: "/api/v1/holidays?days=30", key: "dev.e5" },
];

/** Documentation for the public, read-only rules API, with a live "Try it". */
export default function DevelopersPage() {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const [body, setBody] = useState<string>("");
  const [busy, setBusy] = useState(false);

  async function tryIt(example: string) {
    setOpen(example);
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}${example}`);
      const json = await res.json();
      const text = JSON.stringify(json, null, 2);
      setBody(text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text);
    } catch {
      setBody("Couldn't reach the LakCivics server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <h1 className="text-3xl font-semibold md:text-4xl">{t("dev.title")}</h1>
      <p className="mt-3 max-w-3xl text-lg text-muted-foreground">{t("dev.sub")}</p>

      <h2 className="mt-10 text-xl font-semibold">{t("dev.endpoints")}</h2>
      <ul className="mt-3 space-y-3">
        {ENDPOINTS.map((e) => (
          <li key={e.path} className="rounded-2xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-sm">
                  <span className="mr-2 rounded-md bg-success-container px-1.5 py-0.5 text-xs font-semibold text-success-on">GET</span>
                  {e.path}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{t(e.key)}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void tryIt(e.example)}>
                {busy && open === e.example ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
                {t("dev.try")}
              </Button>
            </div>
            {open === e.example && !busy && (
              <pre className="mt-3 max-h-80 overflow-auto rounded-xl bg-ink p-4 text-xs text-white">
                <code>{`GET ${e.example}\n\n${body}`}</code>
              </pre>
            )}
          </li>
        ))}
      </ul>

      <pre className="mt-8 overflow-x-auto rounded-xl bg-ink p-4 text-sm text-white">
        <code>{`curl ${API_URL}/api/v1/services/passport/rules`}</code>
      </pre>
      <a
        href={`${API_URL}/docs#/public%20api%20v1`}
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
      >
        OpenAPI
        <ExternalLink className="size-3.5" aria-hidden />
      </a>
      <p className="mt-8 flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("dev.note")}
      </p>
    </PublicShell>
  );
}
