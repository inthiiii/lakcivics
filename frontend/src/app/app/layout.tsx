import { RequireRole } from "@/components/auth/require-role";
import { CitizenShell } from "@/components/shell/citizen-shell";

export default function CitizenLayout({ children }: LayoutProps<"/app">) {
  return (
    <RequireRole role="citizen">
      <CitizenShell>{children}</CitizenShell>
    </RequireRole>
  );
}
