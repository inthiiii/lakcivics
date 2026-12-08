"use client";

import { LANGS, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Three-way language toggle. Changes the UI language for this browser. */
export function LanguageSwitcher({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div
      role="radiogroup"
      aria-label="Language"
      className={cn(
        "inline-flex rounded-full border p-0.5 text-sm",
        onDark ? "border-white/15 bg-white/5" : "bg-card",
        className,
      )}
    >
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="radio"
          aria-checked={lang === l.code}
          lang={l.code}
          onClick={() => setLang(l.code)}
          className={cn(
            "min-h-8 rounded-full px-3 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            lang === l.code
              ? onDark
                ? "bg-white text-ink"
                : "bg-ink text-white"
              : onDark
                ? "text-white/75 hover:text-white"
                : "text-muted-foreground hover:text-ink",
          )}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
