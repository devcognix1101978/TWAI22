import type { Metadata } from "next";
import { Suspense } from "react";
import { StateView } from "@/components/ui";
import { SettingsView } from "./SettingsView";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<StateView state="loading" rows={6} />}>
      <SettingsView />
    </Suspense>
  );
}
