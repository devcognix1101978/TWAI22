"use client";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Badge, Button, Modal, Panel, Select, StatusDot, useToast } from "@/components/ui";
import { AngelLogin } from "@/components/common/AngelLogin";
import { cn } from "@/components/ui/cn";
import { DEFAULT_TZ, TIMEZONES, type TimezoneId } from "@/lib/format";
import { useMounted } from "@/lib/hooks/useNow";
import { useBroker } from "@/lib/store/broker";
import { useSettings } from "@/lib/store/settings";

const ENV = [
  { name: "ANGEL_API_KEY", desc: "Angel One SmartAPI app key (NSE, BSE, MCX). Free; market data included.", key: "angel" },
  { name: "KITE_API_KEY", desc: "Kite Connect app key (NSE, BSE, MCX).", key: "kite" },
  { name: "KITE_API_SECRET", desc: "Kite Connect app secret. Server only.", key: "kite" },
  { name: "KITE_ENABLE_LIVE_ORDERS", desc: "Must be exactly \"true\" to allow live order placement.", key: "live" },
  { name: "GEMINI_API_KEY", desc: "Optional. Plain-language backtest explanations.", key: "gemini" },
  { name: "GEMINI_MODEL", desc: "Optional. Defaults to gemini-2.5-flash.", key: null },
  { name: "SESSION_SECRET", desc: "Encrypts the broker session cookie. Required for Angel One (Kite falls back to its secret).", key: null },
] as const;

export function SettingsView() {
  const mounted = useMounted();
  const { resolvedTheme, setTheme } = useTheme();
  const tz = useSettings((s) => s.tz);
  const setTz = useSettings((s) => s.setTz);
  const { status, refresh } = useBroker();
  const params = useSearchParams();
  const { push } = useToast();
  const [origin, setOrigin] = useState("");
  const [clearOpen, setClearOpen] = useState(false);

  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    const k = params.get("kite");
    if (!k) return;
    const map: Record<string, Parameters<typeof push>[0]> = {
      connected: { tone: "success", title: "Kite connected" },
      cancelled: { tone: "warning", title: "Kite login cancelled" },
      not_configured: { tone: "warning", title: "Kite is not configured on the server" },
      error: { tone: "error", title: "Kite login failed", body: params.get("reason") ?? undefined },
    };
    if (map[k]) push(map[k]!);
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const configured = (key: string | null) => {
    if (!status || key === null) return null;
    if (key === "kite") return status.kite.configured;
    if (key === "angel") return status.angel.configured;
    if (key === "live") return status.kite.liveOrdersEnabled;
    if (key === "gemini") return status.gemini.configured;
    return null;
  };

  const kite = status?.kite;
  const ang = status?.angel;
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-fg-secondary">Display preferences are stored in this browser. Credentials live only in server environment variables.</p>
      </div>
      <Panel title="Appearance & time" eyebrow="Display">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <fieldset>
            <legend className="mb-1.5 text-[12px] font-medium text-fg-secondary">Theme</legend>
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2">
              {(["dark", "light"] as const).map((t) => {
                const on = mounted && resolvedTheme === t;
                return (
                  <button key={t} type="button" role="radio" aria-checked={on} onClick={() => setTheme(t)} className={cn("h-10 rounded-md border text-sm font-medium capitalize", on ? "border-brand-aqua bg-surface-3 text-fg" : "border-line text-fg-secondary hover:bg-surface-2")}>
                    {t}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Select
            label="Display timezone"
            hint="All timestamps show this zone's label. IST is the default."
            value={mounted ? tz : DEFAULT_TZ}
            onChange={(e) => setTz(e.target.value as TimezoneId)}
            options={TIMEZONES.map((t) => ({ value: t.id, label: `${t.label} — ${t.id}` }))}
          />
        </div>
      </Panel>

      <Panel title="Broker connections" eyebrow="Live execution" id="broker">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-md border border-line bg-surface-2 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-2 text-[15px] font-semibold">Angel One SmartAPI <Badge tone="neutral">NSE · BSE · MCX</Badge></p>
                <div className="mt-1">
                  {!status ? (
                    <StatusDot state="processing" label="Checking" />
                  ) : !ang?.configured ? (
                    <StatusDot state="not_configured" />
                  ) : ang.connected ? (
                    <StatusDot state="connected" label={`Connected as ${ang.userName ?? "user"}`} />
                  ) : (
                    <StatusDot state="degraded" label="Sign-in required" />
                  )}
                </div>
                {ang?.configured ? <p className="mt-1 text-[12px] text-fg-muted">Market data, candles and holdings. Live orders: not enabled for Angel One in this build.</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {ang?.connected ? (
                  <Button variant="outline" onClick={async () => { await fetch("/api/broker/angel/logout", { method: "POST" }); await refresh(); push({ tone: "info", title: "Angel One session ended" }); }}>Log out</Button>
                ) : null}
              </div>
            </div>
            {ang?.configured && !ang.connected ? <AngelLogin id="angel-login" /> : null}
            <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-fg-secondary">
              <li>Create a free SmartAPI app at <a className="text-brand-aqua-text underline" href="https://smartapi.angelbroking.com/" target="_blank" rel="noreferrer">smartapi.angelbroking.com</a> and enable TOTP for your Angel One account.</li>
              <li>Add <code className="num">ANGEL_API_KEY</code> and <code className="num">SESSION_SECRET</code> to the server environment and redeploy.</li>
              <li>Sign in here once per day with your client ID, MPIN and TOTP — sessions end at midnight IST. Your MPIN and TOTP are never stored.</li>
            </ol>
          </div>
          <div className="flex flex-col gap-3 rounded-md border border-line bg-surface-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-[15px] font-semibold">Zerodha Kite Connect <Badge tone="neutral">NSE · BSE · MCX</Badge></p>
              <div className="mt-1">
                {!status ? (
                  <StatusDot state="processing" label="Checking" />
                ) : !kite?.configured ? (
                  <StatusDot state="not_configured" />
                ) : kite.connected ? (
                  <StatusDot state="connected" label={`Connected as ${kite.userName ?? "user"}`} />
                ) : (
                  <StatusDot state="degraded" label="Login required" />
                )}
              </div>
              {kite?.configured ? (
                <p className="mt-1 text-[12px] text-fg-muted">Live orders: {kite.liveOrdersEnabled ? <strong className="text-warn">enabled on server</strong> : "disabled (KITE_ENABLE_LIVE_ORDERS ≠ true)"}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {kite?.configured && !kite.connected ? <a href="/api/broker/kite/login"><Button variant="primary" icon="plug">Log in with Kite</Button></a> : null}
              {kite?.connected ? (
                <Button variant="outline" onClick={async () => { await fetch("/api/broker/kite/logout", { method: "POST" }); await refresh(); push({ tone: "info", title: "Kite session ended" }); }}>Log out</Button>
              ) : null}
              <Button variant="ghost" icon="refresh" onClick={() => refresh()}>Re-check</Button>
            </div>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-fg-secondary">
            <li>Create a Kite Connect app at <a className="text-brand-aqua-text underline" href="https://developers.kite.trade/" target="_blank" rel="noreferrer">developers.kite.trade</a> (paid by Zerodha; requires your own Zerodha account).</li>
            <li>Set its redirect URL to <code className="num rounded-xs bg-surface-3 px-1 text-fg">{origin || "<your-origin>"}/api/broker/kite/callback</code>.</li>
            <li>Add <code className="num">KITE_API_KEY</code> and <code className="num">KITE_API_SECRET</code> to the server environment and restart.</li>
            <li>Log in here once per trading day — Kite tokens expire at 06:00 IST.</li>
          </ol>
          <p className="rounded-md border border-warn/40 bg-warn/10 p-3 text-[12px] text-fg-secondary">
            Live algorithmic orders in India are subject to SEBI&apos;s retail algo framework and your broker&apos;s approval. TradingWave never places a live order unless the server explicitly enables it.
          </p>
        </div>
      </Panel>

      <Panel title="API keys" eyebrow="Server environment only" padded={false}>
        <ul className="divide-y divide-line">
          {ENV.map((e) => {
            const c = configured(e.key);
            return (
              <li key={e.name} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <code className="num text-[13px] font-semibold text-fg">{e.name}</code>
                  <p className="text-[12px] text-fg-muted">{e.desc}</p>
                </div>
                {c === null ? <Badge tone="neutral">Optional</Badge> : c ? <Badge tone="bull">Set</Badge> : <Badge tone="neutral">Not set</Badge>}
              </li>
            );
          })}
        </ul>
        <p className="border-t border-line px-4 py-3 text-[12px] text-fg-muted">
          Keys are never typed into or stored by the browser. The server only reports whether each one is present. Copy <code className="num">.env.example</code> to <code className="num">.env.local</code> to configure.
        </p>
      </Panel>

      <Panel title="Local data" eyebrow="This browser">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-fg-secondary">Strategies, paper account and preferences are kept in localStorage on this device.</p>
          <Button variant="danger" icon="trash" onClick={() => setClearOpen(true)}>Clear local data</Button>
        </div>
      </Panel>
      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear all local data?"
        description="Deletes saved strategies, the paper account and display preferences from this browser. This cannot be undone."
        size="sm"
        footer={<><Button onClick={() => setClearOpen(false)}>Cancel</Button><Button variant="danger" onClick={() => { ["twai.strategies", "twai.paper", "twai.settings"].forEach((k) => localStorage.removeItem(k)); window.location.reload(); }}>Clear and reload</Button></>}
      />
    </div>
  );
}
