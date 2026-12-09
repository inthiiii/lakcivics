"use client";

import { Accessibility, Check } from "lucide-react";
import { MotionConfig } from "motion/react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";

type Size = "md" | "lg" | "xl";
type Prefs = { size: Size; contrast: boolean; motion: boolean };
const KEY = "lakcivics.a11y";
const DEFAULTS: Prefs = { size: "md", contrast: false, motion: false };

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

function apply(p: Prefs) {
  const c = document.documentElement.classList;
  c.toggle("a11y-text-lg", p.size === "lg");
  c.toggle("a11y-text-xl", p.size === "xl");
  c.toggle("a11y-contrast", p.contrast);
  c.toggle("a11y-motion", p.motion);
}

const Ctx = createContext<{ prefs: Prefs; set: (p: Partial<Prefs>) => void } | null>(null);

/** Larger text, stronger contrast and less motion, remembered on this device. */
export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  useEffect(() => {
    const p = read();
    apply(p);
    setPrefs(p); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
  }, []);
  function set(patch: Partial<Prefs>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    apply(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }
  return (
    <Ctx.Provider value={{ prefs, set }}>
      <MotionConfig reducedMotion={prefs.motion ? "always" : "user"}>{children}</MotionConfig>
    </Ctx.Provider>
  );
}

export function AccessibilityMenu() {
  const { t } = useI18n();
  const ctx = useContext(Ctx);
  if (!ctx) return null;
  const { prefs, set } = ctx;
  const sizes: { v: Size; label: string }[] = [
    { v: "md", label: t("a11y.sizeMd") },
    { v: "lg", label: t("a11y.sizeLg") },
    { v: "xl", label: t("a11y.sizeXl") },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label={t("a11y.title")}>
        <Accessibility aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("a11y.size")}</DropdownMenuLabel>
          {sizes.map((s) => (
            <DropdownMenuItem key={s.v} onClick={() => set({ size: s.v })} aria-checked={prefs.size === s.v} role="menuitemradio">
              <Check className={prefs.size === s.v ? "opacity-100" : "opacity-0"} aria-hidden />
              {s.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => set({ contrast: !prefs.contrast })} aria-checked={prefs.contrast} role="menuitemcheckbox">
          <Check className={prefs.contrast ? "opacity-100" : "opacity-0"} aria-hidden />
          {t("a11y.contrast")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => set({ motion: !prefs.motion })} aria-checked={prefs.motion} role="menuitemcheckbox">
          <Check className={prefs.motion ? "opacity-100" : "opacity-0"} aria-hidden />
          {t("a11y.motion")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
