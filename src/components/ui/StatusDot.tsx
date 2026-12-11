import { cn } from "./cn";

export type DotState =
  | "connected" | "open" | "ok"
  | "processing" | "connecting" | "pre-open"
  | "degraded" | "post-close" | "warning"
  | "error" | "disconnected"
  | "idle" | "closed" | "holiday" | "weekend"
  | "not_configured";

const COLOR: Record<DotState, string> = {
  connected: "bg-bull", open: "bg-bull", ok: "bg-bull",
  processing: "bg-info", connecting: "bg-info", "pre-open": "bg-info",
  degraded: "bg-warn", "post-close": "bg-warn", warning: "bg-warn",
  error: "bg-bear", disconnected: "bg-bear",
  idle: "bg-neutral", closed: "bg-neutral", holiday: "bg-neutral", weekend: "bg-neutral",
  not_configured: "bg-transparent border border-neutral",
};

export const STATE_LABEL: Record<DotState, string> = {
  connected: "Connected", open: "Open", ok: "OK",
  processing: "Processing", connecting: "Connecting", "pre-open": "Pre-open",
  degraded: "Degraded", "post-close": "Post-close", warning: "Warning",
  error: "Error", disconnected: "Disconnected",
  idle: "Idle", closed: "Closed", holiday: "Holiday", weekend: "Closed",
  not_configured: "Not configured",
};

const TEXT: Record<DotState, string> = {
  connected: "text-bull", open: "text-bull", ok: "text-bull",
  processing: "text-info", connecting: "text-info", "pre-open": "text-info",
  degraded: "text-warn", "post-close": "text-warn", warning: "text-warn",
  error: "text-bear", disconnected: "text-bear",
  idle: "text-fg-secondary", closed: "text-fg-secondary", holiday: "text-fg-secondary", weekend: "text-fg-secondary",
  not_configured: "text-fg-secondary",
};

/** Status indicator. Always carries a text label (visible or sr-only) — never colour alone. */
export function StatusDot({
  state,
  label,
  showLabel = true,
  className,
}: {
  state: DotState;
  label?: string;
  showLabel?: boolean;
  className?: string;
}) {
  const text = label ?? STATE_LABEL[state];
  const live = state === "processing" || state === "connecting";
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="relative inline-flex h-2 w-2 shrink-0" aria-hidden>
        {(state === "connected" || state === "open") && (
          <span className={cn("absolute inset-0 rounded-full opacity-40 blur-[3px]", COLOR[state])} />
        )}
        <span className={cn("relative inline-block h-2 w-2 rounded-full", COLOR[state], live && "animate-pulse-dot")} />
      </span>
      {showLabel ? (
        <span className={cn("font-mono text-[11px] font-medium uppercase tracking-wide", TEXT[state])}>{text}</span>
      ) : (
        <span className="sr-only">{text}</span>
      )}
    </span>
  );
}
