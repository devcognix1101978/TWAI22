import { NextResponse, type NextRequest } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { KITE_COOKIE, sealSession } from "@/lib/brokers/session";

export const dynamic = "force-dynamic";

/** Kite redirects here with ?request_token=…&status=success after login. */
export async function GET(req: NextRequest) {
  const url = new URL("/settings", req.url);
  const status = req.nextUrl.searchParams.get("status");
  const requestToken = req.nextUrl.searchParams.get("request_token");
  if (!kite.isConfigured()) {
    url.searchParams.set("kite", "not_configured");
    return NextResponse.redirect(url);
  }
  if (status !== "success" || !requestToken) {
    url.searchParams.set("kite", "cancelled");
    return NextResponse.redirect(url);
  }
  try {
    const session = await kite.createSession(requestToken);
    url.searchParams.set("kite", "connected");
    const res = NextResponse.redirect(url);
    res.cookies.set(KITE_COOKIE, sealSession(session), {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      expires: new Date(session.expiresAt),
    });
    return res;
  } catch (e) {
    url.searchParams.set("kite", "error");
    url.searchParams.set("reason", (e as Error).message.slice(0, 120));
    return NextResponse.redirect(url);
  }
}
