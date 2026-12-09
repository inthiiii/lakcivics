"use client";

import { AlertTriangle, ArrowLeft, Copy, Lock, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { loadForm, type FormField } from "@/lib/checks";
import { useI18n, type StringKey } from "@/lib/i18n";
import { pick } from "@/lib/services";

const noop = () => () => {};

/** Details read from the documents, laid out to copy onto the official form. Lives in this tab only. */
export default function FormPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useI18n();
  // sessionStorage is only in the browser; on the server there is no form.
  const raw = useSyncExternalStore(noop, () => sessionStorage.getItem(`lakcivics.form.${id}`), () => null);
  const form: FormField[] | null = raw ? loadForm(id) : null;
  const docName = (d: string | null) => (d ? t(`fdoc.${d}` as StringKey) ?? d : "");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href={`/app/checks/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("form.back")}
      </Link>
      <div>
        <h1 className="text-3xl font-semibold">{t("form.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("form.sub")}</p>
      </div>

      {!form ? (
        <p className="rounded-2xl border bg-unknown-container/50 p-5 text-unknown-on">{t("form.none")}</p>
      ) : (
        <>
          <dl className="divide-y rounded-2xl border bg-card">
            {form.map((f) => (
              <div key={f.field} className="grid gap-1 px-5 py-4 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="text-sm text-muted-foreground">{pick(f.label, lang)}</dt>
                <dd>
                  {f.value ? (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium break-words text-ink">{f.value}</p>
                        <p className="text-xs text-muted-foreground">
                          {t("form.from")}: {docName(f.doc_type)}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="print:hidden"
                        aria-label={`${t("dg.copy")}: ${pick(f.label, lang)}`}
                        onClick={() => navigator.clipboard.writeText(f.value ?? "").then(() => toast.success(t("dg.copied")))}
                      >
                        <Copy aria-hidden />
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">{t("form.missing")}</p>
                  )}
                  {f.alternatives.length > 0 && (
                    <div className="mt-2 rounded-xl bg-review-container/50 p-3 text-sm text-review-on">
                      <p className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="size-4" aria-hidden />
                        {t("form.disagree")}
                      </p>
                      <ul className="mt-1 space-y-0.5">
                        <li>
                          {f.value} <span className="text-xs">({docName(f.doc_type)})</span>
                        </li>
                        {f.alternatives.map((a) => (
                          <li key={a.value}>
                            {a.value} <span className="text-xs">({docName(a.doc_type)})</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <Button size="lg" onClick={() => window.print()}>
              <Printer aria-hidden />
              {t("form.print")}
            </Button>
          </div>
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("form.private")}
          </p>
        </>
      )}
      <p className="text-xs text-muted-foreground">{t("form.notOfficial")} {t("prototype")}</p>
    </div>
  );
}
