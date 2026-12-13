import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { OWNER_COOKIE, ownerLockEnabled, verifyOwnerToken } from "@/lib/owner-token";
import { getJson, redisConfigured, setJson } from "./redis";

const PW_KEY = "twai:owner:pw";

interface PwRecord {
  salt: string;
  hash: string;
  setAt: number;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function ownerPasswordSet(): Promise<boolean> {
  if (process.env.TWAI_OWNER_PASSWORD) return true;
  if (!redisConfigured()) return false;
  return Boolean(await getJson<PwRecord>(PW_KEY));
}

export async function setOwnerPassword(pw: string): Promise<void> {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pw, salt, 32).toString("hex");
  await setJson(PW_KEY, { salt, hash, setAt: Date.now() } satisfies PwRecord);
}

export async function checkOwnerPassword(pw: string): Promise<boolean> {
  const envPw = process.env.TWAI_OWNER_PASSWORD;
  if (envPw) return safeEqual(pw, envPw);
  if (!redisConfigured()) return false;
  const rec = await getJson<PwRecord>(PW_KEY);
  if (!rec) return false;
  return safeEqual(scryptSync(pw, rec.salt, 32).toString("hex"), rec.hash);
}

/** True when the lock is off (local/dev) or the request carries a valid owner cookie. */
export async function isOwner(): Promise<boolean> {
  if (!ownerLockEnabled()) return true;
  const jar = await cookies();
  return verifyOwnerToken(process.env.SESSION_SECRET!.trim(), jar.get(OWNER_COOKIE)?.value);
}
