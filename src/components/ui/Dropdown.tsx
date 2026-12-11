"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

export interface MenuItem {
  id: string;
  label: ReactNode;
  icon?: IconName;
  selected?: boolean;
  onSelect: () => void;
}

/** Menu button (WAI-ARIA): ↑/↓/Home/End move, Enter/Space select, Esc closes. */
export function DropdownMenu({
  label,
  trigger,
  items,
  align = "end",
  triggerClassName,
}: {
  label: string;
  trigger: ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const menuId = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (open) itemRefs.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btn.current?.parentElement?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const close = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) btn.current?.focus();
  };

  return (
    <div className="relative inline-flex">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setActive(Math.max(0, items.findIndex((i) => i.selected)));
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive(e.key === "ArrowDown" ? 0 : items.length - 1);
            setOpen(true);
          }
        }}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 text-[13px] text-fg-secondary hover:text-fg",
          triggerClassName,
        )}
      >
        {trigger}
        <span className="sr-only">, {label}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            "absolute top-full z-50 mt-1 min-w-[180px] rounded-md border border-line-strong bg-surface-1 p-1 shadow-lg",
            align === "end" ? "right-0" : "left-0",
          )}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % items.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + items.length) % items.length);
            } else if (e.key === "Home") {
              e.preventDefault();
              setActive(0);
            } else if (e.key === "End") {
              e.preventDefault();
              setActive(items.length - 1);
            } else if (e.key === "Escape" || e.key === "Tab") {
              close(e.key === "Escape");
            }
          }}
        >
          {items.map((it, i) => (
            <button
              key={it.id}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              role="menuitemradio"
              aria-checked={Boolean(it.selected)}
              tabIndex={i === active ? 0 : -1}
              type="button"
              onClick={() => {
                it.onSelect();
                close();
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-left text-[13px] text-fg-secondary hover:bg-surface-2 hover:text-fg focus-visible:bg-surface-2",
                it.selected && "text-fg",
              )}
            >
              {it.icon ? <Icon name={it.icon} size={15} /> : null}
              <span className="flex-1">{it.label}</span>
              {it.selected ? <Icon name="check" size={14} className="text-brand-aqua-text" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
