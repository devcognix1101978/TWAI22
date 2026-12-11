"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Button, Input, Modal, Panel, Select, StateView, useToast } from "@/components/ui";
import { ConditionList } from "@/components/strategy/ConditionEditor";
import { CRYPTO_UNIVERSE } from "@/lib/data/binance";
import { formatDateTime } from "@/lib/format";
import { uid } from "@/lib/id";
import { INTERVALS, type Interval } from "@/lib/market/types";
import { useMounted } from "@/lib/hooks/useNow";
import { useSettings } from "@/lib/store/settings";
import { useStrategies } from "@/lib/store/strategies";
import { strategyTemplates } from "@/lib/strategy/templates";
import { conditionLabel, type Strategy } from "@/lib/strategy/types";

function blank(): Strategy {
  const now = Date.now();
  return {
    id: uid("st_"),
    name: "Untitled strategy",
    symbol: "BTCUSDT",
    venue: "crypto",
    interval: "1h",
    entry: [{ id: uid("c_"), left: { kind: "price", field: "close" }, op: "crossAbove", right: { kind: "sma", period: 50 } }],
    exit: [{ id: uid("c_"), left: { kind: "price", field: "close" }, op: "crossBelow", right: { kind: "sma", period: 50 } }],
    stopLossPct: 5,
    takeProfitPct: null,
    positionSizePct: 100,
    feeBps: 10,
    slippageBps: 2,
    createdAt: now,
    updatedAt: now,
  };
}

function validate(s: Strategy): string[] {
  const errs: string[] = [];
  if (!s.name.trim()) errs.push("Name is required.");
  if (s.entry.length === 0) errs.push("Add at least one entry condition.");
  if (s.positionSizePct <= 0 || s.positionSizePct > 100) errs.push("Position size must be 1–100%.");
  if (s.stopLossPct !== null && (s.stopLossPct <= 0 || s.stopLossPct >= 100)) errs.push("Stop loss must be between 0 and 100%.");
  if (s.takeProfitPct !== null && s.takeProfitPct <= 0) errs.push("Take profit must be positive.");
  return errs;
}

export function StrategiesView() {
  const mounted = useMounted();
  const { strategies, save, remove } = useStrategies();
  const tz = useSettings((s) => s.tz);
  const [draft, setDraft] = useState<Strategy | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Strategy | null>(null);
  const { push } = useToast();
  const errors = useMemo(() => (draft ? validate(draft) : []), [draft]);
  const set = (patch: Partial<Strategy>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const optNum = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Strategies</h1>
          <p className="text-sm text-fg-secondary">Rule-based, long-only strategies on indicators. Saved in this browser only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon="plus" variant="primary" onClick={() => setDraft(blank())}>New strategy</Button>
          {strategyTemplates().map((t) => (
            <Button key={t.name} icon="layers" onClick={() => setDraft(t)}>{t.name}</Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Panel title="Saved" eyebrow="Local storage" padded={false}>
          {!mounted ? (
            <StateView state="loading" rows={4} />
          ) : strategies.length === 0 ? (
            <StateView state="empty" compact title="No strategies yet" description="Create one or start from a rule template." />
          ) : (
            <ul className="divide-y divide-line">
              {strategies.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{s.name}</p>
                      <p className="num text-[11px] text-fg-muted">{s.symbol} · {s.interval} · updated {formatDateTime(s.updatedAt, tz)}</p>
                    </div>
                    <Badge tone="brand">{s.entry.length}/{s.exit.length}</Badge>
                  </div>
                  <p className="line-clamp-2 text-[12px] text-fg-secondary">Entry: {s.entry.map(conditionLabel).join(" AND ")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setDraft(structuredClone(s))}>Edit</Button>
                    <Link href={`/backtest?id=${s.id}`}><Button size="sm" icon="play">Backtest</Button></Link>
                    <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirmDelete(s)}>Delete</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={draft ? "Edit strategy" : "Builder"} eyebrow="Rules">
          {!draft ? (
            <StateView state="empty" title="Nothing open" description="Pick a saved strategy or create a new one to edit its rules." action={<Button variant="primary" icon="plus" onClick={() => setDraft(blank())}>New strategy</Button>} />
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (errors.length) return;
                save(draft);
                push({ tone: "success", title: "Strategy saved", body: `${draft.name} is stored in this browser.` });
              }}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Input label="Name" value={draft.name} onChange={(e) => set({ name: e.target.value })} wrapperClassName="sm:col-span-2" />
                <Select label="Symbol (Binance spot)" value={draft.symbol} onChange={(e) => set({ symbol: e.target.value })} options={CRYPTO_UNIVERSE.map((s) => ({ value: s, label: s }))} />
                <Select label="Interval" value={draft.interval} onChange={(e) => set({ interval: e.target.value as Interval })} options={INTERVALS.map((i) => ({ value: i.id, label: i.label }))} />
              </div>
              <ConditionList title="Entry — all must hold" hint="Evaluated on each bar close; the order fills at the next bar's open." conditions={draft.entry} onChange={(entry) => set({ entry })} />
              <ConditionList title="Exit — any triggers" hint="Optional. Stop-loss and take-profit below are checked intrabar." conditions={draft.exit} onChange={(exit) => set({ exit })} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <Input label="Stop loss %" mono type="number" step="0.1" min={0} placeholder="none" value={draft.stopLossPct ?? ""} onChange={(e) => set({ stopLossPct: optNum(e.target.value) })} />
                <Input label="Take profit %" mono type="number" step="0.1" min={0} placeholder="none" value={draft.takeProfitPct ?? ""} onChange={(e) => set({ takeProfitPct: optNum(e.target.value) })} />
                <Input label="Size % of equity" mono type="number" min={1} max={100} value={draft.positionSizePct} onChange={(e) => set({ positionSizePct: Number(e.target.value) })} />
                <Input label="Fee (bps)" mono type="number" min={0} max={100} value={draft.feeBps} onChange={(e) => set({ feeBps: Math.max(0, Number(e.target.value)) })} hint="10 bps = 0.10%" />
                <Input label="Slippage (bps)" mono type="number" min={0} max={100} value={draft.slippageBps} onChange={(e) => set({ slippageBps: Math.max(0, Number(e.target.value)) })} />
              </div>
              {errors.length ? (
                <ul className="rounded-md border border-bear/40 bg-bear/10 p-3 text-[13px] text-bear" role="alert">
                  {errors.map((e) => <li key={e}>{e}</li>)}
                </ul>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" icon="check" disabled={errors.length > 0}>Save strategy</Button>
                <Button onClick={() => setDraft(null)}>Close</Button>
                {mounted && strategies.some((s) => s.id === draft.id) ? (
                  <Link href={`/backtest?id=${draft.id}`}><Button icon="play">Backtest saved version</Button></Link>
                ) : null}
              </div>
            </form>
          )}
        </Panel>
      </div>
      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title="Delete strategy?"
        description={confirmDelete ? `“${confirmDelete.name}” will be removed from this browser.` : undefined}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <Button variant="danger" icon="trash" onClick={() => { if (confirmDelete) { remove(confirmDelete.id); if (draft?.id === confirmDelete.id) setDraft(null); } setConfirmDelete(null); }}>Delete</Button>
          </>
        }
      />
    </div>
  );
}
