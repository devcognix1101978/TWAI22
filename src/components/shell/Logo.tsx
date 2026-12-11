export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <defs>
        <linearGradient id="twai-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="0.6" stopColor="#00E5C3" />
          <stop offset="1" stopColor="#B4FF5C" />
        </linearGradient>
      </defs>
      <path d="M16 2.5l11.7 6.75v13.5L16 29.5 4.3 22.75V9.25z" fill="none" stroke="url(#twai-g)" strokeWidth="2" />
      <path d="M8.5 18.5l3.2-4.2 3.1 3.2 3.6-6.4 2.4 3.4 2.7-2" fill="none" stroke="url(#twai-g)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-baseline gap-1.5 font-display text-[15px] font-semibold tracking-tight text-fg">
      TradingWave
      <span className="rounded-xs bg-brand-violet/15 px-1 font-mono text-[10px] font-semibold tracking-widest text-brand-violet-text">AI</span>
    </span>
  );
}
