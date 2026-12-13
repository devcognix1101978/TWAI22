import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { ANGEL_COOKIE, unsealSession } from "@/lib/brokers/session";
import { clearAngelSession } from "@/lib/server/paperIndia";

export const dynamic = "force-dynamic";

export async function POST() {
  const jar = await cookies();
  const session = unsealSession(jar.get(ANGEL_COOKIE)?.value);
  if (session) await angel.logout(session);
  await clearAngelSession().catch(() => undefined);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ANGEL_COOKIE);
  return res;
}
