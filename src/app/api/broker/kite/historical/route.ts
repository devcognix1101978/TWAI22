import { NextResponse, type NextRequest } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { brokerErrorResponse, jsonError, requireKite } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

const INTERVALS = new Set(["minute", "3minute", "5minute", "10minute", "15minute", "30minute", "60minute", "day"]);

/** GET /api/broker/kite/historical?token=408065&interval=day&days=365 (needs Kite historical-data add-on). */
export async function GET(req: NextRequest) {
  const auth = await requireKite();
  if ("response" in auth) return auth.response;
  const token = Number(req.nextUrl.searchParams.get("token"));
  const interval = req.nextUrl.searchParams.get("interval") ?? "day";
  const days = Math.min(Math.max(Number(req.nextUrl.searchParams.get("days") ?? 365), 1), 2000);
  if (!Number.isInteger(token) || token <= 0 || !INTERVALS.has(interval)) return jsonError("Bad token or interval", 400, "bad_request");
  try {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86400_000);
    const candles = await kite.historical(auth.session, token, interval, from, to);
    return NextResponse.json({ candles }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
