"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/Icon";
import { LogoMark, Wordmark } from "./Logo";
import { NAV, isActive } from "./nav";

const GROUPS = ["Command", "Trade", "Analyse", "Operate"] as const;

/** Icon rail on tablet (md), full sidebar on laptop+ (lg). Hidden on mobile. */
export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface-1/80 backdrop-blur md:flex md:w-[72px] lg:w-sidebar">
      <div className="flex h-topbar items-center gap-2.5 border-b border-line px-5 md:justify-center md:px-0 lg:justify-start lg:px-5">
        <LogoMark />
        <span className="hidden lg:inline">
          <Wordmark />
        </span>
      </div>
      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
        {GROUPS.map((g) => (
          <div key={g} className="mb-4">
            <p className="eyebrow mb-1.5 hidden px-2.5 lg:block">{g}</p>
            <ul className="flex flex-col gap-0.5">
              {NAV.filter((n) => n.group === g).map((n) => {
                const active = isActive(pathname, n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      title={n.label}
                      className={cn(
                        "group relative flex h-10 items-center gap-3 rounded-md px-2.5 text-[13.5px] font-medium transition-colors duration-fast md:justify-center lg:justify-start",
                        active ? "bg-surface-3 text-fg" : "text-fg-secondary hover:bg-surface-2 hover:text-fg",
                      )}
                    >
                      {active ? (
                        <span className="absolute left-0 top-2 h-6 w-[3px] rounded-r bg-brand-aqua shadow-glow-aqua" aria-hidden />
                      ) : null}
                      <Icon name={n.icon} size={18} className={active ? "text-brand-aqua-text" : undefined} />
                      <span className="md:sr-only lg:not-sr-only">{n.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="hidden border-t border-line p-4 lg:block">
        <p className="text-[11px] leading-relaxed text-fg-muted">
          Research &amp; paper trading. Live execution only through your own broker account.
        </p>
      </div>
    </aside>
  );
}
