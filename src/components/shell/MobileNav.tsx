"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/Icon";
import { LogoMark, Wordmark } from "./Logo";
import { MOBILE_PRIMARY, NAV, isActive } from "./nav";

/** Bottom tab bar + "More" drawer for phones. */
export function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const node = drawer.current;
    node?.querySelector<HTMLElement>("a,button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        moreBtn.current?.focus();
      }
      if (e.key === "Tab" && node) {
        const items = Array.from(node.querySelectorAll<HTMLElement>("a,button"));
        const f = items[0];
        const l = items[items.length - 1];
        if (e.shiftKey && document.activeElement === f) {
          e.preventDefault();
          l?.focus();
        } else if (!e.shiftKey && document.activeElement === l) {
          e.preventDefault();
          f?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const primary = NAV.filter((n) => MOBILE_PRIMARY.includes(n.href));
  const moreActive = !primary.some((n) => isActive(pathname, n.href));

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface-1/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="grid h-bottomnav grid-cols-5">
          {primary.map((n) => {
            const active = isActive(pathname, n.href);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium",
                    active ? "text-brand-aqua-text" : "text-fg-secondary",
                  )}
                >
                  <Icon name={n.icon} size={20} />
                  {n.short}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              ref={moreBtn}
              type="button"
              aria-expanded={open}
              aria-controls={open ? "mobile-drawer" : undefined}
              onClick={() => setOpen(true)}
              className={cn(
                "flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-medium",
                moreActive ? "text-brand-aqua-text" : "text-fg-secondary",
              )}
            >
              <Icon name="menu" size={20} />
              More
            </button>
          </li>
        </ul>
      </nav>
      {open ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60" aria-hidden onClick={() => setOpen(false)} />
          <div
            id="mobile-drawer"
            ref={drawer}
            role="dialog"
            aria-modal="true"
            aria-label="All sections"
            className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-xl border-t border-line-strong bg-surface-1 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] shadow-lg"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <LogoMark size={24} />
                <Wordmark />
              </span>
              <IconButton icon="x" label="Close menu" size="sm" onClick={() => setOpen(false)} />
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {NAV.map((n) => {
                const active = isActive(pathname, n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-12 items-center gap-2.5 rounded-md border px-3 text-sm font-medium",
                        active ? "border-brand-aqua/50 bg-surface-3 text-fg" : "border-line text-fg-secondary",
                      )}
                    >
                      <Icon name={n.icon} size={18} className={active ? "text-brand-aqua-text" : undefined} />
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
