"use client";

import { Copy, Download, Info, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, DISTRICTS } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

type Digest = { subject: string; district: string; text: string; html: string };

/** The weekly email an officer would get. Shown as a preview; LakCivics doesn't send email. */
export default function DigestPage() {
  const { t } = useI18n();
  const [district, setDistrict] = useState("Colombo");
  const [digest, setDigest] = useState<Digest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Digest>(`/officer/digest?district=${encodeURIComponent(district)}`)
      .then((d) => {
        setDigest(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [district]);

  function download() {
    if (!digest) return;
    const eml = [
      `Subject: ${digest.subject}`,
      "X-Unsent: 1",
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=utf-8",
      "",
      digest.html,
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([eml], { type: "message/rfc822" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `lakcivics-digest-${new Date().toISOString().slice(0, 10)}.eml`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-semibold">
          <Mail className="size-7 text-brand" aria-hidden />
          {t("dg.title")}
        </h1>
        <p className="mt-2 text-muted-foreground">{t("dg.sub")}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-muted-foreground">{t("dg.district")}</span>
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="mt-1 h-10 rounded-xl border border-input bg-card px-3 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {DISTRICTS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <span className="flex-1" />
        <Button
          variant="outline"
          disabled={!digest}
          onClick={() => digest && navigator.clipboard.writeText(digest.text).then(() => toast.success(t("dg.copied")))}
        >
          <Copy aria-hidden />
          {t("dg.copy")}
        </Button>
        <Button disabled={!digest} onClick={download}>
          <Download aria-hidden />
          {t("dg.download")}
        </Button>
      </div>

      {error && <p className="rounded-2xl border bg-card p-6 text-danger">{error}</p>}
      {digest ? (
        <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
          <div className="border-b bg-surface px-5 py-3 text-sm">
            <span className="text-muted-foreground">Subject: </span>
            <span className="font-medium text-ink">{digest.subject}</span>
          </div>
          {/* The server builds this HTML from counts and rule titles only; sandboxed with no scripts. */}
          <iframe title={digest.subject} srcDoc={digest.html} sandbox="" className="h-[44rem] w-full bg-white" />
        </div>
      ) : (
        !error && <div className="h-96 animate-pulse rounded-2xl bg-muted" />
      )}

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("dg.notSent")}
      </p>
    </div>
  );
}
