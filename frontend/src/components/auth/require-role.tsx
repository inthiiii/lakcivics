"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { homeFor, type Role } from "@/lib/api";

/** Client-side gate for a portal. The backend checks roles again on every request. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { status, profile } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signed-out" || status === "unconfigured") router.replace("/login");
    else if (status === "needs-profile") router.replace("/register");
    else if (status === "ready" && profile && profile.role !== role) router.replace(homeFor(profile.role));
  }, [status, profile, role, router]);

  if (status !== "ready" || profile?.role !== role) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-surface" role="status" aria-live="polite">
        <Loader2 className="size-6 animate-spin text-brand" aria-hidden />
        <span className="sr-only">Loading</span>
      </div>
    );
  }
  return <>{children}</>;
}
