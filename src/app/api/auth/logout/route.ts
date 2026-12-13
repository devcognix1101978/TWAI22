import { NextResponse } from "next/server";
import { OWNER_COOKIE } from "@/lib/owner-token";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(OWNER_COOKIE);
  return res;
}
