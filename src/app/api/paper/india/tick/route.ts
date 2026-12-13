import { NextResponse, type NextRequest } from "next/server";
import { tickBook } from "@/lib/paper/indiaBook";
import { jerr, paperContext } from "@/lib/server/paperRoute";
import { withBook } from "@/lib/server/paperIndia";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** POST { extraKeys? } — an open tab moves the server book forward (same step as the cron). */
export async function POST(req: NextRequest) {
  const ctx = await paperContext();
  if ("response" in ctx) return ctx.response;
  const body = (await req.json().catch(() => ({}))) as { extraKeys?: unknown };
  const extraKeys = Array.isArray(body.extraKeys) ? body.extraKeys.filter((k): k is string => typeof k === "string" && /^[A-Z]{2,5}:[A-Za-z0-9 &\-_.]{1,40}$/.test(k)).slice(0, 5) : [];
  try {
    const out = await withBook(async (cur) => {
      if (!ctx.angelOnServer) return { book: { ...cur, blocked: "Angel One isn't signed in. Sign in in Settings (sessions end at midnight IST)." } };
      try {
        const book = await tickBook(cur, ctx.deps, Date.now(), { by: "browser", extraKeys });
        return { book: { ...book, blocked: null } };
      } catch (e) {
        return { book: { ...cur, blocked: (e as Error).message } };
      }
    });
    return NextResponse.json({ book: out.book, angelOnServer: ctx.angelOnServer }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const status = (e as { status?: number }).status ?? 502;
    return jerr((e as Error).message, status, status === 409 ? "busy" : "paper_error");
  }
}
