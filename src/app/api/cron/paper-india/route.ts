import { NextResponse, type NextRequest } from "next/server";
import { sessionStatus } from "@/lib/market/calendar";
import { tickBook, watchKeys } from "@/lib/paper/indiaBook";
import { safeEqual } from "@/lib/server/owner";
import { angelDeps, loadAngelSession, loadBook, serverPaperEnabled, withBook } from "@/lib/server/paperIndia";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/cron/paper-india with "Authorization: Bearer $CRON_SECRET" (cron-job.org, every minute).
 * Runs the India paper book with the tab closed. Skips outside NSE/MCX sessions and when there's nothing to do.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: { message: "Unauthorized", code: "unauthorized" } }, { status: 401 });
  if (!serverPaperEnabled()) return NextResponse.json({ ok: false, skipped: "not_configured" });
  const now = Date.now();
  if (!sessionStatus("equity", now).open && !sessionStatus("mcx", now).open) return NextResponse.json({ ok: true, skipped: "market_closed" });
  const peek = await loadBook();
  if (!peek || (watchKeys(peek).length === 0 && !peek.runs.some((r) => r.status === "running"))) return NextResponse.json({ ok: true, skipped: "nothing_to_do" });
  // An open tab ticked within 20 s: let it drive.
  if (peek.tickBy === "browser" && peek.tickAt && now - peek.tickAt < 20_000) return NextResponse.json({ ok: true, skipped: "tab_active" });
  const session = await loadAngelSession();
  try {
    const out = await withBook(async (cur) => {
      if (!session) return { book: { ...cur, blocked: "Angel One isn't signed in on the server. Sign in in Settings (sessions end at midnight IST).", tickAt: now, tickBy: "server" as const } };
      try {
        return { book: { ...(await tickBook(cur, angelDeps(session), now, { by: "server" })), blocked: null } };
      } catch (e) {
        return { book: { ...cur, blocked: (e as Error).message, tickAt: now, tickBy: "server" as const } };
      }
    });
    return NextResponse.json({ ok: !out.book.blocked, rev: out.book.rev, blocked: out.book.blocked });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 200 });
  }
}
