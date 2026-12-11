"use client";
import { useEffect, useState } from "react";
import { Badge, Button, Input, PriceCell, Select, Tabs, useToast } from "@/components/ui";
import { AsOf } from "@/components/common/AsOf";
import { CRYPTO_FX_PAIRS, CRYPTO_UNIVERSE } from "@/lib/data/binance";
import { decimalsFromTick, formatPrice } from "@/lib/format";
import { uid } from "@/lib/id";
import { STALE_PRICE_MS, type OrderType, type Side } from "@/lib/paper/engine";
import { useMarket } from "@/lib/store/market";
import { usePaper } from "@/lib/store/paper";
import { cn } from "@/components/ui/cn";

const SYMBOLS = [...CRYPTO_UNIVERSE, ...CRYPTO_FX_PAIRS];

export function OrderTicket({ initialSymbol }: { initialSymbol?: string }) {
  const [symbol, setSymbol] = useState(initialSymbol && SYMBOLS.includes(initialSymbol as (typeof SYMBOLS)[number]) ? initialSymbol : "BTCUSDT");
  const [side, setSide] = useState<Side>("buy");
  const [type, setType] = useState<OrderType>("market");
  const [qty, setQty] = useState("");
  const [px, setPx] = useState("");
  const t = useMarket((s) => s.tickers[symbol]);
  const meta = useMarket((s) => s.meta[symbol]);
  const submit = usePaper((s) => s.submit);
  const kill = usePaper((s) => s.state.killSwitch);
  const { push } = useToast();
  const d = meta?.priceDecimals ?? 2;
  const qd = meta?.qtyDecimals ?? 5;

  useEffect(() => setPx(""), [symbol, type]);

  const q = Number(qty);
  const ref = type === "market" ? t?.price : Number(px);
  const notional = q > 0 && ref ? q * ref : null;
  const stale = !t || Date.now() - t.receivedAt > STALE_PRICE_MS;

  const onSubmit = () => {
    const id = uid("po_");
    const qtyRounded = meta ? Number(q.toFixed(decimalsFromTick(meta.stepSize))) : q;
    submit(
      { id, symbol, side, type, qty: qtyRounded, limitPrice: type === "limit" ? Number(px) : undefined, stopPrice: type === "stop" ? Number(px) : undefined },
      t ? { price: t.price, ts: t.receivedAt } : null,
    );
    const o = usePaper.getState().state.orders.find((x) => x.id === id);
    if (!o) return;
    if (o.status === "rejected") push({ tone: "error", title: "Order rejected", body: o.reason });
    else if (o.status === "filled") push({ tone: "success", title: `${side === "buy" ? "Bought" : "Sold"} ${qtyRounded} ${symbol}`, body: `Filled at ${formatPrice(o.fillPrice, d)} (paper)` });
    else push({ tone: "info", title: "Order working", body: `${type.toUpperCase()} ${side} ${qtyRounded} ${symbol} @ ${px}` });
    setQty("");
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit(); }} aria-label="Paper order ticket">
      <Select label="Symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)} options={SYMBOLS.map((s) => ({ value: s, label: s }))} />
      <div className="rounded-md border border-line bg-surface-2 px-3 py-2">
        <p className="eyebrow">Live last price</p>
        {t ? <PriceCell value={t.price} decimals={d} size="lg" className="-ml-1" /> : <span className="num block text-lg text-fg-muted">—</span>}
        <AsOf ts={t?.receivedAt} staleAfterMs={STALE_PRICE_MS} className="block" />
      </div>
      <div role="radiogroup" aria-label="Side" className="grid grid-cols-2 gap-2">
        {(["buy", "sell"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={side === s}
            onClick={() => setSide(s)}
            className={cn(
              "h-10 rounded-md border text-sm font-semibold uppercase tracking-wide transition-colors",
              side === s ? (s === "buy" ? "border-bull bg-bull/10 text-bull" : "border-bear bg-bear/10 text-bear") : "border-line text-fg-secondary hover:bg-surface-2",
            )}
          >
            {s}
          </button>
        ))}
      </div>
      <Tabs idBase="otype" label="Order type" size="sm" controlsPanels={false} items={[{ id: "market", label: "Market" }, { id: "limit", label: "Limit" }, { id: "stop", label: "Stop" }]} value={type} onChange={(v) => setType(v as OrderType)} />
      <div className="grid grid-cols-2 gap-2">
        <Input label={`Quantity (${meta?.base ?? "units"})`} mono type="number" inputMode="decimal" step={meta?.stepSize ?? "any"} min={0} value={qty} onChange={(e) => setQty(e.target.value)} required />
        {type !== "market" ? (
          <Input label={type === "limit" ? "Limit price" : "Stop price"} mono type="number" inputMode="decimal" step={meta?.tickSize ?? "any"} min={0} value={px} onChange={(e) => setPx(e.target.value)} placeholder={t ? t.price.toFixed(d) : ""} required />
        ) : (
          <div className="flex flex-col justify-end pb-2 text-[12px] text-fg-muted">Fills at live price ± slippage</div>
        )}
      </div>
      <p className="num text-[12px] text-fg-secondary">
        Est. notional: {notional ? `${formatPrice(notional, 2)} USDT` : "—"} {qd ? <span className="text-fg-muted">· step {meta?.stepSize}</span> : null}
      </p>
      {kill ? <Badge tone="bear">Kill switch engaged — orders blocked</Badge> : null}
      {type === "market" && stale ? <p className="text-[12px] text-warn">No fresh live price — market orders will be rejected.</p> : null}
      <Button type="submit" variant="primary" disabled={!(q > 0) || (type !== "market" && !(Number(px) > 0))}>
        Place paper {side} order
      </Button>
      <p className="text-[11px] text-fg-muted">Paper only. Simulated against Binance live prices; no real order is sent anywhere.</p>
    </form>
  );
}
