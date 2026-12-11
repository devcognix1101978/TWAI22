import { NextResponse } from "next/server";
import { kite } from "@/lib/brokers/kite";
import { jsonError } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

/** Starts the Kite Connect login redirect flow. */
export async function GET() {
  if (!kite.isConfigured()) return jsonError("Set KITE_API_KEY and KITE_API_SECRET on the server first.", 503, "not_configured");
  return NextResponse.redirect(kite.loginUrl());
}
