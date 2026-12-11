import type { ReactNode } from "react";
import { cn } from "./cn";

export type Tone = "neutral" | "bull" | "bear" | "warn" | "info" | "brand" | "aqua" | "lime";

const TONE: Record<Tone, string> = {
  neutral: "text-fg-secondary border-line-strong bg-surface-2",
  bull: "text-bull border-bull/40 bg-bull/10",
  bear: "text-bear border-bear/40 bg-bear/10",
  warn: "text-warn border-warn/40 bg-warn/10",
  info: "text-info border-info/40 bg-info/10",
  brand: "text-brand-violet-text border-brand-violet/40 bg-brand-violet/10",
  aqua: "text-brand-aqua-text border-brand-aqua/40 bg-brand-aqua/10",
  lime: "text-brand-lime-text border-brand-lime/40 bg-brand-lime/10",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-pill border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
