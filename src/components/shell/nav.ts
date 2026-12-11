import type { IconName } from "@/components/ui/Icon";

export interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: IconName;
  group: "Command" | "Trade" | "Analyse" | "Operate";
}

export const NAV: NavItem[] = [
  { href: "/", label: "Command Centre", short: "Command", icon: "hexagon", group: "Command" },
  { href: "/markets", label: "Markets", short: "Markets", icon: "candles", group: "Trade" },
  { href: "/paper", label: "Paper Trading", short: "Paper", icon: "ticket", group: "Trade" },
  { href: "/portfolio", label: "Portfolio", short: "Portfolio", icon: "pie", group: "Trade" },
  { href: "/strategies", label: "Strategies", short: "Strategies", icon: "branches", group: "Analyse" },
  { href: "/backtest", label: "Backtest", short: "Backtest", icon: "history", group: "Analyse" },
  { href: "/research", label: "Research", short: "Research", icon: "flask", group: "Analyse" },
  { href: "/risk", label: "Risk", short: "Risk", icon: "shield", group: "Operate" },
  { href: "/system", label: "System", short: "System", icon: "cpu", group: "Operate" },
  { href: "/settings", label: "Settings", short: "Settings", icon: "sliders", group: "Operate" },
];

export const MOBILE_PRIMARY = ["/", "/markets", "/paper", "/portfolio"];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}
