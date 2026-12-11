import type { ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";
import { SkeletonRows } from "./Skeleton";

export type ViewState = "loading" | "empty" | "disconnected" | "error" | "permission-denied" | "not-configured";

const META: Record<ViewState, { icon: IconName; tone: string; title: string }> = {
  loading: { icon: "refresh", tone: "text-info", title: "Loading" },
  empty: { icon: "inbox", tone: "text-fg-secondary", title: "Nothing here yet" },
  disconnected: { icon: "wifiOff", tone: "text-warn", title: "Disconnected" },
  error: { icon: "alert", tone: "text-bear", title: "Something went wrong" },
  "permission-denied": { icon: "lock", tone: "text-warn", title: "Permission denied" },
  "not-configured": { icon: "plug", tone: "text-brand-violet-text", title: "Not configured" },
};

/** One component for every non-happy path, so no screen ever falls back to placeholder data. */
export function StateView({
  state,
  title,
  description,
  action,
  className,
  compact = false,
  rows = 5,
}: {
  state: ViewState;
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
  rows?: number;
}) {
  if (state === "loading") {
    return (
      <div className={cn("p-1", className)}>
        <p className="sr-only">{title ?? "Loading"}</p>
        <SkeletonRows rows={rows} />
      </div>
    );
  }
  const m = META[state];
  return (
    <div
      role={state === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-12",
        className,
      )}
      data-state={state}
    >
      <span className={cn("flex items-center justify-center rounded-full border border-line-strong bg-surface-2", compact ? "h-10 w-10" : "h-14 w-14", m.tone)}>
        <Icon name={m.icon} size={compact ? 18 : 24} />
      </span>
      <div className="max-w-md">
        <p className={cn("font-display font-semibold text-fg", compact ? "text-[15px]" : "text-lg")}>{title ?? m.title}</p>
        {description ? <div className="mt-1 text-sm text-fg-secondary">{description}</div> : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}
