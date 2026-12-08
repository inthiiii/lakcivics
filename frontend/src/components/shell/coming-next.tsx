import { Hammer } from "lucide-react";

/** Placeholder for screens that arrive in a later build phase. */
export function ComingNext({ title, phase, children }: { title: string; phase: string; children?: React.ReactNode }) {
  return (
    <div>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed bg-card px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-container text-brand">
          <Hammer className="size-6" aria-hidden />
        </span>
        <p className="mt-4 font-medium text-ink">Arrives in {phase}</p>
        {children && <p className="mt-1 max-w-md text-sm text-muted-foreground">{children}</p>}
      </div>
    </div>
  );
}
