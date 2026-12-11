"use client";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { IconButton } from "./Button";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

type ToastTone = "info" | "success" | "warning" | "error";
interface ToastItem {
  id: number;
  title: string;
  body?: string;
  tone: ToastTone;
}

const Ctx = createContext<{ push: (t: Omit<ToastItem, "id">) => void } | null>(null);

const TONE: Record<ToastTone, { icon: IconName; cls: string }> = {
  info: { icon: "info", cls: "text-info" },
  success: { icon: "check", cls: "text-bull" },
  warning: { icon: "alert", cls: "text-warn" },
  error: { icon: "alert", cls: "text-bear" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (t: Omit<ToastItem, "id">) => {
      const id = ++n.current;
      setItems((xs) => [...xs.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), t.tone === "error" ? 8000 : 5000);
    },
    [dismiss],
  );
  const value = useMemo(() => ({ push }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--bottomnav-h)+12px)] z-[90] flex flex-col items-end gap-2 lg:bottom-4 lg:left-auto lg:right-4 lg:w-[360px]"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className="pointer-events-auto flex w-full animate-toast-in items-start gap-3 rounded-md border border-line-strong bg-surface-1 p-3 shadow-lg sm:max-w-[360px]"
          >
            <Icon name={TONE[t.tone].icon} size={18} className={cn("mt-0.5 shrink-0", TONE[t.tone].cls)} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-fg">{t.title}</p>
              {t.body ? <p className="mt-0.5 text-[12px] text-fg-secondary">{t.body}</p> : null}
            </div>
            <IconButton icon="x" label="Dismiss notification" size="sm" onClick={() => dismiss(t.id)} />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c;
}
