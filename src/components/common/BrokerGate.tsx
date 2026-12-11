"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, StateView } from "@/components/ui";
import { AngelLogin } from "@/components/common/AngelLogin";
import { PROVIDER_LABEL, useBroker } from "@/lib/store/broker";

/** Renders children only when an India broker (Angel One or Kite) is configured AND signed in; otherwise an honest state. */
export function BrokerGate({ children, what }: { children: ReactNode; what: string }) {
  const status = useBroker((s) => s.status);
  const error = useBroker((s) => s.error);
  if (!status && error)
    return <StateView state="error" title="Could not reach the server" description={error} />;
  if (!status) return <StateView state="loading" title="Checking broker connection" rows={6} />;
  const india = status.india;
  if (!india.provider || !india.configured)
    return (
      <StateView
        state="not-configured"
        title="Broker not configured"
        description={
          <>
            {what} is available only through your own broker API: Angel One SmartAPI (<code className="num">ANGEL_API_KEY</code>) or Zerodha Kite Connect (
            <code className="num">KITE_API_KEY</code>, <code className="num">KITE_API_SECRET</code>). No placeholder quotes are shown.
          </>
        }
        action={
          <Link href="/settings#broker">
            <Button variant="primary" icon="plug">Connect broker</Button>
          </Link>
        }
      />
    );
  if (!india.connected)
    return india.provider === "angel" ? (
      <div className="flex flex-col gap-3 p-4">
        <StateView
          state="disconnected"
          compact
          title="Angel One sign-in required"
          description="SmartAPI sessions end at midnight IST. Sign in with your client ID, MPIN and the TOTP code from your authenticator app."
        />
        <AngelLogin />
      </div>
    ) : (
      <StateView
        state="disconnected"
        title="Kite login required"
        description="Your Kite app is configured. Kite access tokens expire daily at 06:00 IST — log in to stream quotes."
        action={
          <a href="/api/broker/kite/login">
            <Button variant="primary" icon="plug">Log in with Kite</Button>
          </a>
        }
      />
    );
  return <>{children}</>;
}

export function useIndiaProviderLabel(): string {
  const p = useBroker((s) => s.status?.india.provider);
  return p ? PROVIDER_LABEL[p] : "your broker";
}
