// Small hand-drawn illustrations shared by the screens.

export function Garland() {
  const hs = [44, 58, 36, 62, 48, 40, 66, 40, 48, 62, 36, 58, 44];
  return (
    <div className="garland" aria-hidden="true">
      {hs.map((h, i) => (
        <span
          key={i}
          style={{ height: h, background: i % 2 ? "#e86a1c" : "#f0a020" }}
        />
      ))}
    </div>
  );
}

/** A Punjab mustard field in bloom, a nod to Raj and Simran. Sits along the bottom of a hero. */
export function MustardField() {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const stalks = Array.from({ length: 46 }, (_, i) => {
    const x = (i / 45) * 400 + (rnd() - 0.5) * 8;
    const h = 26 + rnd() * 26;
    return { x, h, lean: (rnd() - 0.5) * 6, big: rnd() > 0.55 };
  });
  const blooms = Array.from({ length: 70 }, () => ({
    x: rnd() * 400,
    y: 30 + rnd() * 16,
    r: 2 + rnd() * 2.4,
  }));
  return (
    <div className="mustard" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <svg key={k} viewBox="0 0 400 80" width="400" height="80">
          <path
            d="M0 44 Q60 30 130 38 T260 34 T400 44 V80 H0 Z"
            fill="#3f6b2a"
          />
          <g fill="#f4c22b">
            {blooms.map((b, i) => (
              <circle
                key={i}
                cx={b.x}
                cy={b.y}
                r={b.r}
                opacity={0.75 + (i % 3) * 0.1}
              />
            ))}
          </g>
          <path d="M0 58 Q90 50 200 56 T400 58 V80 H0 Z" fill="#2f5420" />
          {[0, 1].map((row) => (
            <g key={row} className={`mustard-row mustard-row-${row}`}>
              {stalks
                .filter((_, i) => i % 2 === row)
                .map((t, i) => {
                  const top = 80 - t.h;
                  const tx = t.x + t.lean;
                  return (
                    <g key={i}>
                      <path
                        d={`M${t.x} 80 Q${t.x + t.lean / 2} ${top + 10} ${tx} ${top}`}
                        stroke="#5f8f33"
                        strokeWidth="1.6"
                        fill="none"
                      />
                      <circle
                        cx={tx}
                        cy={top}
                        r={t.big ? 4.6 : 3.6}
                        fill="#ffd23a"
                      />
                      <circle
                        cx={tx - 3}
                        cy={top + 3}
                        r={t.big ? 3.2 : 2.4}
                        fill="#f4c22b"
                      />
                      <circle
                        cx={tx + 3}
                        cy={top + 2.5}
                        r={t.big ? 3 : 2.2}
                        fill="#e6a912"
                      />
                    </g>
                  );
                })}
            </g>
          ))}
        </svg>
      ))}
    </div>
  );
}

/** A little train crossing the horizon at dusk. Drawn fresh, a nod to the platform scene. */
export function Train() {
  const car = (x: number, key: number) => (
    <g key={key}>
      <rect x={x} y="10" width="58" height="22" rx="3" fill="#2a0812" />
      <rect x={x + 2} y="7" width="54" height="4" rx="2" fill="#2a0812" />
      {[0, 1, 2, 3].map((w) => (
        <rect key={w} x={x + 6 + w * 13} y="15" width="8" height="7" rx="1" fill="#ffd36b" />
      ))}
      <circle cx={x + 12} cy="34" r="4" fill="#2a0812" />
      <circle cx={x + 46} cy="34" r="4" fill="#2a0812" />
      <rect x={x + 58} y="24" width="6" height="2" fill="#2a0812" />
    </g>
  )
  return (
    <div className="train" aria-hidden="true">
      <svg viewBox="0 0 270 40" width="270" height="40">
        {[0, 1, 2].map((i) => car(i * 64, i))}
        <g>
          <rect x="196" y="14" width="52" height="18" rx="3" fill="#2a0812" />
          <rect x="226" y="4" width="22" height="16" rx="2" fill="#2a0812" />
          <rect x="231" y="8" width="11" height="7" rx="1" fill="#ffd36b" />
          <rect x="204" y="4" width="8" height="12" fill="#2a0812" />
          <rect x="201" y="2" width="14" height="4" rx="1" fill="#2a0812" />
          <path d="M248 32 L262 32 L254 22 L248 22 Z" fill="#2a0812" />
          <circle cx="210" cy="34" r="5" fill="#2a0812" />
          <circle cx="236" cy="34" r="5" fill="#2a0812" />
          <circle cx="258" cy="20" r="2.4" fill="#fff4c2" />
        </g>
        <g className="train-smoke" fill="#f6dcc8">
          <circle cx="206" cy="-3" r="4" opacity=".55" />
          <circle cx="196" cy="-9" r="5.5" opacity=".4" />
          <circle cx="182" cy="-13" r="7" opacity=".25" />
        </g>
      </svg>
    </div>
  )
}

/** A postage stamp with a mustard sprig, for the back of a photo. */
export function MustardStamp() {
  return (
    <svg className="stamp" width="52" height="62" viewBox="0 0 52 62" aria-hidden="true">
      <rect x="1" y="1" width="50" height="60" fill="#fffaf1" stroke="#e8d3b5" strokeDasharray="3 2" strokeWidth="2" />
      <rect x="6" y="6" width="40" height="50" fill="#f6c64a" />
      <rect x="6" y="38" width="40" height="18" fill="#6f9a3a" />
      <path d="M26 54 Q25 40 27 24" stroke="#3f6b2a" strokeWidth="1.6" fill="none" />
      <path d="M26 44 Q20 40 17 33" stroke="#3f6b2a" strokeWidth="1.3" fill="none" />
      <path d="M26 40 Q32 35 35 28" stroke="#3f6b2a" strokeWidth="1.3" fill="none" />
      {[[27, 22, 4], [23, 18, 3], [31, 18, 3], [17, 31, 3], [35, 26, 3], [27, 14, 2.6]].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? '#e6a912' : '#ffd23a'} stroke="#c2185b" strokeWidth=".6" />
      ))}
    </svg>
  )
}

export function CameraArt({ tag }: { tag: string }) {
  return (
    <svg
      width="280"
      height="180"
      viewBox="0 0 280 180"
      role="img"
      aria-label="A disposable camera"
    >
      <defs>
        <linearGradient id="ca-plastic" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a352f" />
          <stop offset=".5" stopColor="#1c1916" />
          <stop offset="1" stopColor="#0d0b0a" />
        </linearGradient>
        <linearGradient id="ca-wrap" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8b23a" />
          <stop offset="1" stopColor="#e08a10" />
        </linearGradient>
        <radialGradient id="ca-glass" cx=".4" cy=".35" r=".7">
          <stop offset="0" stopColor="#5a6a7a" />
          <stop offset=".45" stopColor="#1a2230" />
          <stop offset="1" stopColor="#05070a" />
        </radialGradient>
        <linearGradient id="ca-flash" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fffdf6" />
          <stop offset="1" stopColor="#d9d3c6" />
        </linearGradient>
      </defs>
      {/* shadow */}
      <ellipse cx="140" cy="172" rx="118" ry="6" fill="#000" opacity=".35" />
      {/* shutter button and thumbwheel on top */}
      <rect x="206" y="18" width="30" height="12" rx="4" fill="#1c1916" />
      <rect x="208" y="16" width="26" height="6" rx="3" fill="#4a453f" />
      <rect x="36" y="20" width="34" height="10" rx="2" fill="#141210" />
      {[38, 42, 46, 50, 54, 58, 62, 66].map((x) => (
        <rect key={x} x={x} y="20" width="2" height="10" fill="#3e3933" />
      ))}
      {/* body */}
      <rect
        x="16"
        y="28"
        width="248"
        height="138"
        rx="14"
        fill="url(#ca-plastic)"
      />
      {/* card wrap */}
      <rect x="16" y="50" width="248" height="94" fill="url(#ca-wrap)" />
      <rect x="16" y="50" width="248" height="22" fill="#3a0d1c" />
      <rect x="16" y="72" width="248" height="3" fill="#c2185b" />
      <text
        x="26"
        y="67"
        fontFamily="Archivo, 'Arial Narrow', sans-serif"
        fontStretch="condensed"
        fontStyle="italic"
        fontSize="17"
        fontWeight="900"
        fill="#f0a020"
      >
        {tag}
      </text>
      <text
        x="26"
        y="136"
        fontFamily="Archivo, 'Arial Narrow', sans-serif"
        fontStretch="condensed"
        fontStyle="italic"
        fontSize="15"
        fontWeight="900"
        fill="#3a0d1c"
      >
        24 EXP
      </text>
      <text
        x="80"
        y="136"
        fontFamily="Archivo, 'Arial Narrow', sans-serif"
        fontSize="9"
        fontWeight="700"
        fill="#3a0d1c"
      >
        ISO 400
      </text>
      {/* viewfinder window */}
      <rect x="40" y="34" width="26" height="12" rx="3" fill="#05070a" />
      <rect
        x="42"
        y="36"
        width="10"
        height="4"
        rx="1"
        fill="#5a6a7a"
        opacity=".7"
      />
      {/* flash window */}
      <rect x="188" y="34" width="62" height="30" rx="4" fill="#0d0b0a" />
      <rect
        x="192"
        y="37"
        width="54"
        height="24"
        rx="2"
        fill="url(#ca-flash)"
      />
      {[198, 204, 210, 216, 222, 228, 234, 240].map((x) => (
        <rect
          key={x}
          x={x}
          y="37"
          width="1"
          height="24"
          fill="#b8b0a2"
          opacity=".6"
        />
      ))}
      {/* lens */}
      <circle cx="150" cy="112" r="34" fill="#0d0b0a" />
      <circle
        cx="150"
        cy="112"
        r="29"
        fill="#1c1916"
        stroke="#3a352f"
        strokeWidth="2"
      />
      <circle cx="150" cy="112" r="19" fill="#0a0908" />
      <circle cx="150" cy="112" r="13" fill="url(#ca-glass)" />
      <ellipse
        cx="145"
        cy="107"
        rx="4.5"
        ry="2.5"
        fill="#fff"
        opacity=".55"
        transform="rotate(-30 145 107)"
      />
      {/* flash charge button */}
      <rect x="216" y="110" width="30" height="20" rx="4" fill="#0d0b0a" />
      <rect x="219" y="113" width="24" height="14" rx="3" fill="#2a2622" />
      <circle cx="252" cy="100" r="3" fill="#ff5a1f" />
    </svg>
  );
}

export function RollArt({ label }: { label: string }) {
  return (
    <svg
      width="260"
      height="200"
      viewBox="0 0 260 200"
      role="img"
      aria-label="A finished film roll"
    >
      <rect x="44" y="40" width="96" height="130" rx="12" fill="#f0a020" />
      <rect x="44" y="40" width="22" height="130" rx="8" fill="#ffc35a" />
      <rect x="72" y="22" width="40" height="20" rx="4" fill="#3a0d1c" />
      <rect x="72" y="168" width="40" height="14" rx="4" fill="#3a0d1c" />
      <rect x="56" y="78" width="72" height="54" rx="6" fill="#3a0d1c" />
      <text
        x="92"
        y="104"
        textAnchor="middle"
        fontFamily="Inter, sans-serif"
        fontSize="13"
        fontWeight="700"
        fill="#f0a020"
      >
        24 EXP
      </text>
      <text
        x="92"
        y="122"
        textAnchor="middle"
        fontFamily="Inter, sans-serif"
        fontSize="11"
        fill="#fff4e2"
      >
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
  );
}

export function PrintsArt() {
  const cols = ["#b8461e", "#c2185b", "#7a2a3a", "#e08a10"];
  return (
    <svg
      width="300"
      height="220"
      viewBox="0 0 300 220"
      role="img"
      aria-label="Prints hanging to dry in a darkroom"
    >
      <line x1="0" y1="40" x2="300" y2="52" stroke="#f3d9c4" strokeWidth="2" />
      {[20, 92, 164, 236].map((x, i) => {
        const y = 44 + i * 3;
        const r = [-4, 3, -2, 5][i];
        return (
          <g key={x} transform={`rotate(${r} ${x + 31} ${y})`}>
            <rect x={x} y={y} width="62" height="78" fill="#fff4e2" />
            <rect x={x + 5} y={y + 5} width="52" height="56" fill={cols[i]} />
            <rect
              x={x + 27}
              y={y - 8}
              width="8"
              height="14"
              rx="2"
              fill="#f0a020"
            />
          </g>
        );
      })}
    </svg>
  );
}

export function FlipIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}

/** Two-digit counter whose digits roll like a film counter wheel. */
export function Odometer({ value, low }: { value: number; low: boolean }) {
  const digits = String(Math.max(0, value)).padStart(2, "0").split("");
  return (
    <span className={`odo ${low ? "odo-low" : ""}`} aria-hidden="true">
      {digits.map((d, i) => (
        <span className="odo-win" key={i}>
          <span
            className="odo-strip"
            style={{ transform: `translateY(-${Number(d) * 10}%)` }}
          >
            {"0123456789".split("").map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Marigold and rose petals drifting down, for celebrations. */
export function Petals({ count = 26 }: { count?: number }) {
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cols = ["#f0a020", "#e86a1c", "#ffc35a", "#c2185b", "#f0a020"];
  return (
    <div className="petals" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const size = 10 + rnd() * 12;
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
              ["--drift" as string]: `${(rnd() - 0.5) * 140}px`,
              ["--spin" as string]: `${(rnd() - 0.5) * 900}deg`,
            }}
          />
        );
      })}
    </div>
  );
}

/** The orange LED date stamp disposable cameras burn into the corner. */
export function DateStamp({ date }: { date: string }) {
  const d = new Date(date);
  const txt = `'${String(d.getFullYear()).slice(2)} ${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getDate()).padStart(2, "0")}`;
  return (
    <span className="datestamp" aria-hidden="true">
      {txt}
    </span>
  );
}
