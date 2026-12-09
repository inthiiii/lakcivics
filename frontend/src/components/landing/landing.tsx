"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Bot,
  Building2,
  Camera,
  ChevronDown,
  FileCheck2,
  FileText,
  FolderGit2,
  Flame,
  KeyRound,
  ListChecks,
  MapPinned,
  Quote,
  Route,
  ScanSearch,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Split,
  UserRoundCheck,
  Users,
  Waypoints,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/brand/logo";
import { LoopDiagram } from "@/components/landing/loop-diagram";
import { OfficesMap } from "@/components/landing/offices-map";
import { MoreSection, ServicesSection } from "@/components/landing/services-section";
import { ReadinessRing, StatusChip } from "@/components/preflight/status";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { buttonVariants } from "@/components/ui/button";
import { homeFor } from "@/lib/api";
import { useI18n, type StringKey } from "@/lib/i18n";
import { POLL, REPO_URL } from "@/lib/landing-data";
import { cn } from "@/lib/utils";

export function Landing() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <Nav />
      <main className="flex-1">
        <Hero />
        <Problem />
        <Citizens />
        <ServicesSection />
        <Officers />
        <MapSection />
        <LoopSection />
        <MoreSection />
        <Privacy />
        <BuiltWith />
        <Faq />
      </main>
      <Footer />
    </div>
  );
}

/* ---------- Shared bits ---------- */

function Section({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn("scroll-mt-20 px-4 py-16 md:py-24", className)}>
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </section>
  );
}

function Heading({ title, sub, className }: { title: string; sub?: string; className?: string }) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <h2 className="font-heading text-3xl font-semibold tracking-tight text-ink md:text-4xl">{title}</h2>
      {sub && <p className="mt-3 text-lg text-muted-foreground">{sub}</p>}
    </div>
  );
}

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

function useHomeLink(): string | null {
  const { status, profile } = useAuth();
  return status === "ready" && profile ? homeFor(profile.role) : null;
}

/* ---------- Nav ---------- */

function Nav() {
  const { t } = useI18n();
  const home = useHomeLink();
  const links: [string, StringKey][] = [
    ["#how", "ld.navHow"],
    ["#offices", "ld.navOffices"],
    ["#privacy", "ld.navPrivacy"],
    ["#faq", "ld.navFaq"],
  ];
  return (
    <header className="sticky top-0 z-40 px-3 pt-3">
      <nav className="glass mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-2xl px-4 py-2.5 shadow-sm">
        <Link href="/" aria-label="LakCivics home">
          <Logo />
        </Link>
        <div className="hidden items-center gap-6 text-sm text-muted-foreground lg:flex">
          {links.map(([href, key]) => (
            <a key={href} href={href} className="transition-colors hover:text-ink">
              {t(key)}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher className="hidden sm:inline-flex" />
          <Link href={home ?? "/login"} className={buttonVariants({ size: "lg" })}>
            {home ? t("ld.openApp") : t("ld.signIn")}
          </Link>
        </div>
      </nav>
    </header>
  );
}

/* ---------- 1. Hero ---------- */

function Hero() {
  const { t, lang } = useI18n();
  const home = useHomeLink();
  const reduce = useReducedMotion();
  return (
    <section className="relative overflow-hidden px-4 pt-12 pb-16 md:pt-20 md:pb-24">
      {/* Soft shapes instead of photos: no real offices, officials or national emblem. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-0">
        <div className="absolute -top-32 -left-24 size-[480px] rounded-full bg-brand-container blur-3xl" />
        <div className="absolute top-40 -right-32 size-[420px] rounded-full bg-success-container blur-3xl" />
        <div className="absolute bottom-0 left-1/3 size-[260px] rounded-full bg-review-container/70 blur-3xl" />
      </div>

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <LanguageSwitcher className="mb-5 sm:hidden" />
          <p className="flex w-fit items-center gap-2 rounded-full border bg-card/80 px-3 py-1 text-sm text-muted-foreground">
            <Sparkles className="size-4 text-ai" aria-hidden />
            {t("ld.heroEyebrow")}
          </p>
          <h1 className={cn("mt-5 font-heading leading-[1.15] font-semibold tracking-tight text-balance text-ink sm:text-5xl lg:text-6xl", lang === "en" ? "text-4xl" : "text-[1.75rem] lg:text-5xl")}>
            {t("tagline")}
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">{t("ld.heroSub")}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href={home ?? "/register"} className={cn(buttonVariants({ size: "xl" }), "h-auto min-h-12 px-6 py-2 text-base whitespace-normal")}>
              <FileCheck2 aria-hidden />
              {t("ld.ctaCitizen")}
            </Link>
            <Link
              href={home ?? "/register?as=officer"}
              className={cn(buttonVariants({ size: "xl", variant: "outline" }), "h-auto min-h-12 bg-card px-6 py-2 text-base whitespace-normal")}
            >
              <Building2 aria-hidden />
              {t("ld.ctaOfficer")}
            </Link>
          </div>
          {!home && (
            <Link href="/login" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
              {t("ld.ctaDemo")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </motion.div>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24, rotate: -1 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ duration: 0.6, delay: 0.15 }}
        >
          <HeroReport />
        </motion.div>
      </div>
    </section>
  );
}

function HeroReport() {
  const { t } = useI18n();
  return (
    <div aria-hidden className="relative mx-auto max-w-md">
      <div className="rounded-3xl border bg-card p-6 shadow-[0_32px_80px_-32px_rgb(15_38_69/0.35)]">
        <div className="flex items-center gap-4">
          <ReadinessRing value={2 / 3} size={84} />
          <div>
            <p className="text-sm text-muted-foreground">{t("ld.mockTitle")}</p>
            <p className="mt-0.5 font-heading text-xl font-semibold text-ink">{t("ld.mockReadiness")}</p>
          </div>
        </div>
        <ul className="mt-6 space-y-3">
          <MockRow outcome="ready" text={t("ld.mock1")} />
          <MockRow outcome="blocker" text={t("ld.mock2")} />
          <MockRow outcome="review" text={t("ld.mock3")} />
        </ul>
        <p className="mt-5 flex items-center gap-1.5 border-t pt-4 text-xs text-muted-foreground">
          <ScrollText className="size-3.5" />
          {t("ld.mockSource")}
        </p>
      </div>
      <div className="glass absolute -bottom-5 -left-4 flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-medium text-ink shadow-lg sm:-left-8">
        <MapPinned className="size-4 text-brand" />
        {t("ld.cit3")}
      </div>
    </div>
  );
}

function MockRow({ outcome, text }: { outcome: "ready" | "blocker" | "review"; text: string }) {
  return (
    <li className="flex flex-col gap-1.5 rounded-xl bg-surface p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <span className="text-sm text-ink">{text}</span>
      <StatusChip outcome={outcome} className="shrink-0 self-start whitespace-nowrap sm:self-auto" />
    </li>
  );
}

/* ---------- 2. Problem ---------- */

function Problem() {
  const { t, lang } = useI18n();
  const counted = POLL.responses !== null;
  const fmt = new Intl.NumberFormat(lang === "en" ? "en-LK" : lang === "si" ? "si-LK" : "ta-LK", { maximumFractionDigits: 1 });
  const stats: { value: string; label: StringKey; icon: typeof Users }[] = counted
    ? [
        { value: fmt.format(POLL.responses ?? 0), label: "ld.statResponses", icon: Users },
        ...(POLL.avgTrips !== null ? [{ value: fmt.format(POLL.avgTrips), label: "ld.statTrips" as StringKey, icon: Route }] : []),
        ...(POLL.wastedShare !== null
          ? [{ value: `${Math.round(POLL.wastedShare * 100)}%`, label: "ld.statWasted" as StringKey, icon: Flame }]
          : []),
      ]
    : [];

  return (
    <Section className="bg-ink text-white">
      <Reveal>
        <h2 className="font-heading text-3xl font-semibold tracking-tight text-white md:text-4xl">{t("ld.probTitle")}</h2>
        <p className="mt-3 max-w-2xl text-lg text-white/70">{t("ld.probQuestion")}</p>
      </Reveal>
      {counted ? (
        <>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {stats.map((s, i) => (
              <Reveal key={s.label} delay={i * 0.08}>
                <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                  <s.icon className="size-5 text-[#8AB4F8]" aria-hidden />
                  <p className="mt-4 font-heading text-5xl font-semibold text-white">{s.value}</p>
                  <p className="mt-1 text-white/70">{t(s.label)}</p>
                </div>
              </Reveal>
            ))}
          </div>
          {POLL.quotes.length > 0 && (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {POLL.quotes.slice(0, 2).map((q) => (
                <Reveal key={q.name}>
                  <figure className="h-full rounded-3xl border border-white/10 bg-white/5 p-6">
                    <Quote className="size-5 text-ai" aria-hidden />
                    <blockquote className="mt-3 text-lg">{q.quote}</blockquote>
                    <figcaption className="mt-3 text-sm text-white/60">— {q.name}</figcaption>
                  </figure>
                </Reveal>
              ))}
            </div>
          )}
          <p className="mt-6 text-sm text-white/50">{t("ld.pollNote")}</p>
        </>
      ) : (
        <Reveal>
          <p className="mt-10 max-w-2xl rounded-3xl border border-dashed border-white/20 p-6 text-white/70">{t("ld.probPending")}</p>
        </Reveal>
      )}
    </Section>
  );
}

/* ---------- 3. Citizens ---------- */

function StepCard({ n, title, body, children, delay }: { n: number; title: string; body: string; children: ReactNode; delay: number }) {
  return (
    <Reveal delay={delay} className="h-full">
      <article className="flex h-full flex-col rounded-3xl border bg-card p-6">
        <div aria-hidden className="mb-6 flex min-h-40 flex-1 items-center justify-center rounded-2xl bg-surface p-4">
          {children}
        </div>
        <p className="text-sm font-medium text-brand">{n}</p>
        <h3 className="mt-1 font-heading text-xl font-semibold text-ink">{title}</h3>
        <p className="mt-2 text-muted-foreground">{body}</p>
      </article>
    </Reveal>
  );
}

function Citizens() {
  const { t } = useI18n();
  return (
    <Section id="how">
      <Reveal>
        <Heading title={t("ld.citTitle")} sub={t("ld.citSub")} />
      </Reveal>
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        <StepCard n={1} title={t("ld.cit1")} body={t("ld.cit1d")} delay={0}>
          <div className="grid w-full max-w-60 grid-cols-3 gap-2">
            {[FileText, KeyRound, Camera].map((Icon, i) => (
              <div key={i} className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border bg-card shadow-sm">
                <Icon className="size-6 text-brand" />
                <span className="h-1 w-8 rounded bg-muted" />
                <span className="h-1 w-5 rounded bg-muted" />
              </div>
            ))}
          </div>
        </StepCard>
        <StepCard n={2} title={t("ld.cit2")} body={t("ld.cit2d")} delay={0.08}>
          <div className="w-full max-w-60 space-y-2">
            {(["ready", "blocker", "review"] as const).map((o) => (
              <div key={o} className="flex items-center justify-between rounded-xl border bg-card px-3 py-2 shadow-sm">
                <span className="h-1.5 w-16 rounded bg-muted" />
                <StatusChip outcome={o} />
              </div>
            ))}
          </div>
        </StepCard>
        <StepCard n={3} title={t("ld.cit3")} body={t("ld.cit3d")} delay={0.16}>
          <div className="relative w-full max-w-60 space-y-3 pl-4">
            <span className="absolute top-3 bottom-3 left-[27px] w-0.5 bg-brand/30" />
            {[1, 2, 3].map((i) => (
              <div key={i} className="relative flex items-center gap-3">
                <span className="z-10 flex size-6 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">{i}</span>
                <span className="flex-1 rounded-xl border bg-card px-3 py-2 shadow-sm">
                  <span className="block h-1.5 w-20 rounded bg-muted" />
                </span>
              </div>
            ))}
          </div>
        </StepCard>
      </div>
    </Section>
  );
}

/* ---------- 4. Officers ---------- */

function Officers() {
  const { t } = useI18n();
  return (
    <Section id="offices" className="bg-brand-container/40">
      <Reveal>
        <Heading title={t("ld.offTitle")} sub={t("ld.offSub")} />
      </Reveal>
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        <StepCard n={1} title={t("ld.off1")} body={t("ld.off1d")} delay={0}>
          <div className="w-full max-w-60 space-y-2.5">
            {[92, 58, 34].map((w, i) => (
              <div key={w}>
                <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                  <span className="h-1.5 w-20 self-center rounded bg-muted" />
                  <span>{[41, 26, 15][i]}</span>
                </div>
                <div className="h-2.5 rounded-full bg-muted">
                  <div className={cn("h-full rounded-full", i === 0 ? "bg-danger" : "bg-brand/60")} style={{ width: `${w}%` }} />
                </div>
              </div>
            ))}
            <p className="pt-1 text-xs text-muted-foreground">
              {t("ld.offMockRule")} · 41 {t("ld.offMockFails")}
            </p>
          </div>
        </StepCard>
        <StepCard n={2} title={t("ld.off2")} body={t("ld.off2d")} delay={0.08}>
          <div className="grid w-full max-w-64 grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border bg-card p-2.5 shadow-sm">
              <p className="font-medium text-muted-foreground">{t("ld.offMockOld")}</p>
              <p className="mt-2 leading-relaxed">
                … <mark className="rounded bg-danger-container px-0.5 text-danger-on">{t("ld.offMockQuoteA")}</mark> …
              </p>
            </div>
            <div className="rounded-xl border bg-card p-2.5 shadow-sm">
              <p className="font-medium text-muted-foreground">{t("ld.offMockNew")}</p>
              <p className="mt-2 leading-relaxed">
                … <mark className="rounded bg-success-container px-0.5 text-success-on">{t("ld.offMockQuoteB")}</mark> …
              </p>
            </div>
            <p className="col-span-2 flex items-center gap-1 text-muted-foreground">
              <Split className="size-3.5 text-ai" /> Gemini
            </p>
          </div>
        </StepCard>
        <StepCard n={3} title={t("ld.off3")} body={t("ld.off3d")} delay={0.16}>
          <div className="w-full max-w-60 space-y-2">
            <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-xs text-muted-foreground line-through shadow-sm">
              v1 · {t("ld.offMockQuoteA")}
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-success/40 bg-card px-3 py-2 text-xs text-ink shadow-sm">
              v2 · {t("ld.offMockQuoteB")}
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-success-container px-2.5 py-1 text-xs font-medium text-success-on">
              <BadgeCheck className="size-3.5" />
              {t("ld.offMockApproved")}
            </span>
          </div>
        </StepCard>
      </div>
    </Section>
  );
}

/* ---------- 5. Map ---------- */

function MapSection() {
  const { t } = useI18n();
  return (
    <Section>
      <Reveal>
        <Heading title={t("ld.mapTitle")} sub={t("ld.mapSub")} />
      </Reveal>
      <Reveal className="mt-10">
        <OfficesMap />
      </Reveal>
    </Section>
  );
}

/* ---------- 6. Loop ---------- */

function LoopSection() {
  const { t } = useI18n();
  return (
    <Section className="bg-brand-container/40">
      <div className="grid items-center gap-10 md:grid-cols-[1fr_1.2fr]">
        <Reveal>
          <Heading title={t("ld.loopTitle")} sub={t("ld.loopSub")} />
        </Reveal>
        <LoopDiagram />
      </div>
    </Section>
  );
}

/* ---------- 7. Privacy ---------- */

function Privacy() {
  const { t } = useI18n();
  const items: [StringKey, StringKey, typeof ShieldCheck][] = [
    ["ld.priv1", "ld.priv1d", UserRoundCheck],
    ["ld.priv2", "ld.priv2d", ScrollText],
    ["ld.priv3", "ld.priv3d", BadgeCheck],
    ["ld.priv4", "ld.priv4d", MapPinned],
    ["ld.priv5", "ld.priv5d", ShieldCheck],
    ["ld.priv6", "ld.priv6d", Sparkles],
  ];
  return (
    <Section id="privacy">
      <Reveal>
        <Heading title={t("ld.privTitle")} />
      </Reveal>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([title, body, Icon], i) => (
          <Reveal key={title} delay={(i % 3) * 0.06} className="h-full">
            <div className="h-full rounded-3xl border bg-card p-6">
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-container text-brand">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 font-heading text-lg font-semibold text-ink">{t(title)}</h3>
              <p className="mt-1.5 text-muted-foreground">{t(body)}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

/* ---------- 8. Built with Google AI ---------- */

function BuiltWith() {
  const { t } = useI18n();
  const items: [string, StringKey, typeof Bot][] = [
    ["Gemini", "ld.builtGemini", Sparkles],
    ["Gemini embeddings", "ld.builtEmbed", ScanSearch],
    ["Gemma", "ld.builtGemma", Bot],
    ["Agent Development Kit", "ld.builtAdk", Waypoints],
    ["Firebase Authentication", "ld.builtFirebase", KeyRound],
  ];
  return (
    <Section className="bg-brand-container/40">
      <Reveal>
        <Heading title={t("ld.builtTitle")} />
      </Reveal>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {items.map(([name, body, Icon], i) => (
          <Reveal key={name} delay={i * 0.06} className="h-full">
            <div className="h-full rounded-3xl border bg-card p-6">
              <Icon className="size-6 text-brand" aria-hidden />
              <h3 className="mt-4 font-heading text-lg font-semibold text-ink">{name}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{t(body)}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

/* ---------- 9. FAQ + footer ---------- */

function Faq() {
  const { t } = useI18n();
  const qs: [StringKey, StringKey][] = [
    ["ld.q1", "ld.a1"],
    ["ld.q2", "ld.a2"],
    ["ld.q3", "ld.a3"],
    ["ld.q4", "ld.a4"],
    ["ld.q5", "ld.a5"],
  ];
  return (
    <Section id="faq">
      <div className="grid gap-10 md:grid-cols-[1fr_2fr]">
        <Heading title={t("ld.faqTitle")} />
        <div className="divide-y rounded-3xl border bg-card">
          {qs.map(([q, a]) => (
            <details key={q} className="group px-6 py-1">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink outline-none focus-visible:underline [&::-webkit-details-marker]:hidden">
                {t(q)}
                <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="pb-5 text-muted-foreground">{t(a)}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

function Footer() {
  const { t } = useI18n();
  return (
    <footer className="bg-ink px-4 py-10 text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo inverted />
          <p className="mt-3 text-sm text-white/70">{t("ld.footerBuilt")}</p>
          <p className="mt-1 text-sm font-medium text-white">{t("prototype")}</p>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <LanguageSwitcher onDark />
          <a href={REPO_URL} className="inline-flex items-center gap-2 text-sm text-white/80 hover:text-white" target="_blank" rel="noreferrer">
            <FolderGit2 className="size-4" aria-hidden /> GitHub
          </a>
          <Link href="/login" className="inline-flex items-center gap-2 text-sm text-white/80 hover:text-white">
            <ListChecks className="size-4" aria-hidden /> {t("ld.signIn")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
