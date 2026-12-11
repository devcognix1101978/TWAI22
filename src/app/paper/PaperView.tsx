"use client";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Input, Modal, Panel, StateView } from "@/components/ui";
import { AccountSummary } from "@/components/paper/AccountSummary";
import { FillsTable, OrdersPanel, PositionsTable } from "@/components/paper/Blotter";
import { OrderTicket } from "@/components/paper/OrderTicket";
import { useMounted } from "@/lib/hooks/useNow";
import { usePaper } from "@/lib/store/paper";

export function PaperView() {
  const params = useSearchParams();
  const mounted = useMounted();
  const reset = usePaper((s) => s.reset);
  const kill = usePaper((s) => s.state.killSwitch);
  const [confirm, setConfirm] = useState(false);
  const [cash, setCash] = useState("100000");
  if (!mounted) return <StateView state="loading" rows={10} />;
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">Paper trading <Badge tone="aqua">Simulated</Badge>{kill ? <Badge tone="bear">Kill switch on</Badge> : null}</h1>
          <p className="text-sm text-fg-secondary">Orders fill against live Binance prices. Spot, long-only, USDT quote. Nothing is sent to an exchange.</p>
        </div>
        <Button variant="ghost" icon="refresh" onClick={() => setConfirm(true)}>Reset account</Button>
      </div>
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
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reset paper account?"
        description="Clears all paper orders, positions and fills, and restarts with the cash below."
        size="sm"
        footer={<><Button onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={() => { reset(Math.max(100, Number(cash) || 100_000)); setConfirm(false); }}>Reset</Button></>}
      >
        <Input label="Starting cash (USDT)" mono type="number" min={100} value={cash} onChange={(e) => setCash(e.target.value)} />
      </Modal>
    </div>
  );
}
