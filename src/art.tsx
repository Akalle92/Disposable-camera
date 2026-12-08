// Small hand-drawn illustrations shared by the screens.

export function Garland() {
  const hs = [44, 58, 36, 62, 48, 40, 66, 40, 48, 62, 36, 58, 44]
  return (
    <div className="garland" aria-hidden="true">
      {hs.map((h, i) => (
        <span key={i} style={{ height: h, background: i % 2 ? '#e86a1c' : '#f0a020' }} />
      ))}
    </div>
  )
}

export function CameraArt({ tag }: { tag: string }) {
  return (
    <svg width="230" height="170" viewBox="0 0 230 170" role="img" aria-label="A disposable camera">
      <rect x="10" y="40" width="210" height="120" rx="16" fill="#f0a020" />
      <rect x="10" y="118" width="210" height="42" fill="#e08a10" />
      <rect x="10" y="40" width="210" height="10" rx="5" fill="#ffc35a" />
      <rect x="28" y="24" width="56" height="24" rx="6" fill="#f0a020" />
      <rect x="150" y="56" width="50" height="30" rx="5" fill="#3a0d1c" />
      <rect x="156" y="62" width="38" height="18" rx="3" fill="#fff4e2" opacity=".85" />
      <circle cx="96" cy="104" r="40" fill="#3a0d1c" />
      <circle cx="96" cy="104" r="28" fill="#5b1830" />
      <circle cx="96" cy="104" r="16" fill="#1d050d" />
      <circle cx="88" cy="96" r="5" fill="#fff4e2" opacity=".7" />
      <rect x="176" y="18" width="30" height="14" rx="4" fill="#c2185b" />
      <text x="115" y="152" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="13" fontWeight="700" fill="#3a0d1c">
        {tag}
      </text>
    </svg>
  )
}

export function RollArt({ label }: { label: string }) {
  return (
    <svg width="260" height="200" viewBox="0 0 260 200" role="img" aria-label="A finished film roll">
      <rect x="44" y="40" width="96" height="130" rx="12" fill="#f0a020" />
      <rect x="44" y="40" width="22" height="130" rx="8" fill="#ffc35a" />
      <rect x="72" y="22" width="40" height="20" rx="4" fill="#3a0d1c" />
      <rect x="72" y="168" width="40" height="14" rx="4" fill="#3a0d1c" />
      <rect x="56" y="78" width="72" height="54" rx="6" fill="#3a0d1c" />
      <text x="92" y="104" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="13" fontWeight="700" fill="#f0a020">
        24 EXP
      </text>
      <text x="92" y="122" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="11" fill="#fff4e2">
        {label}
      </text>
      <path d="M140 120 L232 120 L232 162 L140 162 Z" fill="#3a0d1c" />
      {[148, 162, 176, 190, 204, 218].map((x) => (
        <g key={x}>
          <rect x={x} y="124" width="8" height="6" rx="1" fill="#c2185b" />
          <rect x={x} y="152" width="8" height="6" rx="1" fill="#c2185b" />
        </g>
      ))}
    </svg>
  )
}

export function PrintsArt() {
  const cols = ['#b8461e', '#c2185b', '#7a2a3a', '#e08a10']
  return (
    <svg width="300" height="220" viewBox="0 0 300 220" role="img" aria-label="Prints hanging to dry in a darkroom">
      <line x1="0" y1="40" x2="300" y2="52" stroke="#f3d9c4" strokeWidth="2" />
      {[20, 92, 164, 236].map((x, i) => {
        const y = 44 + i * 3
        const r = [-4, 3, -2, 5][i]
        return (
          <g key={x} transform={`rotate(${r} ${x + 31} ${y})`}>
            <rect x={x} y={y} width="62" height="78" fill="#fff4e2" />
            <rect x={x + 5} y={y + 5} width="52" height="56" fill={cols[i]} />
            <rect x={x + 27} y={y - 8} width="8" height="14" rx="2" fill="#f0a020" />
          </g>
        )
      })}
    </svg>
  )
}

export function FlipIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  )
}

export function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  )
}

/** Two-digit counter whose digits roll like a film counter wheel. */
export function Odometer({ value, low }: { value: number; low: boolean }) {
  const digits = String(Math.max(0, value)).padStart(2, '0').split('')
  return (
    <span className={`odo ${low ? 'odo-low' : ''}`} aria-hidden="true">
      {digits.map((d, i) => (
        <span className="odo-win" key={i}>
          <span className="odo-strip" style={{ transform: `translateY(-${Number(d) * 10}%)` }}>
            {'0123456789'.split('').map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
        </span>
      ))}
    </span>
  )
}

/** Marigold and rose petals drifting down, for celebrations. */
export function Petals({ count = 26 }: { count?: number }) {
  let s = 11
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const cols = ['#f0a020', '#e86a1c', '#ffc35a', '#c2185b', '#f0a020']
  return (
    <div className="petals" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const size = 10 + rnd() * 12
        return (
          <span
            key={i}
            style={{
              left: `${rnd() * 100}%`,
              width: size,
              height: size * 0.7,
              background: cols[i % cols.length],
              animationDelay: `${rnd() * 2.4}s`,
              animationDuration: `${3.6 + rnd() * 2.8}s`,
              ['--drift' as string]: `${(rnd() - 0.5) * 140}px`,
              ['--spin' as string]: `${(rnd() - 0.5) * 900}deg`,
            }}
          />
        )
      })}
    </div>
  )
}

/** The orange LED date stamp disposable cameras burn into the corner. */
export function DateStamp({ date }: { date: string }) {
  const d = new Date(date)
  const txt = `'${String(d.getFullYear()).slice(2)} ${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getDate()).padStart(2, '0')}`
  return (
    <span className="datestamp" aria-hidden="true">
      {txt}
    </span>
  )
}
