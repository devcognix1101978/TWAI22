import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { kite } from "./kite";
import { KITE_COOKIE, unsealSession } from "./session";
import { BrokerError, type BrokerSession } from "./types";

export function jsonError(message: string, status: number, code: string) {
  return NextResponse.json({ error: { message, code } }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Resolve the Kite session or return a typed error response. */
export async function requireKite(): Promise<{ session: BrokerSession } | { response: NextResponse }> {
  if (!kite.isConfigured()) {
    return { response: jsonError("Kite Connect is not configured on this server.", 503, "not_configured") };
  }
  const jar = await cookies();
  const session = unsealSession(jar.get(KITE_COOKIE)?.value);
  if (!session) return { response: jsonError("Kite login required.", 401, "login_required") };
  return { session };
}

export function brokerErrorResponse(e: unknown) {
  if (e instanceof BrokerError) return jsonError(e.message, e.status, e.code);
  return jsonError((e as Error)?.message ?? "Unknown broker error", 502, "broker_error");
}
