"use client";

import { ArrowLeft, ArrowRight, FileText, FlaskConical, ShieldCheck, Upload, X } from "lucide-react";
import { ServiceIcon } from "@/components/preflight/service-icon";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { ChoiceGroup } from "@/components/preflight/choice";
import { EstimateCard } from "@/components/preflight/estimate-card";
import { FamilyPicker } from "@/components/preflight/family";
import { RunProgress } from "@/components/preflight/run-progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, DISTRICTS } from "@/lib/api";
import { runCheck, saveForm, type Answers, type Estimate, type SampleCase, type Stage, type Trace } from "@/lib/checks";
import { useI18n } from "@/lib/i18n";
import { pick, useServices, type Question, type Service } from "@/lib/services";
import { cn } from "@/lib/utils";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.txt";
const OK_EXT = /\.(pdf|jpe?g|png|webp|txt)$/i;

/** Number answers are kept as typed text until the check starts. */
type Draft = Record<string, string | boolean | undefined>;

function numberOk(q: Question, raw: string | boolean | undefined) {
  if (typeof raw !== "string" || raw.trim() === "") return false;
  const n = Number(raw);
  return Number.isInteger(n) && n >= (q.min ?? 0) && n <= (q.max ?? 10000);
}

function answered(q: Question, raw: string | boolean | undefined) {
  return q.type === "number" ? numberOk(q, raw) : raw !== undefined;
}

function toAnswers(service: Service, draft: Draft): Answers {
  const out: Answers = {};
  for (const q of service.questions) {
    const v = draft[q.id];
    if (v === undefined) continue;
    out[q.id] = q.type === "number" ? Number(v) : v;
  }
  return out;
}

export default function NewCheckPage() {
  const { t, lang } = useI18n();
  const { profile } = useAuth();
  const router = useRouter();
  const reduce = useReducedMotion();

  const { services, failed: servicesFailed } = useServices();
  // ?service=nic picks a service straight away (links from Home and from related rules).
  // This page only renders in the browser, after sign-in, so reading the URL here is safe.
  const [serviceId, setServiceId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("service"));
  const service = services?.find((s) => s.id === serviceId) ?? null;
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [draft, setDraft] = useState<Draft>({});
  const [district, setDistrict] = useState(profile?.district ?? "Colombo");
  const [files, setFiles] = useState<File[]>([]);
  const [sample, setSample] = useState<SampleCase | null>(null);
  const [samples, setSamples] = useState<SampleCase[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<Map<Stage, Trace[]>>(new Map());
  const [runError, setRunError] = useState<string | null>(null);
  const [memberId, setMemberId] = useState<string>(() => new URLSearchParams(window.location.search).get("member") ?? "");
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    if (!serviceId) return;
    api<SampleCase[]>(`/checks/samples?service=${encodeURIComponent(serviceId)}`)
      .then(setSamples)
      .catch(() => setSamples([]));
    api<Estimate>(`/api/v1/services/${encodeURIComponent(serviceId)}/estimate`)
      .then(setEstimate)
      .catch(() => setEstimate(null));
  }, [serviceId]);

  function chooseService(id: string | null) {
    setServiceId(id);
    setDraft({});
    setSample(null);
    setFiles([]);
    setSamples([]);
    setStep(0);
    router.replace(id ? `/app/preflight/new?service=${id}` : "/app/preflight/new", { scroll: false });
  }

  // Each step starts at the top of the page.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }, [step, reduce]);

  const aboutComplete = !!service && service.questions.every((q) => answered(q, draft[q.id]));

  function set(key: string, value: string | boolean) {
    setDraft((d) => ({ ...d, [key]: value }));
    setFormError(null);
    if (sample) setSample(null); // edited answers no longer match the sample
  }

  function pickSample(s: SampleCase) {
    setSample(s);
    setFiles([]);
    setDraft(Object.fromEntries(Object.entries(s.answers).map(([k, v]) => [k, typeof v === "number" ? String(v) : v])));
    setDistrict(s.district);
    setFormError(null);
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list);
    const good = incoming.filter((f) => OK_EXT.test(f.name) && f.size <= MAX_BYTES);
    if (good.length < incoming.length) setFormError(t("pf.badFile"));
    else setFormError(null);
    setSample(null);
    setFiles((prev) => [...prev, ...good].slice(0, 10));
  }

  async function start() {
    if (!aboutComplete || !service) return;
    if (!sample && files.length === 0) {
      setFormError(t("pf.needDocs"));
      return;
    }
    setStep(2);
    setDone(new Map());
    setRunError(null);
    abort.current = new AbortController();
    let finished = false;
    try {
      await runCheck(
        {
          service: service.id,
          answers: toAnswers(service, draft),
          district,
          language: lang,
          files,
          sampleCase: sample?.id,
          memberId: memberId || undefined,
        },
        (e) => {
          if (e.type === "stage") setDone((m) => new Map(m).set(e.agent, e.traces));
          if (e.type === "error") setRunError(e.message);
          if (e.type === "result") {
            finished = true;
            if (e.form) saveForm(e.id, e.form);
            router.replace(`/app/checks/${e.id}`);
          }
        },
        abort.current.signal,
      );
      if (!finished && !abort.current.signal.aborted) setRunError((m) => m ?? t("pf.failed"));
    } catch (e) {
      setRunError(e instanceof Error ? e.message : t("pf.failed"));
    }
  }

  const steps = [t("pf.step1"), t("pf.step2"), t("pf.step3")];
  const slide = reduce
    ? {}
    : { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 }, transition: { duration: 0.22 } };

  return (
    <div className="mx-auto max-w-2xl">
      {!service ? (
        <ServicePicker services={services} failed={servicesFailed} onPick={chooseService} />
      ) : (
        <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-brand-container text-brand">
            <ServiceIcon name={service.icon} className="size-5" />
          </span>
          <div>
            <h1 className="text-3xl font-semibold">{pick(service.name, lang)}</h1>
            <p className="text-sm text-muted-foreground">{service.department}</p>
          </div>
        </div>
        {step < 2 && (
          <Button variant="ghost" size="sm" onClick={() => chooseService(null)}>
            {t("svc.change")}
          </Button>
        )}
      </div>
      <p className="mt-3 text-muted-foreground">{t("pf.sub")}</p>
      {service.status === "draft" && (
        <p className="mt-3 rounded-xl border border-ai/40 bg-review-container/40 px-4 py-2.5 text-sm text-review-on">{t("svc.draftNote")}</p>
      )}

      <ol className="mt-8 flex items-center gap-2" aria-label="Progress">
        {steps.map((label, i) => (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={step === i ? "step" : undefined}>
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                i < step ? "bg-success text-white" : i === step ? "bg-brand text-white" : "bg-muted text-muted-foreground",
              )}
            >
              {i + 1}
            </span>
            <span className={cn("text-sm", i === step ? "font-medium text-ink" : "text-muted-foreground")}>{label}</span>
            {i < steps.length - 1 && <span aria-hidden className="mx-1 h-px flex-1 bg-border" />}
          </li>
        ))}
      </ol>

      <div className="mt-8">
        <AnimatePresence mode="wait" initial={false}>
          {step === 0 && (
            <motion.form
              key="about"
              {...slide}
              className="space-y-7"
              onSubmit={(e) => {
                e.preventDefault();
                if (aboutComplete) setStep(1);
              }}
            >
              <FamilyPicker value={memberId} onChange={setMemberId} />

              {service.questions.map((q) => (
                <QuestionField key={q.id} q={q} value={draft[q.id]} onChange={(v) => set(q.id, v)} />
              ))}

              <div>
                <Label htmlFor="district" className="text-[0.95rem] text-ink">
                  {t("pf.district")}
                </Label>
                <p className="mt-0.5 text-sm text-muted-foreground">{t("pf.districtHint")}</p>
                <select
                  id="district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="mt-3 h-12 w-full max-w-xs rounded-xl border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {estimate && <EstimateCard estimate={estimate} title={t("est.before")} />}

              <div className="flex justify-end border-t pt-6">
                <Button type="submit" size="xl" disabled={!aboutComplete}>
                  {t("common.continue")}
                  <ArrowRight aria-hidden />
                </Button>
              </div>
            </motion.form>
          )}

          {step === 1 && (
            <motion.div key="docs" {...slide} className="space-y-6">
              {sample ? (
                <div className="rounded-2xl border border-ai/40 bg-review-container/40 p-5">
                  <p className="flex items-center gap-2 font-medium text-ink">
                    <FlaskConical className="size-4 text-review-on" aria-hidden />
                    {t("pf.sampleUsing")}: {sample.labels[lang] ?? sample.label}
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {sample.files.map((f) => (
                      <li key={f} className="flex items-center gap-1.5 rounded-lg bg-card px-2.5 py-1 text-sm">
                        <FileText className="size-3.5 text-muted-foreground" aria-hidden />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Button variant="link" className="mt-2 h-auto px-0" onClick={() => setSample(null)}>
                    {t("pf.sampleClear")}
                  </Button>
                </div>
              ) : (
                <>
                  <div>
                    <h2 className="text-lg font-semibold">{t("pf.uploadTitle")}</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">{t("pf.uploadHint")}</p>
                  </div>
                  <Dropzone onFiles={addFiles} label={t("pf.drop")} />
                  {files.length > 0 && (
                    <ul className="space-y-2">
                      {files.map((f, i) => (
                        <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-sm">
                          <FileText className="size-4 shrink-0 text-brand" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{f.name}</span>
                          <span className="text-xs text-muted-foreground">{(f.size / 1024).toFixed(0)} KB</span>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`${t("pf.remove")} ${f.name}`}
                            onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                          >
                            <X aria-hidden />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              {!sample && samples.length > 0 && (
                <div>
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span className="h-px flex-1 bg-border" />
                    {t("pf.or")}
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  <h2 className="mt-5 flex items-center gap-2 font-semibold">
                    <FlaskConical className="size-4 text-review-on" aria-hidden />
                    {t("pf.sampleTitle")}
                  </h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">{t("pf.sampleNote")}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {samples.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => pickSample(s)}
                        className="rounded-xl border bg-card p-3 text-left text-sm transition-colors hover:border-brand/50 hover:bg-brand-container/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <span className="font-medium text-ink">{s.labels[lang] ?? s.label}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {s.district} · {s.files.length} files
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {formError && (
                <p role="alert" className="text-sm text-danger">
                  {formError}
                </p>
              )}

              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                {t("pf.privacy")}
              </p>

              <div className="flex justify-between gap-3 border-t pt-6">
                <Button variant="ghost" size="xl" onClick={() => setStep(0)}>
                  <ArrowLeft aria-hidden />
                  {t("common.back")}
                </Button>
                <Button size="xl" onClick={start} disabled={!sample && files.length === 0}>
                  {t("pf.run")}
                  <ArrowRight aria-hidden />
                </Button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="run" {...slide}>
              <h2 className="text-xl font-semibold">{runError ? t("pf.failed") : t("pf.running")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{runError ?? t("pf.runningSub")}</p>
              <div className="mt-6">
                <RunProgress done={done} failed={!!runError} />
              </div>
              {runError && (
                <div className="mt-6 flex justify-between gap-3">
                  <Button variant="ghost" size="xl" onClick={() => setStep(1)}>
                    <ArrowLeft aria-hidden />
                    {t("pf.edit")}
                  </Button>
                  <Button size="xl" onClick={start}>
                    {t("pf.retry")}
                  </Button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
        </>
      )}
    </div>
  );
}

function QuestionField({ q, value, onChange }: { q: Question; value: string | boolean | undefined; onChange: (v: string | boolean) => void }) {
  const { t, lang } = useI18n();
  if (q.type === "number") {
    const bad = typeof value === "string" && value !== "" && !numberOk(q, value);
    return (
      <div>
        <Label htmlFor={`q-${q.id}`} className="text-[0.95rem] text-ink">
          {pick(q.label, lang)}
        </Label>
        {q.hint && <p className="mt-0.5 text-sm text-muted-foreground">{pick(q.hint, lang)}</p>}
        <Input
          id={`q-${q.id}`}
          inputMode="numeric"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
          aria-invalid={bad}
          aria-describedby={bad ? `q-${q.id}-err` : undefined}
          className="mt-3 h-12 max-w-32 rounded-xl text-base"
        />
        {bad && (
          <p id={`q-${q.id}-err`} className="mt-1 text-sm text-danger">
            {t("pf.numberError")} ({q.min ?? 0}–{q.max ?? 10000})
          </p>
        )}
      </div>
    );
  }
  const options =
    q.type === "bool"
      ? [
          { value: true as string | boolean, label: t("common.yes") },
          { value: false as string | boolean, label: t("common.no") },
        ]
      : q.options.map((o) => ({ value: o.value as string | boolean, label: pick(o.label, lang) }));
  return (
    <ChoiceGroup
      name={q.id}
      legend={pick(q.label, lang)}
      hint={q.hint ? pick(q.hint, lang) : undefined}
      value={value}
      onChange={onChange}
      options={options}
    />
  );
}

function ServicePicker({
  services,
  failed,
  onPick,
}: {
  services: Service[] | null;
  failed: boolean;
  onPick: (id: string) => void;
}) {
  const { t, lang } = useI18n();
  return (
    <div>
      <h1 className="text-3xl font-semibold">{t("svc.choose")}</h1>
      <p className="mt-1 text-muted-foreground">{t("svc.chooseSub")}</p>
      {failed ? (
        <p role="alert" className="mt-8 rounded-2xl border bg-card px-6 py-8 text-center text-danger">
          {t("svc.unavailable")}
        </p>
      ) : !services ? (
        <div className="mt-8 grid gap-3 sm:grid-cols-2" aria-label={t("common.loading")}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {services.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s.id)}
                className="flex h-full w-full items-start gap-4 rounded-2xl border bg-card p-5 text-left transition-colors hover:border-brand/50 hover:bg-brand-container/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-container text-brand">
                  <ServiceIcon name={s.icon} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    {pick(s.name, lang)}
                    {s.status === "draft" && (
                      <span className="rounded-full bg-review-container px-2 py-0.5 text-xs font-medium text-review-on">{t("svc.draft")}</span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">{pick(s.summary, lang)}</span>
                  <span className="mt-2 block text-xs text-muted-foreground">
                    {s.department} · {s.rule_count} {t("svc.rules")}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Dropzone({ onFiles, label }: { onFiles: (f: FileList | null) => void; label: string }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles(e.dataTransfer.files);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors",
        "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
        over ? "border-brand bg-brand-container/50" : "hover:border-brand/50",
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-container text-brand">
        <Upload className="size-5" aria-hidden />
      </span>
      <span className="font-medium text-ink">{label}</span>
      <input
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}
