import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/brokers/route-helpers";

export const dynamic = "force-dynamic";

/**
 * Optional plain-language explanation of a backtest's metrics via Gemini.
 * Returns 503 not_configured when GEMINI_API_KEY is absent. The model only
 * receives numbers the user's own backtest produced.
 */
export async function POST(req: NextRequest) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return jsonError("GEMINI_API_KEY is not set on the server.", 503, "not_configured");
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return jsonError("Invalid JSON", 400, "bad_request");
  }
  const text = JSON.stringify(payload).slice(0, 6000);
  const prompt =
    "You are a quantitative analyst. Explain these backtest results to a retail trader in under 160 words. " +
    "Be factual, mention the main risks (drawdown, overfitting, small trade count, fees), do not give investment advice, " +
    "and do not invent numbers that are not in the data.\n\nDATA:\n" + text;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }),
      cache: "no-store",
    });
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } };
    if (!res.ok) return jsonError(body.error?.message ?? `Gemini HTTP ${res.status}`, 502, "llm_error");
    const out = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!out) return jsonError("Empty response from model", 502, "llm_error");
    return NextResponse.json({ text: out, model });
  } catch (e) {
    return jsonError((e as Error).message, 502, "llm_error");
  }
}
