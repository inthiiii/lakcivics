"use client";

import { AlertOctagon, Eye, GitCompareArrows, MapPinned } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { useI18n } from "@/lib/i18n";

const TILES = [
  { label: "Blockers this week", icon: AlertOctagon, tone: "bg-danger-container text-danger-on" },
  { label: "Needs review", icon: Eye, tone: "bg-review-container text-review-on" },
  { label: "Open policy conflicts", icon: GitCompareArrows, tone: "bg-brand-container text-ink" },
  { label: "Districts reporting", icon: MapPinned, tone: "bg-success-container text-success-on" },
];

export default function OfficerDashboard() {
  const { t } = useI18n();
  const { profile } = useAuth();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div>
        <p className="text-sm text-muted-foreground">{profile?.district ?? "All districts"}</p>
        <h1 className="mt-1 text-3xl font-semibold">{t("nav.dashboard")}</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {TILES.map(({ label, icon: Icon, tone }) => (
          <div key={label} className="rounded-2xl border bg-card p-5">
            <span className={`flex size-10 items-center justify-center rounded-xl ${tone}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <p className="mt-4 text-sm text-muted-foreground">{label}</p>
            <p className="mt-1 text-3xl font-semibold text-ink">—</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="flex min-h-80 items-center justify-center rounded-2xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground lg:col-span-3">
          District friction map arrives in Phase 4. Districts show numbers only once they have at least 5 events.
        </div>
        <div className="flex min-h-80 items-center justify-center rounded-2xl border border-dashed bg-card p-6 text-center text-sm text-muted-foreground lg:col-span-2">
          Top blockers by rule arrive in Phase 4.
        </div>
      </div>
    </div>
  );
}
