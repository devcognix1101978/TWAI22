"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, StateView } from "@/components/ui";
import { useBroker } from "@/lib/store/broker";

/** Renders children only when the Kite broker is configured AND logged in; otherwise an honest state. */
export function BrokerGate({ children, what }: { children: ReactNode; what: string }) {
  const status = useBroker((s) => s.status);
  const error = useBroker((s) => s.error);
  if (!status && error)
    return <StateView state="error" title="Could not reach the server" description={error} />;
  if (!status) return <StateView state="loading" title="Checking broker connection" rows={6} />;
  const k = status.kite;
  if (!k.configured)
    return (
      <StateView
        state="not-configured"
        title="Broker not configured"
        description={
          <>
            {what} is available only through your own Zerodha Kite Connect app. Set <code className="num">KITE_API_KEY</code> and{" "}
            <code className="num">KITE_API_SECRET</code> on the server, then log in. No placeholder quotes are shown.
          </>
        }
        action={
          <Link href="/settings#broker">
            <Button variant="primary" icon="plug">Connect broker</Button>
          </Link>
        }
      />
    );
  if (!k.connected)
    return (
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
