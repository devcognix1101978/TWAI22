import Link from "next/link";
import { Button, StateView } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-10">
      <h1 className="sr-only">Not found</h1>
      <StateView state="empty" title="Page not found" description="That route or symbol does not exist." action={<Link href="/"><Button variant="primary">Back to Command Centre</Button></Link>} />
    </div>
  );
}
