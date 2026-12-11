"use client";
import { useEffect, useRef, useState } from "react";
import { formatPrice } from "@/lib/format";
import { cn } from "./cn";
import { Icon } from "./Icon";

/**
 * Live price. Flashes on change and shows direction with an arrow + sr-only
 * text so meaning never depends on colour alone.
 */
export function PriceCell({
  value,
  decimals = 2,
  reference,
  className,
  size = "md",
  showArrow = true,
}: {
  value: number | null | undefined;
  decimals?: number;
  /** Reference for colour/arrow (e.g. 24h open). Defaults to previous tick. */
  reference?: number | null;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  showArrow?: boolean;
}) {
  const prev = useRef<number | null | undefined>(value);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  const [tickDir, setTickDir] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    const p = prev.current;
    if (p !== null && p !== undefined && value !== null && value !== undefined && value !== p) {
      const d = value > p ? "up" : "down";
      setFlash(d);
      setTickDir(d);
      const t = setTimeout(() => setFlash(null), 900);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
  }, [value]);

  const dir =
    reference !== undefined && reference !== null && value !== null && value !== undefined
      ? value > reference
        ? "up"
        : value < reference
          ? "down"
          : null
      : tickDir;

  const sz = size === "sm" ? "text-[12px]" : size === "lg" ? "text-lg" : size === "xl" ? "text-2xl sm:text-3xl" : "text-[13px]";

  return (
    <span
      className={cn(
        "num inline-flex items-center justify-end gap-1 rounded-xs px-1 font-medium",
        sz,
        dir === "up" && "text-bull",
        dir === "down" && "text-bear",
        !dir && "text-fg",
        flash === "up" && "animate-flash-up",
        flash === "down" && "animate-flash-down",
        className,
      )}
    >
      {showArrow && dir ? (
        <Icon name={dir === "up" ? "arrowUp" : "arrowDown"} size={size === "xl" ? 18 : 12} strokeWidth={2.25} />
      ) : null}
      {formatPrice(value, decimals)}
      {dir ? <span className="sr-only">{dir === "up" ? "up" : "down"}</span> : null}
    </span>
  );
}

/** Signed percentage change with arrow and colour. */
export function ChangeCell({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="num text-fg-muted">—</span>;
  const up = value > 0;
  const down = value < 0;
  const pct = Math.abs(value * 100).toFixed(2);
  return (
    <span className={cn("num inline-flex items-center justify-end gap-0.5 text-[13px]", up && "text-bull", down && "text-bear", !up && !down && "text-fg-secondary", className)}>
      {up || down ? <Icon name={up ? "arrowUp" : "arrowDown"} size={11} strokeWidth={2.25} /> : null}
      {up ? "+" : down ? "−" : ""}
      {pct}%<span className="sr-only">{up ? " gain" : down ? " loss" : ""}</span>
    </span>
  );
}
