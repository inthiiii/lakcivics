"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { CheckList } from "@/components/preflight/check-list";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

export default function ChecksPage() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">{t("cl.title")}</h1>
        <Link href="/app/preflight/new" className={buttonVariants({ size: "xl" })}>
          <Plus aria-hidden />
          {t("cl.new")}
        </Link>
      </div>
      <CheckList />
      <p className="text-sm text-muted-foreground">{t("home.privacy")}</p>
    </div>
  );
}
