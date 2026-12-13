import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ANGEL_COOKIE, unsealSession } from "@/lib/brokers/session";
import type { TickDeps } from "@/lib/paper/indiaBook";
import { isOwner } from "./owner";
import { angelDeps, loadAngelSession, noBrokerDeps, saveAngelSession, serverPaperEnabled } from "./paperIndia";

export const jerr = (message: string, status: number, code: string) => NextResponse.json({ error: { message, code } }, { status, headers: { "Cache-Control": "no-store" } });

/** Owner check + broker deps for paper routes called from the browser. Syncs the cookie session to the server. */
export async function paperContext(): Promise<{ response: NextResponse } | { deps: TickDeps; angelOnServer: boolean }> {
  if (!serverPaperEnabled()) return { response: jerr("Server paper trading isn't configured.", 503, "not_configured") };
  if (!(await isOwner())) return { response: jerr("Sign in to TWAI first.", 401, "owner_required") };
  const jar = await cookies();
  const cookieSession = unsealSession(jar.get(ANGEL_COOKIE)?.value);
  if (cookieSession) {
    const stored = await loadAngelSession().catch(() => null);
    if (!stored || stored.accessToken !== cookieSession.accessToken) await saveAngelSession(cookieSession).catch(() => undefined);
    return { deps: angelDeps(cookieSession), angelOnServer: true };
  }
  const stored = await loadAngelSession().catch(() => null);
  return stored ? { deps: angelDeps(stored), angelOnServer: true } : { deps: noBrokerDeps, angelOnServer: false };
}
