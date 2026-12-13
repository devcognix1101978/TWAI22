import "server-only";
/** Minimal Upstash Redis REST client (Vercel Marketplace sets KV_REST_API_URL / KV_REST_API_TOKEN). */

function cfg(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export function redisConfigured(): boolean {
  return cfg() !== null;
}

export async function redis<T = unknown>(...cmd: (string | number)[]): Promise<T> {
  const c = cfg();
  if (!c) throw new Error("Redis is not configured");
  const res = await fetch(c.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok || body.error) throw new Error(`Redis: ${body.error ?? `HTTP ${res.status}`}`);
  return body.result as T;
}

export async function getJson<T>(key: string): Promise<T | null> {
  const v = await redis<string | null>("GET", key);
  return v ? (JSON.parse(v) as T) : null;
}

export async function setJson(key: string, value: unknown, ttlSec?: number): Promise<void> {
  if (ttlSec) await redis("SET", key, JSON.stringify(value), "EX", Math.max(1, Math.floor(ttlSec)));
  else await redis("SET", key, JSON.stringify(value));
}

/** Short mutual-exclusion lock. Returns a release function, or null if it couldn't be taken in time. */
export async function lock(key: string, ttlMs = 25_000, waitMs = 8_000): Promise<(() => Promise<void>) | null> {
  const token = Math.random().toString(36).slice(2);
  const until = Date.now() + waitMs;
  for (;;) {
    const ok = await redis<string | null>("SET", key, token, "NX", "PX", ttlMs);
    if (ok === "OK") {
      return async () => {
        const cur = await redis<string | null>("GET", key);
        if (cur === token) await redis("DEL", key);
      };
    }
    if (Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 250));
  }
}
