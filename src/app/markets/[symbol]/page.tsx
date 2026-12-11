import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CryptoSymbol } from "@/components/markets/CryptoSymbol";
import { FxSymbol } from "@/components/markets/FxSymbol";
import { IndiaSymbol } from "@/components/markets/IndiaSymbol";
import { parseSymbolId } from "@/lib/market/types";

type Params = Promise<{ symbol: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const ref = parseSymbolId((await params).symbol);
  return { title: ref ? `${ref.symbol} · ${ref.venue.toUpperCase()}` : "Symbol" };
}

export default async function SymbolPage({ params }: { params: Params }) {
  const ref = parseSymbolId((await params).symbol);
  if (!ref) notFound();
  const sym = ref.symbol.toUpperCase();
  if (ref.venue === "crypto") {
    if (!/^[A-Z0-9]{5,20}$/.test(sym)) notFound();
    return <CryptoSymbol symbol={sym} />;
  }
  if (ref.venue === "fx") {
    if (!/^[A-Z]{6}$/.test(sym)) notFound();
    return <FxSymbol pair={sym} />;
  }
  return <IndiaSymbol venue={ref.venue} symbol={ref.symbol} />;
}
