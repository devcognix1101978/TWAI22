import { NextResponse, type NextRequest } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { brokerErrorResponse, jsonError, requireAngel } from "@/lib/brokers/route-helpers";
import type { Exchange } from "@/lib/brokers/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Same contract as /api/broker/kite/instruments, resolved from Angel One's instrument master. */
export async function GET(req: NextRequest) {
  const auth = await requireAngel();
  if ("response" in auth) return auth.response;
  const exchange = req.nextUrl.searchParams.get("exchange") as Exchange | null;
  if (!exchange || !["NSE", "BSE", "MCX", "NFO", "BFO"].includes(exchange)) return jsonError("exchange must be NSE, BSE, MCX, NFO or BFO", 400, "bad_request");
  const underlyings = req.nextUrl.searchParams.get("underlyings");
  const symbols = req.nextUrl.searchParams.get("symbols");
  if (!underlyings && !symbols) return jsonError("Provide underlyings= or symbols=", 400, "bad_request");
  try {
    const instruments = await angel.resolve(exchange, {
      underlyings: underlyings ? underlyings.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
      symbols: symbols ? symbols.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    });
    return NextResponse.json({ instruments }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
