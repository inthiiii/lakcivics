"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Building2, Languages, Loader2, MapPinned, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { homeFor, type Lang, type Role, DISTRICTS } from "@/lib/api";
import { LANGS, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";


type Mode = "login" | "register";

export function AuthScreen({ initialMode }: { initialMode: Mode }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>(initialMode);
  const { status, profile } = useAuth();
  const router = useRouter();
  const reduce = useReducedMotion();

  // Signed in with a profile: go to the right portal.
  useEffect(() => {
    if (status === "ready" && profile) router.replace(homeFor(profile.role));
  }, [status, profile, router]);

  // Signed in with Google but no profile yet: show the register layout's second step.
  const effectiveMode: Mode = status === "needs-profile" ? "register" : mode;

  function switchMode(next: Mode) {
    setMode(next);
    // Keep the URL in step without remounting, so the panels animate across.
    window.history.replaceState(null, "", next === "login" ? "/login" : "/register");
  }

  const spring = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 260, damping: 32 };
  const isRegister = effectiveMode === "register";

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-4 py-6 md:py-10">
      <div className="flex w-full max-w-5xl flex-col overflow-hidden rounded-3xl border bg-card shadow-[0_24px_64px_-24px_rgb(15_38_69/0.25)] md:min-h-[620px] md:flex-row">
        <motion.section
          layout
          transition={spring}
          className={cn("relative md:w-1/2", isRegister ? "md:order-2" : "md:order-1")}
        >
          <BrandPanel />
        </motion.section>
        <motion.section
          layout
          transition={spring}
          className={cn(
            "flex flex-col justify-center px-6 py-8 sm:px-10 md:w-1/2 md:py-12",
            isRegister ? "md:order-1" : "md:order-2",
          )}
        >
          <div className="mb-8 flex items-center justify-between gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg text-sm text-muted-foreground outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ArrowLeft className="size-4" aria-hidden />
              {t("auth.backHome")}
            </Link>
            <LanguageSwitcher />
          </div>
          <motion.div
            key={effectiveMode + (status === "needs-profile" ? "-2" : "")}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: reduce ? 0 : 0.15 }}
            className="mx-auto w-full max-w-sm"
          >
            {status === "needs-profile" ? (
              <ProfileStep />
            ) : (
              <SignInStep mode={effectiveMode} onSwitch={switchMode} />
            )}
          </motion.div>
        </motion.section>
      </div>
    </main>
  );
}

function BrandPanel() {
  const { t } = useI18n();
  return (
    <div className="relative h-full overflow-hidden bg-ink px-6 py-8 text-white sm:px-10 md:py-12">
      {/* Soft lotus-leaf shapes from the logo colours. Decorative only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-[#1A66D9] opacity-50 blur-3xl" />
        <div className="absolute -bottom-28 -right-16 size-96 rounded-full bg-[#1E8E5A] opacity-40 blur-3xl" />
        <div className="absolute right-16 top-24 size-40 rounded-full bg-[#F2A900] opacity-20 blur-3xl" />
      </div>
      <div className="relative flex h-full flex-col">
        <Link href="/" aria-label={t("auth.backHome")} className="w-fit rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-white/60">
          <Logo inverted />
        </Link>
        <h2 className="mt-6 text-3xl leading-tight font-semibold text-white md:mt-16 md:text-4xl">{t("tagline")}</h2>
        <div className="glass mt-8 hidden rounded-2xl p-5 md:block" style={{ background: "rgb(255 255 255 / 0.08)", borderColor: "rgb(255 255 255 / 0.16)" }}>
          <ul className="space-y-4 text-[0.95rem] text-[#DCE6F5]">
            <li className="flex gap-3">
              <BadgeCheck className="mt-0.5 size-5 shrink-0 text-[#6DD5A0]" aria-hidden />
              {t("brand.b1")}
            </li>
            <li className="flex gap-3">
              <MapPinned className="mt-0.5 size-5 shrink-0 text-[#8AB4F8]" aria-hidden />
              {t("brand.b2")}
            </li>
            <li className="flex gap-3">
              <Languages className="mt-0.5 size-5 shrink-0 text-[#FDD663]" aria-hidden />
              {t("brand.b3")}
            </li>
          </ul>
        </div>
        <p className="mt-auto hidden pt-10 text-xs text-[#9FB3CF] md:block">{t("prototype")}</p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function SignInStep({ mode, onSwitch }: { mode: Mode; onSwitch: (m: Mode) => void }) {
  const { t } = useI18n();
  const { status, error, signInWithGoogle, startDemo } = useAuth();
  const [busy, setBusy] = useState<null | "google" | Role>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const isRegister = mode === "register";

  async function google() {
    setBusy("google");
    await signInWithGoogle();
    setBusy(null);
  }

  async function demo(role: Role) {
    setBusy(role);
    setDemoError(null);
    try {
      await startDemo(role);
    } catch (e) {
      setDemoError(e instanceof Error ? e.message : "Couldn't start the demo. Try again.");
      setBusy(null);
    }
  }

  if (status === "unconfigured") {
    return (
      <div className="rounded-2xl border border-review/40 bg-review-container p-5 text-sm text-review-on">
        <p className="font-semibold">Sign-in isn&apos;t set up yet</p>
        <p className="mt-1">
          Add the Firebase web config to <code>frontend/.env.local</code> (see <code>.env.example</code>), then restart the
          dev server.
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-semibold">{isRegister ? t("auth.create") : t("auth.welcome")}</h1>
      <p className="mt-2 text-muted-foreground">{isRegister ? t("auth.createSub") : t("auth.welcomeSub")}</p>

      <Button
        size="xl"
        variant="outline"
        className="mt-8 w-full border-[#DADCE0] bg-white text-[#1F1F1F] hover:bg-[#F8FAFD]"
        onClick={google}
        disabled={busy !== null || status === "loading"}
      >
        {busy === "google" || status === "loading" ? <Loader2 className="size-5 animate-spin" /> : <GoogleIcon />}
        {t("auth.google")}
      </Button>

      {(error || demoError) && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error ?? demoError}
        </p>
      )}

      <div className="my-8 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {t("auth.or")}
        <span className="h-px flex-1 bg-border" />
      </div>

      <p className="text-sm font-medium text-ink">{t("auth.demoTitle")}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button size="xl" variant="secondary" onClick={() => demo("citizen")} disabled={busy !== null}>
          {busy === "citizen" ? <Loader2 className="animate-spin" /> : <UserRound />}
          {t("auth.demoCitizen")}
        </Button>
        <Button size="xl" variant="secondary" onClick={() => demo("officer")} disabled={busy !== null}>
          {busy === "officer" ? <Loader2 className="animate-spin" /> : <Building2 />}
          {t("auth.demoOfficer")}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("auth.demoNote")}</p>

      <button
        type="button"
        onClick={() => onSwitch(isRegister ? "login" : "register")}
        className="mt-10 text-sm font-medium text-brand underline-offset-4 hover:underline"
      >
        {isRegister ? t("auth.toLogin") : t("auth.toRegister")}
      </button>
    </div>
  );
}

function ProfileStep() {
  const { t, lang } = useI18n();
  const { user, saveProfile, signOut } = useAuth();
  // The landing page's "I work at a public office" button links to /register?as=officer.
  const [role, setRole] = useState<Role>(() =>
    new URLSearchParams(window.location.search).get("as") === "officer" ? "officer" : "citizen",
  );
  const [language, setLanguage] = useState<Lang>(lang);
  const [district, setDistrict] = useState<string>("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (role === "officer" && !invite.trim()) {
      setError("Enter your officer invite code.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveProfile({ role, language, district: district || null, invite_code: invite.trim() || undefined });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create your account. Try again.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="text-sm font-medium text-brand">{user?.email}</p>
      <h1 className="mt-1 text-3xl font-semibold">{t("auth.oneMore")}</h1>
      <p className="mt-2 text-muted-foreground">{t("auth.oneMoreSub")}</p>

      <fieldset className="mt-8">
        <legend className="text-sm font-medium text-ink">{t("auth.iam")}</legend>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {(["citizen", "officer"] as Role[]).map((r) => (
            <label
              key={r}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                role === r ? "border-brand bg-brand-container text-ink" : "hover:bg-muted",
              )}
            >
              <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
              {r === "citizen" ? <UserRound className="size-4 text-brand" aria-hidden /> : <ShieldCheck className="size-4 text-brand" aria-hidden />}
              {r === "citizen" ? t("auth.citizen") : t("auth.officer")}
            </label>
          ))}
        </div>
      </fieldset>

      {role === "officer" && (
        <div className="mt-5">
          <Label htmlFor="invite">{t("auth.invite")}</Label>
          <Input
            id="invite"
            value={invite}
            onChange={(e) => {
              setInvite(e.target.value);
              setError(null);
            }}
            autoComplete="off"
            className="mt-2 h-11"
          />
          <p className="mt-1 text-xs text-muted-foreground">{t("auth.inviteHint")}</p>
        </div>
      )}

      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-ink">{t("auth.language")}</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {LANGS.map((l) => (
            <label
              key={l.code}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center rounded-xl border text-sm transition-colors",
                "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                language === l.code ? "border-brand bg-brand-container text-ink" : "hover:bg-muted",
              )}
            >
              <input type="radio" name="language" value={l.code} checked={language === l.code} onChange={() => setLanguage(l.code)} className="sr-only" />
              {l.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-5">
        <Label htmlFor="district">{t("auth.district")}</Label>
        <select
          id="district"
          value={district}
          onChange={(e) => setDistrict(e.target.value)}
          className="mt-2 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">{t("auth.districtNone")}</option>
          {DISTRICTS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-muted-foreground">{t("auth.districtHint")}</p>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      <Button type="submit" size="xl" className="mt-8 w-full" disabled={saving}>
        {saving && <Loader2 className="animate-spin" />}
        {t("auth.finish")}
      </Button>
      <button type="button" onClick={signOut} className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-ink">
        {t("signOut")}
      </button>
    </form>
  );
}
