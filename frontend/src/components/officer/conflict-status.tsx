"use client";

import { CircleCheck, CircleDashed, CircleX, CornerUpLeft, GitCompareArrows } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ConflictStatus } from "@/lib/officer";
import { cn } from "@/lib/utils";

const STYLE: Record<ConflictStatus, { icon: typeof CircleCheck; cls: string }> = {
  open: { icon: GitCompareArrows, cls: "bg-review-container text-review-on" },
  sent_back: { icon: CornerUpLeft, cls: "bg-unknown-container text-unknown-on" },
  approved: { icon: CircleCheck, cls: "bg-success-container text-success-on" },
  rejected: { icon: CircleX, cls: "bg-muted text-muted-foreground" },
  no_conflict: { icon: CircleDashed, cls: "bg-muted text-muted-foreground" },
};

export function ConflictStatusChip({ status, className }: { status: ConflictStatus; className?: string }) {
  const { t } = useI18n();
  const { icon: Icon, cls } = STYLE[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", cls, className)}>
      <Icon className="size-3.5" aria-hidden />
      {t(`pm.status.${status}`)}
    </span>
  );
}
