"use client";
import { useState } from "react";
import { Button, Input, useToast } from "@/components/ui";
import { useBroker } from "@/lib/store/broker";

/**
 * Angel One SmartAPI sign-in: client ID, MPIN and the current TOTP code.
 * Sent once to this app's server, which forwards them to Angel One and keeps
 * only the resulting session token (encrypted cookie, ends at midnight IST).
 */
export function AngelLogin({ compact = false, id }: { compact?: boolean; id?: string }) {
  const refresh = useBroker((s) => s.refresh);
  const { push } = useToast();
  const [clientCode, setClientCode] = useState("");
  const [pin, setPin] = useState("");
  const [totp, setTotp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/broker/angel/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientCode, pin, totp }),
      });
      const body = (await res.json().catch(() => ({}))) as { userName?: string; error?: { message: string } };
      if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
      setPin("");
      setTotp("");
      push({ tone: "success", title: "Angel One connected", body: body.userName ? `Signed in as ${body.userName}` : undefined });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      id={id}
      aria-label="Angel One sign-in"
      className={compact ? "flex flex-col gap-2" : "grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Input label="Client ID" autoComplete="username" value={clientCode} onChange={(e) => setClientCode(e.target.value)} required />
      <Input label="MPIN" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} required />
      <Input label="TOTP code" mono inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value)} required />
      <Button type="submit" variant="primary" icon="plug" disabled={busy || !clientCode || !pin || totp.length !== 6}>
        {busy ? "Signing in…" : "Sign in to Angel One"}
      </Button>
      {error ? (
        <p role="alert" className="text-[12px] text-bear sm:col-span-4">
          {error}
        </p>
      ) : null}
    </form>
  );
}
