import { AICore } from "@/components/command/AICore";
import { AgentGrid } from "@/components/command/AgentGrid";
import { ConnectivityPanel } from "@/components/command/ConnectivityPanel";
import { SessionsPanel } from "@/components/command/SessionsPanel";
import { IndiaWatchPanel, WatchlistPanel } from "@/components/command/WatchlistPanel";

export default function CommandCentre() {
  return (
    <div className="mx-auto max-w-[1880px]">
      <h1 className="sr-only">Command Centre</h1>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px] 3xl:grid-cols-[minmax(0,1fr)_400px_420px]">
        <div className="flex min-w-0 flex-col gap-4 xl:col-start-1 xl:row-start-1 3xl:row-span-2">
          <AICore />
          <AgentGrid />
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <SessionsPanel />
          <WatchlistPanel />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:col-start-1 xl:row-start-2 3xl:col-start-3 3xl:row-span-2 3xl:row-start-1 3xl:grid-cols-1">
          <ConnectivityPanel />
          <IndiaWatchPanel />
        </div>
      </div>
    </div>
  );
}
