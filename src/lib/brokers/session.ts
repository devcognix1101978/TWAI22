import "server-only";
/**
 * Broker session cookie: AES-256-GCM encrypted, httpOnly, SameSite=Lax.
 * Key = SHA-256(SESSION_SECRET || KITE_API_SECRET || ANGEL_API_SECRET). The access token never
 * reaches localStorage.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { BrokerSession } from "./types";

export const KITE_COOKIE = "twai_kite";
export const ANGEL_COOKIE = "twai_angel";

function key(): Buffer | null {
  const secret = process.env.SESSION_SECRET?.trim() || process.env.KITE_API_SECRET?.trim() || process.env.ANGEL_API_SECRET?.trim();
  if (!secret) return null;
  return createHash("sha256").update(`twai-session:${secret}`).digest();
}

export function sealSession(s: BrokerSession): string {
  const k = key();
  if (!k) throw new Error("No secret available to seal the session");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const enc = Buffer.concat([c.update(JSON.stringify(s), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}

export function unsealSession(token: string | undefined | null): BrokerSession | null {
  if (!token) return null;
  const k = key();
  if (!k) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const d = createDecipheriv("aes-256-gcm", k, iv);
    d.setAuthTag(tag);
    const s = JSON.parse(Buffer.concat([d.update(enc), d.final()]).toString("utf8")) as BrokerSession;
    if (!s.accessToken || s.expiresAt < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}
