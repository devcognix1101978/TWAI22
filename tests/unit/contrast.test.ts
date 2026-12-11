import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseTriplet, type RGB } from "@/lib/a11y/contrast";

const css = readFileSync(join(__dirname, "../../src/styles/tokens.css"), "utf8");

function block(selector: RegExp): Record<string, RGB> {
  const m = css.match(selector);
  if (!m || !m[1]) throw new Error(`block not found: ${selector}`);
  const out: Record<string, RGB> = {};
  for (const decl of m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const rgb = parseTriplet(decl[2] ?? "");
    if (rgb && decl[1]) out[decl[1]] = rgb;
  }
  return out;
}

const themes = {
  dark: block(/\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/),
  light: block(/\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/),
};

const surfaces = ["bg", "surface-1", "surface-2", "surface-3"];
const bodyText = ["text-primary", "text-secondary", "text-muted"];
const accentText = [
  "brand-violet-text", "brand-aqua-text", "brand-lime-text",
  "bullish", "bearish", "warning", "neutral", "info",
  "agent-core", "agent-market", "agent-strategy", "agent-backtest", "agent-execution",
  "agent-risk", "agent-research", "agent-portfolio", "agent-system",
];

describe.each(Object.entries(themes))("Aurora AI %s theme — WCAG 2.2 AA", (_name, t) => {
  for (const fg of [...bodyText, ...accentText]) {
    for (const bg of surfaces) {
      it(`${fg} on ${bg} ≥ 4.5:1`, () => {
        const a = t[fg];
        const b = t[bg];
        expect(a, fg).toBeDefined();
        expect(b, bg).toBeDefined();
        expect(contrastRatio(a!, b!)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it("text-on-brand on brand-primary ≥ 4.5:1", () => {
    expect(contrastRatio(t["text-on-brand"]!, t["brand-primary"]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t["text-on-brand"]!, t["brand-primary-hover"]!)).toBeGreaterThanOrEqual(4.5);
  });
  it("focus ring vs surfaces ≥ 3:1 (non-text)", () => {
    for (const bg of surfaces) expect(contrastRatio(t["focus-ring"]!, t[bg]!)).toBeGreaterThanOrEqual(3);
  });
});
