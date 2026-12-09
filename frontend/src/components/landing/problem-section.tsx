"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { Building2, CircleCheck, CircleX, FileStack, Quote, Route, ScrollText, Split, Users } from "lucide-react";
import { API_URL, type Lang } from "@/lib/api";
import { useI18n, type StringKey } from "@/lib/i18n";
import { POLL } from "@/lib/landing-data";
import { cn } from "@/lib/utils";

type Facts = { rules: number; documents: number; office_types: number; source_disagreements: number | null };

const LOCALE: Record<Lang, string> = { en: "en-LK", si: "si-LK", ta: "ta-LK" };

function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

/** The problem in numbers: facts counted from the published rules, an illustrative journey, a cost calculator
 * with the visitor's own numbers, and the team poll once it's counted. No invented statistics. */
export function ProblemSection() {
  const { t } = useI18n();
  const [facts, setFacts] = useState<Facts | null>(null);
  useEffect(() => {
    fetch(`${API_URL}/stats/problem`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setFacts)
      .catch(() => setFacts(null));
  }, []);

  const tiles: { value: number | null | undefined; label: StringKey; icon: typeof ScrollText }[] = [
    { value: facts?.rules, label: "ld.pRules", icon: ScrollText },
    { value: facts?.documents, label: "ld.pDocs", icon: FileStack },
    { value: facts?.office_types, label: "ld.pOffices", icon: Building2 },
    { value: facts?.source_disagreements, label: "ld.pConflicts", icon: Split },
  ];

  return (
    <section className="scroll-mt-20 bg-ink px-4 py-16 text-white md:py-24">
      <div className="mx-auto w-full max-w-6xl">
        <Reveal>
          <h2 className="font-heading text-3xl font-semibold tracking-tight text-white md:text-4xl">{t("ld.probTitle")}</h2>
          <p className="mt-3 max-w-2xl text-lg text-white/70">{t("ld.pLead")}</p>
        </Reveal>

        <div className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {tiles.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.06}>
              <div className="h-full rounded-3xl border border-white/10 bg-white/5 p-6">
                <s.icon className="size-5 text-[#8AB4F8]" aria-hidden />
                <p className="mt-4 font-heading text-5xl font-semibold tabular-nums text-white">
                  {s.value ?? <span className="inline-block h-10 w-16 animate-pulse rounded-lg bg-white/10 align-middle" />}
                </p>
                <p className="mt-1 text-white/70">{t(s.label)}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <p className="mt-3 text-sm text-white/50">{t("ld.pFactsNote")}</p>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <Reveal>
            <Journey />
          </Reveal>
          <Reveal delay={0.08}>
            <CostCalculator />
          </Reveal>
        </div>

        <Poll />
      </div>
    </section>
  );
}

function Journey() {
  const { t } = useI18n();
  const without: { key: StringKey; bad: boolean }[] = [
    { key: "ld.pS1", bad: true },
    { key: "ld.pS2", bad: false },
    { key: "ld.pS3", bad: false },
  ];
  return (
    <div className="h-full rounded-3xl border border-white/10 bg-white/5 p-6">
      <p className="flex items-center gap-2 font-semibold text-white">
        <Route className="size-5 text-[#FDD663]" aria-hidden />
        {t("ld.pStoryTitle")}
      </p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <p className="flex items-baseline justify-between text-sm text-white/60">
            {t("ld.pWithout")}
            <span className="font-heading text-2xl font-semibold text-[#F6AEA9]">
              3 <span className="text-sm font-normal">{t("ld.pTrips")}</span>
            </span>
          </p>
          <ol className="mt-3 space-y-3">
            {without.map((s, i) => (
              <li key={s.key} className="flex gap-3 text-sm text-white/85">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    s.bad ? "bg-[#F6AEA9] text-ink" : "bg-white/15 text-white",
                  )}
                >
                  {s.bad ? <CircleX className="size-4" aria-hidden /> : i + 1}
                </span>
                {t(s.key)}
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-[#81C995]/30">
          <p className="flex items-baseline justify-between text-sm text-white/60">
            {t("ld.pWith")}
            <span className="font-heading text-2xl font-semibold text-[#81C995]">
              2 <span className="text-sm font-normal">{t("ld.pTrips")}</span>
            </span>
          </p>
          <ol className="mt-3 space-y-3">
            {(["ld.pW1", "ld.pW2"] as const).map((k, i) => (
              <li key={k} className="flex gap-3 text-sm text-white/85">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#81C995] text-xs font-semibold text-ink">
                  {i === 0 ? <CircleCheck className="size-4" aria-hidden /> : <Route className="size-3.5" aria-hidden />}
                </span>
                {t(k)}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-5 text-xs text-white/50">{t("ld.pStoryNote")}</p>
    </div>
  );
}

function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <label htmlFor={id} className="text-white/70">
          {label}
        </label>
        <span className="font-semibold tabular-nums text-white">{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 w-full accent-[#8AB4F8]"
      />
    </div>
  );
}

function CostCalculator() {
  const { t, lang } = useI18n();
  const [hours, setHours] = useState(4);
  const [fare, setFare] = useState(400);
  const [wage, setWage] = useState(2500);
  const [trips, setTrips] = useState(2);
  const nf = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 0 });
  // A working day is taken as 8 hours, so a 4-hour trip costs half a day's earnings.
  const lost = trips * (fare + (wage * Math.min(hours, 8)) / 8);
  return (
    <div className="h-full rounded-3xl border border-white/10 bg-white/5 p-6">
      <p className="font-semibold text-white">{t("ld.pCostTitle")}</p>
      <div className="mt-5 space-y-4">
        <Slider id="pc-hours" label={t("ld.pCostHours")} value={hours} min={1} max={10} step={0.5} onChange={setHours} format={(v) => `${v} h`} />
        <Slider id="pc-fare" label={t("ld.pCostFare")} value={fare} min={0} max={4000} step={50} onChange={setFare} format={(v) => `Rs ${nf.format(v)}`} />
        <Slider id="pc-wage" label={t("ld.pCostWage")} value={wage} min={0} max={10000} step={100} onChange={setWage} format={(v) => `Rs ${nf.format(v)}`} />
        <Slider id="pc-trips" label={t("ld.pCostTrips")} value={trips} min={1} max={5} step={1} onChange={setTrips} format={(v) => String(v)} />
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3" aria-live="polite">
        <div className="rounded-2xl bg-white/8 p-4">
          <p className="font-heading text-3xl font-semibold tabular-nums text-[#FDD663]">{nf.format(trips * hours)} h</p>
          <p className="text-xs text-white/60">{t("ld.pCostTime")}</p>
        </div>
        <div className="rounded-2xl bg-white/8 p-4">
          <p className="font-heading text-3xl font-semibold tabular-nums text-[#FDD663]">Rs {nf.format(lost)}</p>
          <p className="text-xs text-white/60">{t("ld.pCostMoney")}</p>
        </div>
      </div>
      <p className="mt-3 text-xs text-white/50">{t("ld.pCostNote")}</p>
    </div>
  );
}

function Poll() {
  const { t, lang } = useI18n();
  const nf = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 1 });
  if (POLL.responses === null) {
    return <p className="mt-10 max-w-2xl text-sm text-white/50">{t("ld.probPending")}</p>;
  }
  const stats: { value: string; label: StringKey; icon: typeof Users }[] = [
    { value: nf.format(POLL.responses), label: "ld.statResponses", icon: Users },
    ...(POLL.avgTrips !== null ? [{ value: nf.format(POLL.avgTrips), label: "ld.statTrips" as StringKey, icon: Route }] : []),
    ...(POLL.wastedShare !== null ? [{ value: `${Math.round(POLL.wastedShare * 100)}%`, label: "ld.statWasted" as StringKey, icon: CircleX }] : []),
  ];
  return (
    <div className="mt-12">
      <h3 className="text-xl font-semibold text-white">{t("ld.pPollTitle")}</h3>
      <p className="mt-1 text-white/60">{t("ld.probQuestion")}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-3xl border border-white/10 bg-white/5 p-6">
            <s.icon className="size-5 text-[#8AB4F8]" aria-hidden />
            <p className="mt-4 font-heading text-5xl font-semibold text-white">{s.value}</p>
            <p className="mt-1 text-white/70">{t(s.label)}</p>
          </div>
        ))}
      </div>
      {POLL.quotes.length > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {POLL.quotes.slice(0, 2).map((q) => (
            <figure key={q.name} className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <Quote className="size-5 text-ai" aria-hidden />
              <blockquote className="mt-3 text-lg">{q.quote}</blockquote>
              <figcaption className="mt-3 text-sm text-white/60">— {q.name}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <p className="mt-4 text-sm text-white/50">{t("ld.pollNote")}</p>
    </div>
  );
}
