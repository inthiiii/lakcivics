"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth/auth-provider";
import { AccessibilityProvider } from "@/components/shell/accessibility-menu";
import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/lib/i18n";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <AuthProvider>
        <AccessibilityProvider>
          {children}
          <Toaster position="top-center" />
        </AccessibilityProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
