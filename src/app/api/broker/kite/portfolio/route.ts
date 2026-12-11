import { NextResponse } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { brokerErrorResponse, requireKite } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireKite();
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ holdings: await kite.holdings(auth.session), fetchedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
