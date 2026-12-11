import { NextResponse, type NextRequest } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { brokerErrorResponse, jsonError, requireAngel } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET /api/broker/angel/quote?i=NSE:INFY&i=MCX:GOLD04JUN27FUT — same contract as the Kite route. */
export async function GET(req: NextRequest) {
  const auth = await requireAngel();
  if ("response" in auth) return auth.response;
  const list = req.nextUrl.searchParams.getAll("i").filter((x) => /^[A-Z]{2,5}:[A-Za-z0-9 &\-_.]{1,40}$/.test(x));
  if (list.length === 0 || list.length > 200) return jsonError("Provide 1–200 instruments as ?i=EXCHANGE:SYMBOL", 400, "bad_request");
  const t0 = Date.now();
  try {
    const quotes = await angel.quotes(auth.session, list);
    return NextResponse.json({ quotes, fetchedAt: Date.now(), rttMs: Date.now() - t0 }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
