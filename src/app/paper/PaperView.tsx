"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useBroker } from "@/lib/store/broker";
import { Badge, Button, Input, Modal, Panel, StateView, Tabs, tabPanelProps } from "@/components/ui";
import { IndiaPaper } from "@/components/paper/IndiaPaper";
import { usePaperIndia } from "@/lib/store/paperIndia";
import { AccountSummary } from "@/components/paper/AccountSummary";
import { FillsTable, OrdersPanel, PositionsTable } from "@/components/paper/Blotter";
import { OrderTicket } from "@/components/paper/OrderTicket";
import { useMounted } from "@/lib/hooks/useNow";
import { usePaper } from "@/lib/store/paper";

export function PaperView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const mounted = useMounted();
  const market = params.get("market") === "india" ? "india" : "crypto";
  const reset = usePaper((s) => s.reset);
  const actIndia = usePaperIndia((s) => s.act);
  const indiaProvider = useBroker((s) => s.status?.india.provider) ?? "angel";
  const kill = usePaper((s) => s.state.killSwitch);
  const killIndia = usePaperIndia((s) => s.book.state.killSwitch);
  const [confirm, setConfirm] = useState(false);
  const [cash, setCash] = useState("100000");
  const setMarket = (m: string) => {
    const q = new URLSearchParams(params.toString());
    if (m === "india") q.set("market", "india");
    else q.delete("market");
    router.replace(`${pathname}${q.size ? `?${q}` : ""}`, { scroll: false });
    setCash(m === "india" ? "1000000" : "100000");
  };
  if (!mounted) return <StateView state="loading" rows={10} />;
  const india = market === "india";
  const killOn = india ? killIndia : kill;
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">Paper trading <Badge tone="aqua">Simulated</Badge>{killOn ? <Badge tone="bear">Kill switch on</Badge> : null}</h1>
          <p className="text-sm text-fg-secondary">
            {india
              ? "NSE/BSE stocks, NIFTY, BANKNIFTY and SENSEX futures, and MCX futures in ₹, filled on your broker's live quotes with its real margin. Long-only. Nothing is sent to the exchange."
              : "Orders fill against live Binance prices. Spot, long-only, USDT quote. Nothing is sent to an exchange."}
          </p>
        </div>
        <Button variant="ghost" icon="refresh" onClick={() => { setCash(india ? "1000000" : "100000"); setConfirm(true); }}>Reset account</Button>
      </div>
      <Tabs idBase="pmkt" label="Paper account" value={market} onChange={setMarket} items={[{ id: "crypto", label: "Crypto · USDT" }, { id: "india", label: "India · ₹" }]} />
      <div {...tabPanelProps("pmkt", market)} className="flex flex-col gap-4 outline-none">
        {india ? (
          <IndiaPaper />
        ) : (
          <>
            <AccountSummary />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
              <Panel title="Order ticket" eyebrow="Paper">
                <OrderTicket initialSymbol={params.get("symbol") ?? undefined} />
              </Panel>
              <div className="flex min-w-0 flex-col gap-4">
                <Panel title="Positions" padded={false}><PositionsTable /></Panel>
                <Panel title="Orders" padded={false}><OrdersPanel /></Panel>
                <Panel title="Fills" padded={false}><FillsTable /></Panel>
              </div>
            </div>
          </>
        )}
      </div>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={india ? "Reset India paper account?" : "Reset paper account?"}
        description={india ? "Clears all India paper orders, positions and fills, stops running strategies, and restarts with the cash below." : "Clears all paper orders, positions and fills, and restarts with the cash below."}
        size="sm"
        footer={<><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => { const c = Math.max(100, Number(cash) || (india ? 1_000_000 : 100_000)); if (india) void actIndia(indiaProvider, { type: "reset", cash: c }); else reset(c); setConfirm(false); }}>Reset</Button></>}
      >
        <Input label={india ? "Starting cash (₹)" : "Starting cash (USDT)"} mono type="number" min={100} value={cash} onChange={(e) => setCash(e.target.value)} />
      </Modal>
    </div>
  );
}
