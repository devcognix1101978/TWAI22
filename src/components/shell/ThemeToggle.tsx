"use client";
import { useTheme } from "next-themes";
import { IconButton } from "@/components/ui/Button";
import { useMounted } from "@/lib/hooks/useNow";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = !mounted || resolvedTheme !== "light";
  return (
    <IconButton
      icon={dark ? "sun" : "moon"}
      label={dark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      size="sm"
    />
  );
}
