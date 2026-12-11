import { NextResponse } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { requireKite } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

/**
 * Returns the Kite ticker WebSocket URL for this browser session. Kite's ticker
 * authenticates with api_key + access_token in the query string (as in Kite's
 * own KiteTicker clients); the token is short-lived (expires 06:00 IST).
 */
export async function GET() {
  const auth = await requireKite();
  if ("response" in auth) return auth.response;
  const q = new URLSearchParams({ api_key: kite.publicApiKey(), access_token: auth.session.accessToken });
  return NextResponse.json({ url: `wss://ws.kite.trade?${q}` }, { headers: { "Cache-Control": "no-store" } });
}
