"use client";
import { useEffect, useState } from "react";
import { Badge, Button, Panel, StatusDot, useToast } from "@/components/ui";
import { AgentGlyph } from "@/components/common/AgentGlyph";
import { connDot } from "@/components/common/states";
import { pingBinance } from "@/lib/data/binance";
import { getBinanceFeed } from "@/lib/data/binance-feed";
import { formatAge, formatDateTime, formatDuration } from "@/lib/format";
import { useAgents } from "@/lib/hooks/useAgents";
import { useMounted, useNow } from "@/lib/hooks/useNow";
import { useBroker } from "@/lib/store/broker";
import { useHealth, type ConnectionHealth } from "@/lib/store/health";
import { useSettings } from "@/lib/store/settings";

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function SystemView() {
  const conns = useHealth((s) => s.connections);
  const upsert = useHealth((s) => s.upsert);
  const now = useNow(1000);
  const mounted = useMounted();
  const tz = useSettings((s) => s.tz);
  const online = useOnline();
  const agents = useAgents();
  const refreshBroker = useBroker((s) => s.refresh);
  const { push } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const reconnect = async (c: ConnectionHealth) => {
    setBusy(c.id);
    try {
      if (c.id === "binance-ws") getBinanceFeed().reconnect();
      else if (c.id === "binance-rest") {
        const r = await pingBinance();
        upsert("binance-rest", { status: "connected", latencyMs: r.rtt, endpoint: r.host, lastMessageAt: Date.now(), messages: c.messages + 1, lastError: null, reconnects: c.reconnects + 1 });
      } else if (c.id === "ecb") window.dispatchEvent(new Event("twai:reload-ecb"));
      else await refreshBroker();
      push({ tone: "info", title: `Reconnect requested: ${c.name}` });
    } catch (e) {
      upsert(c.id, { status: "error", lastError: (e as Error).message });
      push({ tone: "error", title: `${c.name} failed`, body: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto flex max-w-[1700px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">System</h1>
          <p className="text-sm text-fg-secondary">Health of every data connection, measured in this browser.</p>
        </div>
        <StatusDot state={online ? "connected" : "disconnected"} label={online ? "Browser online" : "Browser offline"} />
      </div>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 3xl:grid-cols-3">
        {Object.values(conns).map((c) => {
          const age = now && c.lastMessageAt ? now - c.lastMessageAt : null;
          const canReconnect = c.status !== "not_configured";
          return (
            <li key={c.id} className="panel flex flex-col gap-3 p-4" data-connection={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold">{c.name}</h2>
                  <p className="text-[12px] text-fg-muted">{c.provider} · {c.kind}</p>
                </div>
                <StatusDot state={connDot(c.status)} />
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px] sm:grid-cols-4">
                <div><dt className="eyebrow">Latency</dt><dd className="num mt-0.5">{c.latencyMs !== null ? formatDuration(c.latencyMs) : "—"}</dd><dd className="text-[11px] text-fg-muted">{c.latencyLabel}</dd></div>
                <div><dt className="eyebrow">Last message</dt><dd className="num mt-0.5">{mounted && c.lastMessageAt ? formatDateTime(c.lastMessageAt, tz, true) : "—"}</dd><dd className="num text-[11px] text-fg-muted">{age !== null ? `${formatAge(age)} ago` : "never"}</dd></div>
                <div><dt className="eyebrow">Messages</dt><dd className="num mt-0.5">{c.messages.toLocaleString("en-US")}</dd></div>
                <div><dt className="eyebrow">Reconnects</dt><dd className="num mt-0.5">{c.reconnects}</dd></div>
              </dl>
              <p className="num break-all text-[11px] text-fg-muted">Endpoint: {c.endpoint ?? "—"}</p>
              {c.lastError ? <p className="text-[12px] text-warn" role="status">Last issue: {c.lastError}</p> : null}
              <p className="text-[12px] text-fg-secondary">{c.note}</p>
              <div>
                <Button size="sm" icon="refresh" disabled={!canReconnect} loading={busy === c.id} onClick={() => reconnect(c)}>
                  {c.kind === "websocket" ? "Reconnect" : "Re-check"}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Panel title="Agent health" eyebrow="Derived from the connections above" padded={false}>
        <ul className="divide-y divide-line">
          {agents?.agents.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
              <AgentGlyph id={a.id} size={30} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{a.name}</p>
                <p className="truncate text-[12px] text-fg-muted">{a.summary}</p>
              </div>
              <StatusDot state={a.state} />
            </li>
          ))}
        </ul>
      </Panel>
      <p className="text-[12px] text-fg-muted">
        <Badge tone="neutral">Note</Badge> Feed lag = local receive time − exchange event time, corrected by the clock offset measured against Binance server time.
      </p>
    </div>
  );
}
