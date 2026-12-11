import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { KITE_COOKIE, unsealSession } from "@/lib/brokers/session";

export const dynamic = "force-dynamic";

/** Which server-side integrations are configured. Booleans only — never key material. */
export async function GET() {
  const jar = await cookies();
  const session = kite.isConfigured() ? unsealSession(jar.get(KITE_COOKIE)?.value) : null;
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  return NextResponse.json(
    {
      kite: {
        configured: kite.isConfigured(),
        connected: Boolean(session),
        userName: session?.userName ?? null,
        liveOrdersEnabled: kite.isConfigured() && kite.liveOrdersEnabled(),
      },
      gemini: { configured: geminiConfigured, model: geminiConfigured ? process.env.GEMINI_MODEL || "gemini-2.5-flash" : null },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
