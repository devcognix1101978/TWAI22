import type { Config } from "tailwindcss";

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: ["selector", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    screens: { sm: "640px", md: "768px", lg: "1024px", xl: "1280px", "2xl": "1536px", "3xl": "1800px" },
    extend: {
      colors: {
        bg: v("bg"),
        surface: { 1: v("surface-1"), 2: v("surface-2"), 3: v("surface-3"), inverse: v("surface-inverse") },
        fg: {
          DEFAULT: v("text-primary"),
          secondary: v("text-secondary"),
          muted: v("text-muted"),
          inverse: v("text-inverse"),
          "on-brand": v("text-on-brand"),
        },
        line: { DEFAULT: v("border"), strong: v("border-strong") },
        brand: {
          violet: v("brand-violet"),
          aqua: v("brand-aqua"),
          lime: v("brand-lime"),
          primary: v("brand-primary"),
          "primary-hover": v("brand-primary-hover"),
          "violet-text": v("brand-violet-text"),
          "aqua-text": v("brand-aqua-text"),
          "lime-text": v("brand-lime-text"),
        },
        bull: { DEFAULT: v("bullish"), bg: v("bullish-bg") },
        bear: { DEFAULT: v("bearish"), bg: v("bearish-bg") },
        warn: v("warning"),
        neutral: v("neutral"),
        info: v("info"),
        agent: {
          core: v("agent-core"),
          market: v("agent-market"),
          strategy: v("agent-strategy"),
          backtest: v("agent-backtest"),
          execution: v("agent-execution"),
          risk: v("agent-risk"),
          research: v("agent-research"),
          portfolio: v("agent-portfolio"),
          system: v("agent-system"),
        },
        focus: v("focus-ring"),
      },
      fontFamily: {
        display: ["var(--font-display)", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["var(--font-ui)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        xs: "var(--radius-xs)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        pill: "var(--radius-pill)",
      },
      boxShadow: {
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        "glow-violet": "var(--glow-violet)",
        "glow-aqua": "var(--glow-aqua)",
      },
      transitionDuration: { fast: "var(--motion-fast)", base: "var(--motion-base)", slow: "var(--motion-slow)" },
      transitionTimingFunction: { standard: "var(--ease-standard)", emphasized: "var(--ease-emphasized)" },
      spacing: { sidebar: "var(--sidebar-w)", topbar: "var(--topbar-h)", bottomnav: "var(--bottomnav-h)" },
      keyframes: {
        "flash-up": { "0%": { backgroundColor: "rgb(var(--bullish-bg) / 0.28)" }, "100%": { backgroundColor: "transparent" } },
        "flash-down": { "0%": { backgroundColor: "rgb(var(--bearish-bg) / 0.28)" }, "100%": { backgroundColor: "transparent" } },
        "pulse-dot": { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.35" } },
        shimmer: { "0%": { backgroundPosition: "-400px 0" }, "100%": { backgroundPosition: "400px 0" } },
        "toast-in": { "0%": { opacity: "0", transform: "translateY(8px)" }, "100%": { opacity: "1", transform: "translateY(0)" } },
        "spin-slow": { to: { transform: "rotate(360deg)" } },
      },
      animation: {
        "flash-up": "flash-up var(--motion-flash) var(--ease-standard)",
        "flash-down": "flash-down var(--motion-flash) var(--ease-standard)",
        "pulse-dot": "pulse-dot 1.6s ease-in-out infinite",
        shimmer: "shimmer 1.4s linear infinite",
        "toast-in": "toast-in var(--motion-base) var(--ease-standard)",
        "spin-slow": "spin-slow 1.2s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
