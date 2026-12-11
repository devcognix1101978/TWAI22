export function LegalFooter() {
  return (
    <footer className="border-t border-line px-4 py-5 text-[12px] leading-relaxed text-fg-muted sm:px-6" aria-label="Legal">
      <p>
        <strong className="font-semibold text-fg-secondary">Not investment advice.</strong> TradingWave AI is a research and
        paper-trading tool. Backtests and paper results are hypothetical and do not guarantee future returns. Live execution
        requires your own broker account and API credentials. Algorithmic orders in Indian markets are subject to SEBI
        regulations on retail algo trading and your broker&apos;s approval. Crypto data: Binance public market data. FX: ECB
        reference rates (daily, not tradable).
      </p>
    </footer>
  );
}
