"use client";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

export interface ChartPalette {
  bg: string;
  text: string;
  muted: string;
  grid: string;
  border: string;
  bull: string;
  bear: string;
  bullFill: string;
  bearFill: string;
  violet: string;
  aqua: string;
  lime: string;
  warn: string;
  crosshair: string;
}

function v(name: string, alpha = 1): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  const [r, g, b] = raw.split(/\s+/).map(Number);
  if ([r, g, b].some((x) => x === undefined || Number.isNaN(x))) return alpha === 1 ? "rgb(128, 128, 128)" : `rgba(128, 128, 128, ${alpha})`;
  return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function read(): ChartPalette {
  return {
    bg: v("surface-1"),
    text: v("text-secondary"),
    muted: v("text-muted"),
    grid: v("grid-line", 0.06),
    border: v("border"),
    bull: v("bullish"),
    bear: v("bearish"),
    bullFill: v("bullish", 0.18),
    bearFill: v("bearish", 0.18),
    violet: v("brand-violet-text"),
    aqua: v("brand-aqua-text"),
    lime: v("brand-lime-text"),
    warn: v("warning"),
    crosshair: v("text-muted", 0.6),
  };
}

/** Chart colours resolved from the active theme's tokens; updates on theme change. */
export function useChartTheme(): ChartPalette | null {
  const { resolvedTheme } = useTheme();
  const [p, setP] = useState<ChartPalette | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setP(read()));
    return () => cancelAnimationFrame(id);
  }, [resolvedTheme]);
  return p;
}
