import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { KITE_COOKIE, unsealSession } from "@/lib/brokers/session";

export const dynamic = "force-dynamic";

export async function POST() {
  const jar = await cookies();
  const session = unsealSession(jar.get(KITE_COOKIE)?.value);
  if (session) await kite.logout(session);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(KITE_COOKIE);
  return res;
}
