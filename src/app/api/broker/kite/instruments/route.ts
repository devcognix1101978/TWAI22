import { NextResponse, type NextRequest } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { brokerErrorResponse, jsonError, requireKite } from "@/lib/brokers/route-helpers";
import type { Exchange, Instrument } from "@/lib/brokers/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/broker/kite/instruments?exchange=MCX&underlyings=GOLD,SILVER
 *  → nearest-expiry FUT contract per underlying (for MCX), or
 * GET ...?exchange=NSE&symbols=INFY,TCS → those equity instruments (tick size, lot, token).
 */
export async function GET(req: NextRequest) {
  const auth = await requireKite();
  if ("response" in auth) return auth.response;
  const exchange = req.nextUrl.searchParams.get("exchange") as Exchange | null;
  if (!exchange || !["NSE", "BSE", "MCX", "NFO", "BFO"].includes(exchange)) return jsonError("exchange must be NSE, BSE, MCX, NFO or BFO", 400, "bad_request");
  try {
    const all = await kite.instruments(auth.session, exchange);
    let picked: Instrument[] = [];
    const underlyings = req.nextUrl.searchParams.get("underlyings");
    const symbols = req.nextUrl.searchParams.get("symbols");
    if (underlyings) {
      const today = new Date().toISOString().slice(0, 10);
      for (const u of underlyings.split(",").map((s) => s.trim().toUpperCase())) {
        const futs = all
          .filter((x) => x.name === u && x.instrumentType === "FUT" && x.expiry && x.expiry >= today)
          .sort((a, b) => (a.expiry! < b.expiry! ? -1 : 1));
        if (futs[0]) picked.push(futs[0]);
      }
    } else if (symbols) {
      const want = new Set(symbols.split(",").map((s) => s.trim().toUpperCase()));
      picked = all.filter((x) => want.has(x.tradingsymbol.toUpperCase()));
    } else {
      return jsonError("Provide underlyings= or symbols=", 400, "bad_request");
    }
    return NextResponse.json({ instruments: picked }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
