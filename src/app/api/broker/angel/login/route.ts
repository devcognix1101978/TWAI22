import { NextResponse, type NextRequest } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { ANGEL_COOKIE, sealSession } from "@/lib/brokers/session";
import { brokerErrorResponse, jsonError } from "@/lib/brokers/route-helpers";
import { saveAngelSession } from "@/lib/server/paperIndia";

export const dynamic = "force-dynamic";

/**
 * POST /api/broker/angel/login { clientCode, pin, totp }
 * Credentials are forwarded once to Angel One and never stored or logged.
 */
export async function POST(req: NextRequest) {
  if (!angel.isConfigured()) return jsonError("Angel One SmartAPI is not configured on this server.", 503, "not_configured");
  let body: { clientCode?: unknown; pin?: unknown; totp?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON", 400, "bad_request");
  }
  const clientCode = typeof body.clientCode === "string" ? body.clientCode.trim().toUpperCase() : "";
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const totp = typeof body.totp === "string" ? body.totp.replace(/\s/g, "") : "";
  if (!/^[A-Z0-9]{3,20}$/.test(clientCode) || !/^\d{4,6}$/.test(pin) || !/^\d{6}$/.test(totp)) {
    return jsonError("Enter your client ID, 4–6 digit MPIN and the 6-digit TOTP code.", 400, "bad_request");
  }
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
  try {
    const session = await angel.createSession({ clientCode, pin, totp, clientIp });
    let sealed: string;
    try {
      sealed = sealSession(session);
    } catch {
      return jsonError("Server needs SESSION_SECRET set to keep a broker session.", 503, "not_configured");
    }
    await saveAngelSession(session).catch(() => undefined);
    const res = NextResponse.json({ ok: true, userName: session.userName }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(ANGEL_COOKIE, sealed, {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      expires: new Date(session.expiresAt),
    });
    return res;
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
