export interface HardwarePulseProps {
  kbPulse: 'none' | 'normal' | 'bs';
  lastHoldLabel: string;
  lastPhysicalCode: string;
  mousePulse: 'none' | 'move' | 'rev';
  mouseOffset: { x: number; y: number };
  mouseVel: number;
}

export function HardwareMonitor({
  kbPulse,
  lastHoldLabel,
  lastPhysicalCode,
  mousePulse,
  mouseOffset,
  mouseVel,
}: HardwarePulseProps) {
  const kbBorder =
    kbPulse === 'bs'
      ? 'border-[var(--sky)]'
      : kbPulse === 'normal'
        ? 'border-[var(--primary)]'
        : 'border-[var(--line)]';
  const msBorder =
    mousePulse === 'rev'
      ? 'border-[var(--amber)]'
      : mousePulse === 'move'
        ? 'border-[var(--primary)]'
        : 'border-[var(--line)]';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1.45fr_1fr] gap-2.5 mb-3">
      <div
        id="dev-kb"
        className={`rounded-[11px] border bg-[var(--panel3)] px-3 py-2 flex flex-col items-center justify-between transition-colors duration-150 ${kbBorder}`}
      >
        <div className="w-full flex items-center justify-between text-[10.5px] font-bold text-[var(--muted)] mb-1">
          <span>키보드 ({lastPhysicalCode || '익명 키 분류 대기'})</span>
          <b id="hw-kb-ms" className="text-[var(--primary)] text-[11px]">
            {lastHoldLabel}
          </b>
        </div>
        <svg className="w-full h-[88px] block" viewBox="0 0 280 112" aria-hidden="true">
          <rect x="6" y="8" width="268" height="96" rx="10" fill="#101217" stroke="#30363d" strokeWidth="1.6" />
          <g fill="#1b2026" stroke="#30363d" strokeWidth="1">
            <rect x="16" y="18" width="16" height="14" rx="3" />
            <rect x="35" y="18" width="16" height="14" rx="3" />
            <rect x="54" y="18" width="16" height="14" rx="3" />
            <rect x="73" y="18" width="16" height="14" rx="3" />
            <rect x="92" y="18" width="16" height="14" rx="3" />
            <rect x="111" y="18" width="16" height="14" rx="3" />
            <rect x="130" y="18" width="16" height="14" rx="3" />
            <rect x="149" y="18" width="16" height="14" rx="3" />
            <rect x="168" y="18" width="16" height="14" rx="3" />
            <rect x="187" y="18" width="16" height="14" rx="3" />
            <rect x="206" y="18" width="16" height="14" rx="3" />
            <rect
              x="225"
              y="18"
              width="39"
              height="14"
              rx="3"
              fill={kbPulse === 'bs' ? '#7dd3fc' : '#242a31'}
            />
            <rect x="16" y="36" width="24" height="14" rx="3" />
            <rect x="43" y="36" width="16" height="14" rx="3" />
            <rect x="62" y="36" width="16" height="14" rx="3" />
            <rect x="81" y="36" width="16" height="14" rx="3" />
            <rect x="100" y="36" width="16" height="14" rx="3" />
            <rect x="119" y="36" width="16" height="14" rx="3" />
            <rect x="138" y="36" width="16" height="14" rx="3" />
            <rect x="157" y="36" width="16" height="14" rx="3" />
            <rect x="176" y="36" width="16" height="14" rx="3" />
            <rect x="195" y="36" width="16" height="14" rx="3" />
            <rect x="214" y="36" width="16" height="14" rx="3" />
            <rect x="233" y="36" width="31" height="14" rx="3" />
            <rect x="16" y="54" width="30" height="14" rx="3" />
            <rect x="49" y="54" width="16" height="14" rx="3" />
            <rect x="68" y="54" width="16" height="14" rx="3" />
            <rect x="87" y="54" width="16" height="14" rx="3" />
            <rect x="106" y="54" width="16" height="14" rx="3" />
            <rect x="125" y="54" width="16" height="14" rx="3" />
            <rect x="144" y="54" width="16" height="14" rx="3" />
            <rect x="163" y="54" width="16" height="14" rx="3" />
            <rect x="182" y="54" width="16" height="14" rx="3" />
            <rect x="201" y="54" width="16" height="14" rx="3" />
            <rect x="220" y="54" width="44" height="14" rx="3" />
            <rect x="16" y="72" width="22" height="16" rx="3" />
            <rect x="41" y="72" width="22" height="16" rx="3" />
            <rect x="66" y="72" width="118" height="16" rx="4" />
            <rect x="187" y="72" width="22" height="16" rx="3" />
            <rect x="212" y="72" width="24" height="16" rx="3" />
            <rect x="239" y="72" width="25" height="16" rx="3" />
          </g>
          <rect
            x="10"
            y="12"
            width="260"
            height="88"
            rx="8"
            fill="none"
            stroke={kbPulse === 'bs' ? '#7dd3fc' : '#64debe'}
            strokeWidth="2.2"
            opacity={kbPulse === 'none' ? 0 : 0.9}
          />
          <text x="244" y="28" textAnchor="middle" fill="#929ca7" fontSize="8.5" fontWeight="800">
            ⌫
          </text>
        </svg>
        <div className="w-full text-center text-[9.8px] font-semibold text-[var(--faint)] mt-1">
          전체 섀시 익명 펄스 (특정 문자 미수집)
        </div>
      </div>

      <div
        id="dev-ms"
        className={`rounded-[11px] border bg-[var(--panel3)] px-3 py-2 flex flex-col items-center justify-between transition-colors duration-150 ${msBorder}`}
      >
        <div className="w-full flex items-center justify-between text-[10.5px] font-bold text-[var(--muted)] mb-1">
          <span>마우스 벡터</span>
          <b id="hw-ms-vel" className="text-[var(--primary)] text-[11px]">
            {Math.round(mouseVel)} px/s
          </b>
        </div>
        <svg className="w-full h-[88px] block" viewBox="0 0 160 112" aria-hidden="true">
          <rect x="46" y="8" width="68" height="96" rx="32" fill="#101217" stroke="#30363d" strokeWidth="1.8" />
          <line x1="80" y1="8" x2="80" y2="42" stroke="#30363d" strokeWidth="1.4" />
          <rect x="76" y="20" width="8" height="16" rx="4" fill="#64debe" opacity="0.55" />
          <circle cx="80" cy="70" r="22" fill="none" stroke="#30363d" strokeWidth="1.3" strokeDasharray="3 3" />
          <circle
            cx={mouseOffset.x.toFixed(1)}
            cy={mouseOffset.y.toFixed(1)}
            r="6"
            fill={mousePulse === 'rev' ? '#f59e0b' : '#64debe'}
          />
        </svg>
        <div className="w-full text-center text-[9.8px] font-semibold text-[var(--faint)] mt-1">
          상대 벡터(dx, dy)만 계측
        </div>
      </div>
    </div>
  );
}
