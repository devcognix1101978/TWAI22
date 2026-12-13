import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, OWNER_TTL_MS, makeOwnerToken, ownerLockEnabled } from "@/lib/owner-token";
import { checkOwnerPassword, ownerPasswordSet, safeEqual, setOwnerPassword } from "@/lib/server/owner";
import { redis, redisConfigured } from "@/lib/server/redis";

export const dynamic = "force-dynamic";

const err = (message: string, status: number, code: string) => NextResponse.json({ error: { message, code } }, { status });

/**
 * POST /api/auth/login { password, setupKey? }
 * First time (no owner password yet): setupKey must equal the server's CRON_SECRET, and the password is set.
 * Afterwards: password must match. Wrong attempts are rate-limited (10 per 15 min per IP).
 */
export async function POST(req: NextRequest) {
  if (!ownerLockEnabled()) return NextResponse.json({ ok: true, lock: false });
  let body: { password?: unknown; setupKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Invalid JSON", 400, "bad_request");
  }
  const password = typeof body.password === "string" ? body.password : "";
  const setupKey = typeof body.setupKey === "string" ? body.setupKey.trim() : "";
  if (password.length < 8 || password.length > 200) return err("Password must be 8–200 characters.", 400, "bad_request");

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rlKey = `twai:auth:fail:${ip}`;
  if (redisConfigured()) {
    const fails = Number((await redis<string | null>("GET", rlKey)) ?? 0);
    if (fails >= 10) return err("Too many attempts. Try again in 15 minutes.", 429, "rate_limited");
  }

  let ok = false;
  if (!(await ownerPasswordSet())) {
    const cron = process.env.CRON_SECRET?.trim();
    if (!cron || !setupKey || !safeEqual(setupKey, cron)) {
      ok = false;
    } else {
      await setOwnerPassword(password);
      ok = true;
    }
  } else {
    ok = await checkOwnerPassword(password);
  }
  if (!ok) {
    if (redisConfigured()) {
      await redis("INCR", rlKey);
      await redis("EXPIRE", rlKey, 900);
    }
    return err("That password (or setup key) isn't right.", 401, "bad_credentials");
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, await makeOwnerToken(process.env.SESSION_SECRET!.trim()), {
    httpOnly: true,
    secure: req.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(OWNER_TTL_MS / 1000),
  });
  return res;
}
