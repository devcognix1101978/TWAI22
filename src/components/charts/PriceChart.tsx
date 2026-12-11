"use client";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  TickMarkType,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import type { Candle } from "@/lib/market/types";
import { useSettings } from "@/lib/store/settings";
import { useMounted } from "@/lib/hooks/useNow";
import { DEFAULT_TZ, tzLabel } from "@/lib/format";
import { useChartTheme } from "./useChartTheme";

export interface Overlay {
  id: string;
  values: { time: number; value: number }[];
  color: "violet" | "aqua" | "lime" | "warn";
  title: string;
}

export interface ChartMarker {
  time: number;
  position: "aboveBar" | "belowBar";
  shape: "arrowUp" | "arrowDown" | "circle";
  color: "bull" | "bear" | "violet";
  text?: string;
}

export interface PriceChartHandle {
  update: (c: Candle) => void;
}

/** Tick labels in the user's zone: dates at day/month/year boundaries, clock time within a day. */
function tickFormatter(tz: string) {
  const time = tzFormatter(tz, { hour: "2-digit", minute: "2-digit" });
  const day = tzFormatter(tz, { day: "2-digit", month: "short" });
  const month = tzFormatter(tz, { month: "short", year: "2-digit" });
  const year = tzFormatter(tz, { year: "numeric" });
  return (t: Time, type: TickMarkType) =>
    type === TickMarkType.Year ? year(t) : type === TickMarkType.Month ? month(t) : type === TickMarkType.DayOfMonth ? day(t) : time(t);
}

function tzFormatter(tz: string, opts: Intl.DateTimeFormatOptions) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour12: false, ...opts });
  return (t: Time) => f.format(new Date((t as number) * 1000));
}

/** Candlestick (or line) price chart using TradingView lightweight-charts, themed from tokens and zone-aware. */
export const PriceChart = forwardRef<
  PriceChartHandle,
  {
    candles: Candle[];
    decimals?: number;
    height?: number;
    mode?: "candles" | "line";
    overlays?: Overlay[];
    markers?: ChartMarker[];
    showVolume?: boolean;
    ariaLabel: string;
    intraday?: boolean;
  }
>(function PriceChart({ candles, decimals = 2, height = 380, mode = "candles", overlays = [], markers = [], showVolume = true, ariaLabel, intraday = true }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const main = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Line"> | null>(null);
  const vol = useRef<ISeriesApi<"Histogram"> | null>(null);
  const palette = useChartTheme();
  const mounted = useMounted();
  const storedTz = useSettings((s) => s.tz);
  const tz = mounted ? storedTz : DEFAULT_TZ;

  useImperativeHandle(ref, () => ({
    update: (c: Candle) => {
      const s = main.current;
      if (!s) return;
      const t = c.time as UTCTimestamp;
      if (mode === "candles") (s as ISeriesApi<"Candlestick">).update({ time: t, open: c.open, high: c.high, low: c.low, close: c.close });
      else (s as ISeriesApi<"Line">).update({ time: t, value: c.close });
      vol.current?.update({ time: t, value: c.volume, color: c.close >= c.open ? palette?.bullFill : palette?.bearFill });
    },
  }), [mode, palette]);

  useEffect(() => {
    if (!host.current || !palette) return;
    const el = host.current;
    const c = createChart(el, {
      autoSize: true,
      height,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: palette.text,
        fontFamily: "var(--font-mono), ui-monospace, monospace",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      rightPriceScale: { borderColor: palette.border },
      timeScale: {
        borderColor: palette.border,
        timeVisible: intraday,
        secondsVisible: false,
        tickMarkFormatter: tickFormatter(tz),
      },
      localization: {
        timeFormatter: (t: Time) =>
          `${tzFormatter(tz, { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" })(t)} ${tzLabel(tz)}`,
        priceFormatter: (p: number) => p.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
      },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: palette.crosshair }, horzLine: { color: palette.crosshair } },
    });
    chart.current = c;
    const priceFormat = { type: "price" as const, precision: decimals, minMove: 1 / 10 ** decimals };
    let s: ISeriesApi<"Candlestick"> | ISeriesApi<"Line">;
    if (mode === "candles") {
      s = c.addSeries(CandlestickSeries, {
        upColor: palette.bull,
        downColor: palette.bear,
        borderUpColor: palette.bull,
        borderDownColor: palette.bear,
        wickUpColor: palette.bull,
        wickDownColor: palette.bear,
        priceFormat,
      });
      s.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close })));
    } else {
      s = c.addSeries(LineSeries, { color: palette.aqua, lineWidth: 2, priceFormat });
      s.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.close })));
    }
    main.current = s;
    if (showVolume && candles.some((k) => k.volume > 0)) {
      const h = c.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
      c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      h.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.volume, color: k.close >= k.open ? palette.bullFill : palette.bearFill })));
      vol.current = h;
    } else vol.current = null;
    for (const o of overlays) {
      const ls = c.addSeries(LineSeries, {
        color: palette[o.color],
        lineWidth: 1,
        title: o.title,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceFormat,
      });
      ls.setData(o.values.filter((x) => Number.isFinite(x.value)).map((x) => ({ time: x.time as UTCTimestamp, value: x.value })));
    }
    if (markers.length) {
      const m: SeriesMarker<Time>[] = [...markers].sort((a, b) => a.time - b.time).map((k) => ({
        time: k.time as UTCTimestamp,
        position: k.position,
        shape: k.shape,
        color: k.color === "bull" ? palette.bull : k.color === "bear" ? palette.bear : palette.violet,
        text: k.text,
      }));
      createSeriesMarkers(s, m);
    }
    c.timeScale().fitContent();
    return () => {
      c.remove();
      chart.current = null;
      main.current = null;
      vol.current = null;
    };
  }, [candles, palette, mode, overlays, markers, showVolume, height, decimals, tz, intraday]);

  return (
    <div role="img" aria-label={ariaLabel} className="relative w-full" style={{ height }}>
      <div ref={host} className="absolute inset-0" />
    </div>
  );
});

/** Simple line/area chart for equity curves and FX fixings. */
export function LineChart({
  points,
  height = 260,
  decimals = 2,
  ariaLabel,
  color = "aqua",
  baseline,
}: {
  points: { time: number; value: number }[];
  height?: number;
  decimals?: number;
  ariaLabel: string;
  color?: "aqua" | "violet" | "lime";
  baseline?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const palette = useChartTheme();
  const mounted = useMounted();
  const storedTz = useSettings((s) => s.tz);
  const tz = mounted ? storedTz : DEFAULT_TZ;
  useEffect(() => {
    if (!host.current || !palette) return;
    const c = createChart(host.current, {
      autoSize: true,
      height,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: palette.text, fontSize: 11, fontFamily: "var(--font-mono), monospace" },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      rightPriceScale: { borderColor: palette.border },
      timeScale: { borderColor: palette.border, tickMarkFormatter: tickFormatter(tz) },
      localization: {
        timeFormatter: (t: Time) => `${tzFormatter(tz, { day: "2-digit", month: "short", year: "numeric" })(t)}`,
        priceFormatter: (p: number) => p.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
      },
    });
    const s = c.addSeries(LineSeries, { color: palette[color], lineWidth: 2, priceFormat: { type: "price", precision: decimals, minMove: 1 / 10 ** decimals } });
    s.setData(points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    if (baseline !== undefined) s.createPriceLine({ price: baseline, color: palette.muted, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: "start" });
    c.timeScale().fitContent();
    return () => c.remove();
  }, [points, palette, height, decimals, color, baseline, tz]);
  return (
    <div role="img" aria-label={ariaLabel} className="relative w-full" style={{ height }}>
      <div ref={host} className="absolute inset-0" />
    </div>
  );
}
