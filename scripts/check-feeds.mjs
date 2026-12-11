#!/usr/bin/env node
/**
 * Verifies the public market-data sources TradingWave depends on are reachable.
 * Reports real HTTP results only; exits non-zero if any required feed fails.
 */
const checks = [
  { name: "Binance REST (data-api)", url: "https://data-api.binance.vision/api/v3/ping", required: false },
  { name: "Binance REST (api)", url: "https://api.binance.com/api/v3/ping", required: false },
  { name: "Frankfurter / ECB FX", url: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR", required: true },
];

let binanceOk = false;
let failed = false;
for (const c of checks) {
  const t0 = Date.now();
  try {
    const res = await fetch(c.url, { signal: AbortSignal.timeout(8000) });
    const ms = Date.now() - t0;
    console.log(`${res.ok ? "OK  " : "FAIL"} ${c.name} — HTTP ${res.status} in ${ms} ms`);
    if (c.name.startsWith("Binance") && res.ok) binanceOk = true;
    if (!res.ok && c.required) failed = true;
  } catch (e) {
    console.log(`FAIL ${c.name} — ${e instanceof Error ? e.message : String(e)}`);
    if (c.required) failed = true;
  }
}
if (!binanceOk) { console.log("FAIL Binance — no REST host reachable"); failed = true; }
process.exit(failed ? 1 : 0);
