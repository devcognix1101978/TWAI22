import { NextResponse } from "next/server";
import { ownerLockEnabled } from "@/lib/owner-token";
import { ownerPasswordSet } from "@/lib/server/owner";

export const dynamic = "force-dynamic";

/** { lock, passwordSet } — whether the login page should ask for a setup key. */
export async function GET() {
  const lock = ownerLockEnabled();
  return NextResponse.json({ lock, passwordSet: lock ? await ownerPasswordSet() : true }, { headers: { "Cache-Control": "no-store" } });
}
