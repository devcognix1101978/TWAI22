"use client";
import { IconButton, Input, Select } from "@/components/ui";
import { uid } from "@/lib/id";
import { COMPARATOR_LABEL, type Comparator, type Condition, type Operand } from "@/lib/strategy/types";

const KIND_OPTIONS = [
  { value: "price:close", label: "Close" },
  { value: "price:open", label: "Open" },
  { value: "price:high", label: "High" },
  { value: "price:low", label: "Low" },
  { value: "sma", label: "SMA" },
  { value: "ema", label: "EMA" },
  { value: "rsi", label: "RSI" },
  { value: "macd:line", label: "MACD line" },
  { value: "macd:signal", label: "MACD signal" },
  { value: "macd:hist", label: "MACD histogram" },
  { value: "bb:upper", label: "Bollinger upper" },
  { value: "bb:mid", label: "Bollinger mid" },
  { value: "bb:lower", label: "Bollinger lower" },
  { value: "atr", label: "ATR" },
  { value: "const", label: "Number" },
];

function kindValue(o: Operand): string {
  if (o.kind === "price") return `price:${o.field}`;
  if (o.kind === "macd") return `macd:${o.part}`;
  if (o.kind === "bb") return `bb:${o.band}`;
  return o.kind;
}

function defaultOperand(v: string): Operand {
  const [k, sub] = v.split(":");
  switch (k) {
    case "price":
      return { kind: "price", field: (sub as "close") ?? "close" };
    case "sma":
      return { kind: "sma", period: 20 };
    case "ema":
      return { kind: "ema", period: 20 };
    case "rsi":
      return { kind: "rsi", period: 14 };
    case "macd":
      return { kind: "macd", part: (sub as "line") ?? "line", fast: 12, slow: 26, signal: 9 };
    case "bb":
      return { kind: "bb", band: (sub as "upper") ?? "upper", period: 20, mult: 2 };
    case "atr":
      return { kind: "atr", period: 14 };
    default:
      return { kind: "const", value: 50 };
  }
}

function num(v: string, fallback: number, min = 1, max = 1000, int = true): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const c = Math.min(Math.max(n, min), max);
  return int ? Math.round(c) : c;
}

function OperandEditor({ value, onChange, label }: { value: Operand; onChange: (o: Operand) => void; label: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-2">
      <Select
        label={label}
        value={kindValue(value)}
        onChange={(e) => onChange(defaultOperand(e.target.value))}
        options={KIND_OPTIONS}
        wrapperClassName="w-[160px]"
      />
      {"period" in value ? (
        <Input label="Period" mono type="number" inputMode="numeric" min={1} max={500} value={value.period} onChange={(e) => onChange({ ...value, period: num(e.target.value, value.period, 1, 500) } as Operand)} wrapperClassName="w-[84px]" />
      ) : null}
      {value.kind === "bb" ? (
        <Input label="σ" mono type="number" step="0.5" min={0.5} max={5} value={value.mult} onChange={(e) => onChange({ ...value, mult: num(e.target.value, value.mult, 0.5, 5, false) })} wrapperClassName="w-[72px]" />
      ) : null}
      {value.kind === "macd" ? (
        <>
          <Input label="Fast" mono type="number" value={value.fast} onChange={(e) => onChange({ ...value, fast: num(e.target.value, value.fast, 1, 100) })} wrapperClassName="w-[72px]" />
          <Input label="Slow" mono type="number" value={value.slow} onChange={(e) => onChange({ ...value, slow: num(e.target.value, value.slow, 2, 200) })} wrapperClassName="w-[72px]" />
          <Input label="Signal" mono type="number" value={value.signal} onChange={(e) => onChange({ ...value, signal: num(e.target.value, value.signal, 1, 100) })} wrapperClassName="w-[72px]" />
        </>
      ) : null}
      {value.kind === "const" ? (
        <Input label="Value" mono type="number" step="any" value={value.value} onChange={(e) => onChange({ ...value, value: Number(e.target.value) || 0 })} wrapperClassName="w-[110px]" />
      ) : null}
    </div>
  );
}

export function ConditionList({
  title,
  hint,
  conditions,
  onChange,
}: {
  title: string;
  hint: string;
  conditions: Condition[];
  onChange: (c: Condition[]) => void;
}) {
  const update = (id: string, patch: Partial<Condition>) => onChange(conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <fieldset className="rounded-md border border-line p-3">
      <legend className="px-1 text-[13px] font-semibold text-fg">{title}</legend>
      <p className="mb-3 text-[12px] text-fg-muted">{hint}</p>
      <ol className="flex flex-col gap-3">
        {conditions.map((c, i) => (
          <li key={c.id} className="rounded-md border border-line bg-surface-2 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="num text-[11px] text-fg-muted">#{i + 1}</span>
              <IconButton icon="trash" size="sm" label={`Remove condition ${i + 1}`} onClick={() => onChange(conditions.filter((x) => x.id !== c.id))} />
            </div>
            <div className="flex flex-col gap-3 2xl:flex-row 2xl:flex-wrap 2xl:items-end">
              <OperandEditor label="When" value={c.left} onChange={(o) => update(c.id, { left: o })} />
              <Select
                label="Comparator"
                value={c.op}
                onChange={(e) => update(c.id, { op: e.target.value as Comparator })}
                options={(Object.keys(COMPARATOR_LABEL) as Comparator[]).map((k) => ({ value: k, label: COMPARATOR_LABEL[k] }))}
                wrapperClassName="w-[160px]"
              />
              <OperandEditor label="Than / of" value={c.right} onChange={(o) => update(c.id, { right: o })} />
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() =>
          onChange([...conditions, { id: uid("c_"), left: { kind: "price", field: "close" }, op: "gt", right: { kind: "sma", period: 50 } }])
        }
        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-md border border-dashed border-line-strong px-3 text-[13px] text-fg-secondary hover:border-brand-aqua hover:text-fg"
      >
        + Add condition
      </button>
    </fieldset>
  );
}
