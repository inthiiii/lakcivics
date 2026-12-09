import { Car, FileText, IdCard, Plane, ScrollText, ShieldCheck, type LucideProps } from "lucide-react";

const ICONS = { plane: Plane, "id-card": IdCard, car: Car, scroll: ScrollText, shield: ShieldCheck } as const;

/** The icon named in data/services.json, or a plain document icon. */
export function ServiceIcon({ name, ...props }: { name: string } & LucideProps) {
  const Icon = ICONS[name as keyof typeof ICONS] ?? FileText;
  return <Icon aria-hidden {...props} />;
}
