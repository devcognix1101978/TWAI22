"use client";
import { Button, StateView } from "@/components/ui";

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl py-10">
      <StateView state="error" title="This view crashed" description={error.message} action={<Button onClick={reset}>Try again</Button>} />
    </div>
  );
}
