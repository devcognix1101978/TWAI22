import { NextResponse } from "next/server";
import { angel } from "@/lib/brokers/angel";
import { brokerErrorResponse, requireAngel } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAngel();
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ holdings: await angel.holdings(auth.session), fetchedAt: Date.now() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return brokerErrorResponse(e);
  }
}
