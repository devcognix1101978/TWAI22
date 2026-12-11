import type { Metadata } from "next";
import { Suspense } from "react";
import { StateView } from "@/components/ui";
import { ResearchView } from "./ResearchView";

export const metadata: Metadata = { title: "Research" };

export default function ResearchPage() {
  return (
    <Suspense fallback={<StateView state="loading" rows={8} />}>
      <ResearchView />
    </Suspense>
  );
}
