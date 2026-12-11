"use client";
import { formatAge, formatTime } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks/useNow";
import { useSettings } from "@/lib/store/settings";
import { cn } from "@/components/ui/cn";

/** "as of 14:03:22 IST · 3s ago" — every live value carries its age. */
export function AsOf({ ts, staleAfterMs = 10_000, className, prefix = "as of" }: { ts: number | null | undefined; staleAfterMs?: number; className?: string; prefix?: string }) {
  const now = useNow(1000);
  const mounted = useMounted();
  const tz = useSettings((s) => s.tz);
  if (!mounted || !ts || now === null) return <span className={cn("num text-[11px] text-fg-muted", className)}>{prefix} —</span>;
  const age = now - ts;
  const stale = age > staleAfterMs;
  return (
    <span className={cn("num text-[11px]", stale ? "text-warn" : "text-fg-muted", className)}>
      {prefix} {formatTime(ts, tz)} · {formatAge(age)}{age >= 1000 ? " ago" : ""}
      {stale ? <span className="sr-only"> (stale)</span> : null}
    </span>
  );
}
