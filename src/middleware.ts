import { NextResponse, type NextRequest } from "next/server";
import { OWNER_COOKIE, ownerLockEnabled, verifyOwnerToken } from "@/lib/owner-token";

/** Owner lock: when server storage is configured, every page and API needs the owner's sign-in. */
const OPEN = [/^\/login$/, /^\/api\/auth\//, /^\/api\/cron\//, /^\/api\/health$/];

export async function middleware(req: NextRequest) {
  if (!ownerLockEnabled()) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (OPEN.some((r) => r.test(pathname))) return NextResponse.next();
  const ok = await verifyOwnerToken(process.env.SESSION_SECRET!.trim(), req.cookies.get(OWNER_COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { message: "Sign in to TWAI first.", code: "owner_required" } }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)"],
};
