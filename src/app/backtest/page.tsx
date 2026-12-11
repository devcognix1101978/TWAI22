import type { Metadata } from "next";
import { Suspense } from "react";
import { StateView } from "@/components/ui";
import { BacktestView } from "./BacktestView";

export const metadata: Metadata = { title: "Backtest" };

export default function BacktestPage() {
  return (
    <Suspense fallback={<StateView state="loading" rows={8} />}>
      <BacktestView />
    </Suspense>
  );
}
