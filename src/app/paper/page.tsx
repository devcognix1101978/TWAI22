import type { Metadata } from "next";
import { Suspense } from "react";
import { StateView } from "@/components/ui";
import { PaperView } from "./PaperView";

export const metadata: Metadata = { title: "Paper Trading" };

export default function PaperPage() {
  return (
    <Suspense fallback={<StateView state="loading" rows={8} />}>
      <PaperView />
    </Suspense>
  );
}
