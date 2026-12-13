import { NextResponse, type NextRequest } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { brokerErrorResponse, jsonError, requireAngel } from "@/lib/brokers/route-helpers";
import type { Exchange } from "@/lib/brokers/types";

export const dynamic = "force-dynamic";

/** GET /api/broker/angel/margin?exchange=NFO&token=58875&qty=65&price=0 → { margin } (₹, Angel One's calculator). */
export async function GET(req: NextRequest) {
  const auth = await requireAngel();
  if ("response" in auth) return auth.response;
  const sp = req.nextUrl.searchParams;
  const exchange = sp.get("exchange") as Exchange | null;
  const token = Number(sp.get("token"));
  const qty = Number(sp.get("qty"));
  const price = Number(sp.get("price") ?? 0);
  if (!exchange || !["NSE", "BSE", "MCX", "NFO", "BFO"].includes(exchange) || !Number.isInteger(token) || token <= 0 || !Number.isInteger(qty) || qty <= 0 || !(price >= 0)) {
    return jsonError("Bad exchange, token, qty or price", 400, "bad_request");
  }
  try {
    const margin = await angel.margin(auth.session, exchange, token, qty, price);
    return NextResponse.json({ margin, fetchedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
