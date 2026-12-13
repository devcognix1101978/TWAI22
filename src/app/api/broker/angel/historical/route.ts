import { NextResponse, type NextRequest } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { brokerErrorResponse, jsonError, requireAngel } from "@/lib/brokers/route-helpers";
import type { Exchange } from "@/lib/brokers/types";

export const dynamic = "force-dynamic";

const INTERVALS = new Set(["minute", "3minute", "5minute", "10minute", "15minute", "30minute", "60minute", "day"]);

/** GET /api/broker/angel/historical?exchange=NSE&token=2885&interval=day&days=365 */
export async function GET(req: NextRequest) {
  const auth = await requireAngel();
  if ("response" in auth) return auth.response;
  const sp = req.nextUrl.searchParams;
  const exchange = sp.get("exchange") as Exchange | null;
  const token = Number(sp.get("token"));
  const interval = sp.get("interval") ?? "day";
  const days = Math.min(Math.max(Number(sp.get("days") ?? 365), 1), 2000);
  if (!exchange || !["NSE", "BSE", "MCX", "NFO", "BFO"].includes(exchange) || !Number.isInteger(token) || token <= 0 || !INTERVALS.has(interval)) {
    return jsonError("Bad exchange, token or interval", 400, "bad_request");
  }
  try {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400_000);
    const candles = await angel.historical(auth.session, exchange, token, interval, from, to);
    return NextResponse.json({ candles }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
