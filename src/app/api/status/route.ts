import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { kite } from "@/lib/brokers/kite";
import { ANGEL_COOKIE, KITE_COOKIE, unsealSession } from "@/lib/brokers/session";
import { serverPaperEnabled } from "@/lib/server/paperIndia";

export const dynamic = "force-dynamic";

/** Which server-side integrations are configured. Booleans only — never key material. */
export async function GET() {
  const jar = await cookies();
  const kiteSession = kite.isConfigured() ? unsealSession(jar.get(KITE_COOKIE)?.value) : null;
  const angelSession = angel.isConfigured() ? unsealSession(jar.get(ANGEL_COOKIE)?.value) : null;
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const kiteStatus = {
    configured: kite.isConfigured(),
    connected: Boolean(kiteSession),
    userName: kiteSession?.userName ?? null,
    liveOrdersEnabled: kite.isConfigured() && kite.liveOrdersEnabled(),
  };
  const angelStatus = {
    configured: angel.isConfigured(),
    connected: Boolean(angelSession),
    userName: angelSession?.userName ?? null,
    liveOrdersEnabled: false,
  };
  // India market data provider: a connected broker wins; Angel One first when both are equal.
  const provider = angelStatus.connected ? "angel" : kiteStatus.connected ? "kite" : angelStatus.configured ? "angel" : kiteStatus.configured ? "kite" : null;
  const active = provider === "angel" ? angelStatus : provider === "kite" ? kiteStatus : null;
  return NextResponse.json(
    {
      kite: kiteStatus,
      angel: angelStatus,
      india: {
        provider,
        configured: Boolean(active?.configured),
        connected: Boolean(active?.connected),
        userName: active?.userName ?? null,
        liveOrdersEnabled: Boolean(active?.liveOrdersEnabled),
      },
      paperServer: serverPaperEnabled(),
      gemini: { configured: geminiConfigured, model: geminiConfigured ? process.env.GEMINI_MODEL || "gemini-2.5-flash" : null },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
