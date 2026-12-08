"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Option<T extends string | boolean> = { value: T; label: ReactNode; icon?: ReactNode };

/** A group of large radio cards: easy to tap, readable, and keyboard friendly. */
export function ChoiceGroup<T extends string | boolean>({
  name,
  legend,
  hint,
  value,
  onChange,
  options,
  columns = 2,
}: {
  name: string;
  legend: ReactNode;
  hint?: ReactNode;
  value: T | undefined;
  onChange: (v: T) => void;
  options: Option<T>[];
  columns?: 2 | 3;
}) {
  return (
    <fieldset>
      <legend className="text-[0.95rem] font-medium text-ink">{legend}</legend>
      {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      <div className={cn("mt-3 grid gap-3", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {options.map((o) => {
          const checked = value === o.value;
          return (
            <label
              key={String(o.value)}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl border bg-card px-4 py-3 text-sm transition-colors",
                "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                checked ? "border-brand bg-brand-container font-medium text-ink" : "hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name={name}
                checked={checked}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full border-2",
                  checked ? "border-brand" : "border-muted-foreground/50",
                )}
              >
                {checked && <span className="size-2 rounded-full bg-brand" />}
              </span>
              {o.icon}
              {o.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
