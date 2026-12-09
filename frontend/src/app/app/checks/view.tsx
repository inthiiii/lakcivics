"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CheckList } from "@/components/preflight/check-list";
import { useFamily } from "@/components/preflight/family";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function ChecksPage() {
  const { t } = useI18n();
  const { members } = useFamily();
  const [member, setMember] = useState("");
  const options = [
    { id: "", label: t("fam.all") },
    { id: "me", label: t("fam.me") },
    ...members.map((m) => ({ id: m.id, label: m.name })),
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">{t("cl.title")}</h1>
        <Link href="/app/preflight/new" className={buttonVariants({ size: "xl" })}>
          <Plus aria-hidden />
          {t("cl.new")}
        </Link>
      </div>
      {members.length > 0 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("fam.for")}>
          {options.map((o) => (
            <button
              key={o.id || "all"}
              type="button"
              role="radio"
              aria-checked={member === o.id}
              onClick={() => setMember(o.id)}
              className={cn(
                "h-9 rounded-full border px-4 text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                member === o.id ? "border-brand bg-brand text-white" : "bg-card hover:border-brand/50",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      <CheckList member={member} />
      <p className="text-sm text-muted-foreground">{t("home.privacy")}</p>
    </div>
  );
}
