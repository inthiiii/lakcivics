import { RequireRole } from "@/components/auth/require-role";
import { OfficerShell } from "@/components/shell/officer-shell";

export default function OfficerLayout({ children }: LayoutProps<"/officer">) {
  return (
    <RequireRole role="officer">
      <OfficerShell>{children}</OfficerShell>
    </RequireRole>
  );
}
