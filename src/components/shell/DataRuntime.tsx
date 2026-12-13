"use client";
/**
 * Boots the app's real data connections once per tab:
 *  - Binance miniTicker streams for the crypto universe + watchlist
 *  - Binance symbol metadata (tick sizes) and periodic REST pings
 *  - ECB reference rates (Frankfurter)
 *  - Server integration status (Kite / Gemini configured?)
 *  - Paper order matching against live prices (crypto here; India in IndiaPaperRuntime)
 * Every success/failure is written to the health store; nothing is simulated.
 */
import { useEffect } from "react";
import { IndiaPaperRuntime } from "./IndiaPaperRuntime";
import { CRYPTO_FX_PAIRS, CRYPTO_UNIVERSE, fetchSymbolMeta, pingBinance } from "@/lib/data/binance";
import { getBinanceFeed, setBinanceClockOffset } from "@/lib/data/binance-feed";
import { fetchFxBoard } from "@/lib/data/frankfurter";
import { useBroker } from "@/lib/store/broker";
import { useFx } from "@/lib/store/fx";
import { useHealth } from "@/lib/store/health";
import { useMarket } from "@/lib/store/market";
import { usePaper } from "@/lib/store/paper";
import { useSettings } from "@/lib/store/settings";

const ECB_REFRESH_MS = 30 * 60_000;
const PING_MS = 30_000;

export function DataRuntime() {
  const watchlist = useSettings((s) => s.watchlist);

  // Live tickers
  useEffect(() => {
    const feed = getBinanceFeed();
    const symbols = Array.from(new Set([...CRYPTO_UNIVERSE, ...CRYPTO_FX_PAIRS, ...watchlist]));
    return feed.watchTickers(symbols);
  }, [watchlist]);

  // Symbol metadata + REST health pings
  useEffect(() => {
    let alive = true;
    const upsert = useHealth.getState().upsert;
    const ping = async () => {
      try {
        const sentAt = Date.now();
        const r = await pingBinance();
        if (!alive) return;
        setBinanceClockOffset(r.serverTime - (sentAt + r.rtt / 2));
        const prev = useHealth.getState().connections["binance-rest"]!;
        upsert("binance-rest", {
          status: "connected",
          endpoint: r.host,
          latencyMs: r.rtt,
          lastMessageAt: Date.now(),
          messages: prev.messages + 1,
          lastError: null,
        });
      } catch (e) {
        if (alive) upsert("binance-rest", { status: "error", lastError: (e as Error).message });
      }
    };
    (async () => {
      try {
        const meta = await fetchSymbolMeta([...CRYPTO_UNIVERSE, ...CRYPTO_FX_PAIRS]);
        if (alive) useMarket.getState().setMeta(meta);
      } catch (e) {
        if (alive) upsert("binance-rest", { status: "error", lastError: `exchangeInfo: ${(e as Error).message}` });
      }
      await ping();
    })();
    const id = setInterval(ping, PING_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  // ECB reference rates
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const upsert = useHealth.getState().upsert;
      upsert("ecb", { status: useFx.getState().rates.length ? "connected" : "connecting" });
      try {
        const r = await fetchFxBoard();
        if (!alive) return;
        useFx.getState().set({ rates: r.rates, asOf: r.asOf, fetchedAt: Date.now(), error: null });
        const prev = useHealth.getState().connections.ecb!;
        upsert("ecb", { status: "connected", latencyMs: r.rtt, lastMessageAt: Date.now(), messages: prev.messages + 1, lastError: null });
      } catch (e) {
        if (!alive) return;
        useFx.getState().set({ error: (e as Error).message });
        upsert("ecb", { status: "error", lastError: (e as Error).message });
      }
    };
    load();
    const id = setInterval(load, ECB_REFRESH_MS);
    const onReload = () => load();
    window.addEventListener("twai:reload-ecb", onReload);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("twai:reload-ecb", onReload);
    };
  }, []);

  // Server integration status
  useEffect(() => {
    const refresh = useBroker.getState().refresh;
    const sync = async () => {
      const t0 = performance.now();
      await refresh();
      const s = useBroker.getState();
      const upsert = useHealth.getState().upsert;
      if (!s.status) {
        upsert("kite", { status: "error", lastError: s.error });
        upsert("angel", { status: "error", lastError: s.error });
        return;
      }
      const k = s.status.kite;
      upsert("kite", {
        status: !k.configured ? "not_configured" : k.connected ? "connected" : "degraded",
        lastError: k.configured && !k.connected ? "Login required (tokens expire daily at 06:00 IST)" : null,
        latencyMs: performance.now() - t0,
        latencyLabel: "status round-trip",
      });
      const a = s.status.angel;
      upsert("angel", {
        status: !a.configured ? "not_configured" : a.connected ? "connected" : "degraded",
        lastError: a.configured && !a.connected ? "Sign-in required (sessions end at midnight IST)" : null,
        latencyMs: performance.now() - t0,
        latencyLabel: "status round-trip",
      });
      upsert("gemini", {
        status: s.status.gemini.configured ? "connected" : "not_configured",
        endpoint: s.status.gemini.configured ? "generativelanguage.googleapis.com" : null,
        note: s.status.gemini.configured ? `Model ${s.status.gemini.model}` : "Optional. Set GEMINI_API_KEY on the server.",
      });
    };
    sync();
    const id = setInterval(sync, 60_000);
    return () => clearInterval(id);
  }, []);

  // Paper matching against live prices
  useEffect(() => {
    return useMarket.subscribe((s, prev) => {
      const paper = usePaper.getState();
      const open = new Set(paper.state.orders.filter((o) => o.status === "open").map((o) => o.symbol));
      if (open.size === 0) return;
      for (const sym of open) {
        const t = s.tickers[sym];
        if (t && t !== prev.tickers[sym]) paper.onPrice(sym, t.price);
      }
    });
  }, []);

  return <IndiaPaperRuntime />;
}
