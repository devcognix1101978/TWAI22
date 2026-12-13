/**
 * Owner sign-in token (works in the Edge middleware and in Node routes): "<expiryMs>.<hex HMAC-SHA256>",
 * keyed by SESSION_SECRET. Cookie: twai_owner (httpOnly, 30 days).
 */
export const OWNER_COOKIE = "twai_owner";
export const OWNER_TTL_MS = 30 * 86400_000;

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`twai-owner:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function makeOwnerToken(secret: string, now = Date.now()): Promise<string> {
  const exp = String(now + OWNER_TTL_MS);
  return `${exp}.${await hmac(secret, exp)}`;
}

export async function verifyOwnerToken(secret: string, token: string | undefined, now = Date.now()): Promise<boolean> {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !(Number(exp) > now)) return false;
  const want = await hmac(secret, exp);
  if (want.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

/** The owner lock is on whenever server storage is configured (or an env password is set). */
export function ownerLockEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || env.TWAI_OWNER_PASSWORD) && env.SESSION_SECRET);
}
