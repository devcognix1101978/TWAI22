import { NextResponse, type NextRequest } from "next/server";
import { applyAction, emptyBook, type BookAction, type IndiaBook } from "@/lib/paper/indiaBook";
import { jerr, paperContext } from "@/lib/server/paperRoute";
import { loadBook, withBook } from "@/lib/server/paperIndia";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET → { book, angelOnServer }. book is null until the account is first used or imported. */
export async function GET() {
  const ctx = await paperContext();
  if ("response" in ctx) return ctx.response;
  return NextResponse.json({ book: await loadBook(), angelOnServer: ctx.angelOnServer }, { headers: { "Cache-Control": "no-store" } });
}

const ACTIONS = new Set(["order", "cancel", "kill", "limits", "reset", "startRun", "stopRun", "removeRun", "contract"]);

/** POST { action } applies one action; POST { import: book } seeds an empty server account from this browser. */
export async function POST(req: NextRequest) {
  const ctx = await paperContext();
  if ("response" in ctx) return ctx.response;
  let body: { action?: BookAction; import?: IndiaBook };
  try {
    body = await req.json();
  } catch {
    return jerr("Invalid JSON", 400, "bad_request");
  }
  try {
    if (body.import) {
      const imp = body.import;
      if (!imp.state || !Array.isArray(imp.runs)) return jerr("Bad import", 400, "bad_request");
      const out = await withBook(async (cur) => {
        if (cur.rev > 0 && (cur.state.orders.length > 0 || cur.runs.length > 0)) return { book: cur, result: false };
        return { book: { ...emptyBook(), state: imp.state, runs: imp.runs, contracts: imp.contracts ?? {}, quotes: {} }, result: true };
      });
      return NextResponse.json({ book: out.book, imported: out.result }, { headers: { "Cache-Control": "no-store" } });
    }
    const a = body.action;
    if (!a || !ACTIONS.has(a.type)) return jerr("Unknown action", 400, "bad_request");
    const out = await withBook(async (cur) => {
      const r = await applyAction(cur, ctx.deps, a, Date.now());
      return { book: r.book, result: r.orderId };
    });
    return NextResponse.json({ book: out.book, orderId: out.result ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const status = (e as { status?: number }).status ?? 502;
    return jerr((e as Error).message, status, status === 409 ? "busy" : "paper_error");
  }
}
