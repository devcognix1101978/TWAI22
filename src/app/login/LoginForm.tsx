"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";

export function LoginForm() {
  const next = useSearchParams().get("next") || "/";
  const [state, setState] = useState<{ lock: boolean; passwordSet: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/state", { cache: "no-store" })
      .then((r) => r.json())
      .then(setState)
      .catch(() => setState({ lock: true, passwordSet: true }));
  }, []);

  const setup = state ? !state.passwordSet : false;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, setupKey: setup ? setupKey : undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: { message: string } };
      if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
      // Full navigation: a soft router.replace can reuse a prefetched redirect to /login made before the cookie existed.
      window.location.assign(next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <p className="text-sm text-fg-muted" role="status">Loading…</p>;
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label={setup ? "Set owner password" : "Owner sign in"}>
      {setup ? (
        <>
          <p className="text-sm text-fg-secondary">First sign-in: enter the server setup key and choose your password.</p>
          <Input label="Setup key" type="password" autoComplete="off" value={setupKey} onChange={(e) => setSetupKey(e.target.value)} required />
        </>
      ) : null}
      <Input label={setup ? "New password (8+ characters)" : "Password"} type="password" autoComplete={setup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
      {error ? <p className="text-sm text-bear" role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy || password.length < 8}>
        {busy ? "Signing in…" : setup ? "Set password and sign in" : "Sign in"}
      </Button>
    </form>
  );
}
