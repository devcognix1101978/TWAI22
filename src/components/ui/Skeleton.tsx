import { cn } from "./cn";

export function Skeleton({ className, label = "Loading" }: { className?: string; label?: string }) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        "block animate-shimmer rounded-sm bg-surface-3",
        "bg-[linear-gradient(90deg,rgb(var(--surface-3))_0%,rgb(var(--surface-2))_50%,rgb(var(--surface-3))_100%)] bg-[length:800px_100%]",
        className,
      )}
    />
  );
}

export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} aria-hidden className="block h-7 animate-shimmer rounded-sm bg-[linear-gradient(90deg,rgb(var(--surface-3))_0%,rgb(var(--surface-2))_50%,rgb(var(--surface-3))_100%)] bg-[length:800px_100%]" />
      ))}
    </div>
  );
}
