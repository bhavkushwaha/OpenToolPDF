export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id="otp-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF6A4D" />
          <stop offset="1" stopColor="#E8335A" />
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#otp-bg)" />
      <path d="M168 104h132l84 84v196a24 24 0 0 1-24 24H168a24 24 0 0 1-24-24V128a24 24 0 0 1 24-24z" fill="#fff" />
      <path d="M300 104v60a24 24 0 0 0 24 24h60z" fill="#FFC2B5" />
      <circle cx="246" cy="282" r="58" fill="none" stroke="#E8335A" strokeWidth="22" />
      <path d="M287 323l42 42" stroke="#E8335A" strokeWidth="22" strokeLinecap="round" />
    </svg>
  );
}
