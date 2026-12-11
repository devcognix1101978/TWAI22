"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Panel, Tabs, tabPanelProps, StatusDot } from "@/components/ui";
import { BrokerGate } from "@/components/common/BrokerGate";
import { CryptoBoard } from "@/components/markets/CryptoBoard";
import { ForexBoard } from "@/components/markets/ForexBoard";
import { KiteEquityBoard, KiteMcxBoard } from "@/components/markets/KiteBoard";
import { BSE_WATCH, MCX_UNDERLYINGS, NSE_WATCH } from "@/lib/brokers/universe";
import { useNow } from "@/lib/hooks/useNow";
import { sessionStatus, type SessionExchange } from "@/lib/sessions/sessions";

const TABS = [
  { id: "india", label: "India · NSE / BSE" },
  { id: "commodities", label: "Commodities · MCX" },
  { id: "forex", label: "Forex" },
  { id: "crypto", label: "Crypto" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function Session({ ex, label }: { ex: SessionExchange; label: string }) {
  const now = useNow(30_000);
  if (!now) return null;
  const s = sessionStatus(ex, now);
  return <StatusDot state={s.state} label={`${label} ${s.label}`} />;
}

export function MarketsView() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("tab");
  const tab: TabId = TABS.some((t) => t.id === raw) ? (raw as TabId) : "crypto";
  const setTab = (id: string) => router.replace(`/markets?tab=${id}`, { scroll: false });

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Markets</h1>
          <p className="text-sm text-fg-secondary">Real feeds only. Markets without a configured source say so.</p>
        </div>
        <Tabs idBase="mkt" label="Market" items={TABS.map((t) => ({ id: t.id, label: t.label }))} value={tab} onChange={setTab} />
      </div>
      <div {...tabPanelProps("mkt", tab)} className="outline-none">
        {tab === "india" ? (
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
            <Panel title="NSE" eyebrow="National Stock Exchange" actions={<Session ex="NSE" label="NSE" />} padded={false}>
              <BrokerGate what="NSE market data">
                <KiteEquityBoard instruments={NSE_WATCH} caption="NSE quotes from Kite Connect" venue="nse" />
              </BrokerGate>
            </Panel>
            <Panel title="BSE" eyebrow="BSE Ltd" actions={<Session ex="BSE" label="BSE" />} padded={false}>
              <BrokerGate what="BSE market data">
                <KiteEquityBoard instruments={BSE_WATCH} caption="BSE quotes from Kite Connect" venue="bse" />
              </BrokerGate>
            </Panel>
          </div>
        ) : tab === "commodities" ? (
          <Panel title="MCX" eyebrow="Multi Commodity Exchange · front-month futures" actions={<Session ex="MCX" label="MCX" />} padded={false}>
            <BrokerGate what="MCX market data">
              <KiteMcxBoard underlyings={MCX_UNDERLYINGS} />
            </BrokerGate>
          </Panel>
        ) : tab === "forex" ? (
          <Panel title="Forex" eyebrow="Reference rates & live proxies" actions={<Session ex="FX" label="Spot FX" />} padded={false}>
            <ForexBoard />
          </Panel>
        ) : (
          <Panel title="Crypto" eyebrow="Binance spot" actions={<Session ex="CRYPTO" label="Crypto" />} padded={false}>
            <CryptoBoard />
          </Panel>
        )}
      </div>
    </div>
  );
}
