import type { Metadata } from "next";
import { Suspense } from "react";
import { StateView } from "@/components/ui";
import { MarketsView } from "./MarketsView";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return (
    <Suspense fallback={<StateView state="loading" rows={8} />}>
      <MarketsView />
    </Suspense>
  );
}
