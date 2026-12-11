import { NextResponse, type NextRequest } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { brokerErrorResponse, jsonError, requireKite } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

/** GET /api/broker/kite/quote?i=NSE:INFY&i=BSE:SENSEX (max 200 instruments). */
export async function GET(req: NextRequest) {
  const auth = await requireKite();
  if ("response" in auth) return auth.response;
  const list = req.nextUrl.searchParams.getAll("i").filter((x) => /^[A-Z]{2,5}:[A-Za-z0-9 &\-_.]{1,40}$/.test(x));
  if (list.length === 0 || list.length > 200) return jsonError("Provide 1–200 instruments as ?i=EXCHANGE:SYMBOL", 400, "bad_request");
  const t0 = Date.now();
  try {
    const quotes = await kite.quotes(auth.session, list);
    return NextResponse.json({ quotes, fetchedAt: Date.now(), rttMs: Date.now() - t0 }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
