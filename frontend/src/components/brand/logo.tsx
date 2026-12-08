import { cn } from "@/lib/utils";

/** LakCivics mark: three leaves (citizen, officer, shared rules) with the AI sparkle. No national emblem. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={cn("size-8", className)}>
      <defs>
        <linearGradient id="lk-leaf-blue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1A66D9" />
        </linearGradient>
        <linearGradient id="lk-leaf-green" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34C17B" />
          <stop offset="1" stopColor="#1E8E5A" />
        </linearGradient>
      </defs>
      <path d="M8 34c-2-10 4-19 14-21-1 10-5 18-14 21Z" fill="url(#lk-leaf-blue)" />
      <path d="M40 34c2-10-4-19-14-21 1 10 5 18 14 21Z" fill="url(#lk-leaf-green)" />
      <path d="M24 6c6 7 7 17 0 28-7-11-6-21 0-28Z" fill="url(#lk-leaf-green)" opacity=".9" />
      <path d="M10 38c8 3 20 3 28 0" stroke="#1A66D9" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M40 4l1.4 3.6L45 9l-3.6 1.4L40 14l-1.4-3.6L35 9l3.6-1.4Z" fill="#F2A900" />
    </svg>
  );
}

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className={cn("font-heading text-xl font-semibold tracking-tight", inverted ? "text-white" : "text-ink")}>
        Lak<span className={inverted ? "text-[#8AB4F8]" : "text-brand"}>Civics</span>
      </span>
    </span>
  );
}
